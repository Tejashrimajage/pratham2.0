// ============================================================
// DYNAMIC BULK IMPORT — VALIDATION
// Pratham 2.0 — Workspace MFE
//
// Runs on top of the shared validator. Returns immediately unless the
// uploaded workbook or the logged-in tenant is an opted-in program, so POS,
// SCP and every program not opted in are validated exactly as before.
//
// Checks:
//   • the template matches the tenant's program;
//   • the program profile (forms + taxonomy) was loaded;
//   • QS primary category is one the program offers;
//   • taxonomy fields: each value exists and is listed by the selections it
//     depends on (chain taken from the form's `depends`);
//   • option fields and Program: values are in the form's list.
// Required fields and the shared fixed dropdowns are checked by the shared
// validator, using the columns built from the profile.
// ============================================================

import { ParsedImportData, ValidationError, QuestionSetRow, CourseRow } from '../../types/bulkImport.types';
import { splitMultiValue } from '../frameworkConfig';
import { isDynamicImportFramework } from './dynamicImportConfig';
import {
  DynamicColumnDef,
  DynamicImportProfile,
  DynamicObjectKind,
  getDynamicColumns,
} from './dynamicProfile';
import { getDynamicCellValues, resolveRowTaxonomy } from './dynamicPayload';

const MAX_LISTED = 12;

type Sheet = 'QuestionSets' | 'Courses';

const err = (sheet: ValidationError['sheet'], row: number, column: string, message: string, tempId?: string): ValidationError =>
  ({ sheet, row, column, message, tempId, severity: 'error' });

const listForMessage = (values: string[]) => {
  if (values.length === 0) return 'none';
  const more = values.length > MAX_LISTED ? ` … (${values.length} total)` : '';
  return values.slice(0, MAX_LISTED).join(', ') + more;
};

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Program name shown in messages (the form's fixed Program, else the framework) */
const programName = (p: DynamicImportProfile) =>
  p.course.program?.fixed || p.questionSet.program?.fixed || p.tenant.collectionFramework;

const validateRows = (
  rows: (QuestionSetRow | CourseRow)[],
  sheet: Sheet,
  kind: DynamicObjectKind,
  profile: DynamicImportProfile,
  columns: DynamicColumnDef[],
  errors: ValidationError[]
) => {
  const obj = profile[kind];
  const headerOf = (code: string) => columns.find((c) => c.dynamicField?.code === code)?.header ?? code;
  const labelOf = (code: string) => obj.fields.find((f) => f.code === code)?.label ?? code;
  const programCol = columns.find((c) => c.apiField === 'program');

  rows.forEach((row, idx) => {
    const rowNum = idx + 2;

    // ── Program (only when the form offers more than one) ──
    if (programCol?.staticOptions && row.program) {
      const values = programCol.multiSelect ? splitMultiValue(row.program) : [String(row.program).trim()];
      values
        .filter((v) => !programCol.staticOptions!.some((o) => sameText(o, v)))
        .forEach((v) => errors.push(err(sheet, rowNum, programCol.header,
          `"${v}" is not a valid Program. Allowed: ${listForMessage(programCol.staticOptions!)}`, row.tempId)));
    }

    // ── Option fields ──
    obj.fields.filter((f) => f.kind === 'options').forEach((f) => {
      const allowed = (f.options || []).map((o) => o.label);
      getDynamicCellValues(row, f)
        .filter((v) => !(f.options || []).some((o) => sameText(o.label, v) || sameText(o.value, v)))
        .forEach((v) => errors.push(err(sheet, rowNum, headerOf(f.code),
          `"${v}" is not a valid ${f.label}. Allowed: ${listForMessage(allowed)}`, row.tempId)));
    });

    // ── Taxonomy fields ──
    const { issues } = resolveRowTaxonomy(row, obj);
    issues.forEach((issue) => {
      const field = obj.fields.find((f) => f.code === issue.fieldCode)!;
      const parents = field.constrainedBy.map(labelOf).join(' / ');
      errors.push(err(
        sheet, rowNum, headerOf(issue.fieldCode),
        issue.reason === 'unknown'
          ? `"${issue.value}" is not a valid ${field.label} in the ${programName(profile)} taxonomy. Allowed: ${listForMessage(issue.allowed)}`
          : `"${issue.value}" is not available for the ${parents} selected on this row. Allowed here: ${listForMessage(issue.allowed)}`,
        row.tempId
      ));
    });
  });
};

export const validateDynamicImport = (data: ParsedImportData, errors: ValidationError[]): void => {
  const tenantFramework = data.tenantCollectionFramework;
  const fileFramework = data.templateFramework;
  const tenantIsDynamic = isDynamicImportFramework(tenantFramework);
  const fileIsDynamic = isDynamicImportFramework(fileFramework);
  if (!tenantIsDynamic && !fileIsDynamic) return;

  const hasL2Rows = data.questionSets.length > 0 || data.courses.length > 0;

  // ── Template ↔ tenant check ──────────────────────────────────
  // Content is L1 for every program, so a content-only file is fine either way.
  if (hasL2Rows && tenantIsDynamic && fileFramework !== tenantFramework) {
    errors.push(err('General', 0, '-',
      'This file was not made from the template for your program. Download the template again from Step 1 and move your rows into it.'));
    return;
  }
  if (hasL2Rows && fileIsDynamic && tenantFramework && fileFramework !== tenantFramework) {
    errors.push(err('General', 0, '-',
      'This template is for a different program than the one you are logged in to. Download the template for your program from Step 1.'));
    return;
  }
  if (!fileIsDynamic || !hasL2Rows) return;

  // ── Profile must be available ────────────────────────────────
  const profile = data.dynamicProfile;
  if (!profile) {
    const reason = data.dynamicProfileError ? ` (${data.dynamicProfileError})` : '';
    errors.push(err('General', 0, '-',
      `Could not load your program's forms and taxonomy, so QuestionSets and Courses cannot be checked. Go back to Upload and try again.${reason}`));
    return;
  }

  const cols = getDynamicColumns(profile);

  // ── Question set primary category ────────────────────────────
  data.questionSets.forEach((row, idx) => {
    if (row.primaryCategory && !profile.qsPrimaryCategories.includes(String(row.primaryCategory).trim())) {
      errors.push(err('QuestionSets', idx + 2, 'Primary Category*',
        `"${row.primaryCategory}" is not available for ${programName(profile)}. Allowed: ${profile.qsPrimaryCategories.join(', ')}`,
        row.tempId));
    }
  });

  validateRows(data.questionSets, 'QuestionSets', 'questionSet', profile, cols.qsColumns, errors);
  validateRows(data.courses, 'Courses', 'course', profile, cols.courseColumns, errors);
};
