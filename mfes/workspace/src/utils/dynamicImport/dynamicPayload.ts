// ============================================================
// DYNAMIC BULK IMPORT — CREATE PAYLOAD FIELDS
// Pratham 2.0 — Workspace MFE
//
// Turns a row's form-driven cells into the values the create API expects,
// the same way the editor sends them:
//   • taxonomy fields with output "identifier" (target*Ids) → term identifiers,
//     otherwise canonical term names;
//   • option fields with output "identifier" → option identifiers, else labels;
//   • multi-select fields and target*Ids → arrays, otherwise a single string.
// Shared names (e.g. the same stream under two boards) resolve to the term
// that the row's other selections actually list.
// ============================================================

import { CourseRow, QuestionSetRow } from '../../types/bulkImport.types';
import { splitMultiValue } from '../frameworkConfig';
import { resolveSelection } from './dynamicTaxonomy';
import {
  DynamicFormField,
  DynamicImportProfile,
  DynamicObjectProfile,
  dynamicApiField,
} from './dynamicProfile';

type Row = QuestionSetRow | CourseRow;

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A row's values for a form field (single-select cells are not split) */
export const getDynamicCellValues = (row: Row, field: DynamicFormField): string[] => {
  const raw = (row as any)[dynamicApiField(field.code)];
  if (raw === undefined || raw === null || String(raw).trim() === '') return [];
  return field.multi ? splitMultiValue(String(raw)) : [String(raw).trim()];
};

export const resolveRowTaxonomy = (row: Row, obj: DynamicObjectProfile) => {
  const taxonomyFields = obj.fields.filter((f) => f.kind === 'taxonomy');
  const values = Object.fromEntries(taxonomyFields.map((f) => [f.code, getDynamicCellValues(row, f)]));
  return resolveSelection(obj.taxonomy, taxonomyFields, values);
};

const sendsArray = (f: DynamicFormField) => f.multi || f.code.endsWith('Ids');

/** Form-field values for the create API, keyed by form field code */
export const buildDynamicFields = (row: Row, obj: DynamicObjectProfile): Record<string, string | string[]> => {
  const { terms } = resolveRowTaxonomy(row, obj);
  const out: Record<string, string | string[]> = {};

  obj.fields.forEach((f) => {
    const values = f.kind === 'taxonomy'
      ? (terms[f.code] || []).map((t) => (f.sendIdentifier ? t.identifier : t.name))
      : getDynamicCellValues(row, f).map((v) => {
          const option = (f.options || []).find((o) => sameText(o.label, v) || sameText(o.value, v));
          if (!option) return v;
          return f.sendIdentifier ? option.value : option.label;
        });
    if (values.length === 0) return;
    out[f.code] = sendsArray(f) ? values : values[0];
  });
  return out;
};

const requireProfile = (profile: DynamicImportProfile | undefined, tempId: string): DynamicImportProfile => {
  // Validation blocks a dynamic import without a profile, so this is a guard only
  if (!profile) throw new Error(`Program forms / taxonomy not loaded — cannot build ${tempId}`);
  return profile;
};

/** Question set node framework: the tenant's QS framework (may differ from the course one) */
export const getDynamicQsFramework = (qs: QuestionSetRow, profile?: DynamicImportProfile) =>
  requireProfile(profile, qs.tempId).questionSet.framework;

/** Course node framework: the L1 content framework (the program's goes in targetFWIds) */
export const getDynamicCourseFramework = (course: CourseRow, profile?: DynamicImportProfile) =>
  requireProfile(profile, course.tempId).tenant.contentFramework;

/** Extra question set payload: form fields (sent by handleCreateQuestionSet) */
export const buildDynamicQsPayload = (qs: QuestionSetRow, profile?: DynamicImportProfile) => ({
  _dynamicFields: buildDynamicFields(qs, requireProfile(profile, qs.tempId).questionSet),
});

/** Taxonomy inherited by the questions inside the set (hierarchy update) */
export const buildDynamicHierarchyTaxonomy = (qs: QuestionSetRow, profile?: DynamicImportProfile) => {
  const p = requireProfile(profile, qs.tempId);
  const fields = buildDynamicFields(qs, p.questionSet);
  const asCell = (v?: string | string[]) => (Array.isArray(v) ? v.join('|') : v);
  return {
    _qsSubject: asCell(fields.subject),
    _qsMedium: asCell(fields.medium),
    _qsGradeLevel: asCell(fields.gradeLevel),
    _qsFramework: p.questionSet.framework,
  };
};

/**
 * Extra course payload: the program's L2 framework in targetFWIds (as the
 * editor does) and the form fields.
 */
export const buildDynamicCoursePayload = (course: CourseRow, profile?: DynamicImportProfile) => {
  const p = requireProfile(profile, course.tempId);
  return {
    contentLanguage: course.contentLanguage || undefined,
    _dynamicFields: {
      targetFWIds: [p.course.framework],
      ...buildDynamicFields(course, p.course),
    },
  };
};
