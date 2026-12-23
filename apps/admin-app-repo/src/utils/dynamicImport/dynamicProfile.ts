// ============================================================
// DYNAMIC BULK IMPORT — PROGRAM PROFILE
// Pratham 2.0 — Bulk Import
//
// Builds a program's QuestionSets and Courses sheet definitions from its
// create forms and frameworks. Each create-form field becomes:
//   • a fixed column   — name, description, … (same headers as POS/SCP sheets)
//   • a taxonomy column — field names a framework category (`sourceCategory`,
//                          or its code is a category): dropdown from the
//                          framework read, combinations checked via associations
//   • an options column — any other select field with a list in the form
//   • nothing          — editor-only settings (EXCLUDED_FORM_FIELDS) and inputs
//                          Bulk Import cannot fill (text areas, timers, …)
// Program: a single-value list is filled in automatically; otherwise a column.
//
// Loading takes an injected IO so the server (template route) and the client
// (upload) can each use their own way to reach the platform.
//
// NOTE: an identical copy lives in apps/admin-app-repo/src/utils/dynamicImport/
// and mfes/workspace/src/utils/dynamicImport/ — keep the two in sync.
// ============================================================

import { ColumnDef, getFrameworkColumns } from '../frameworkConfig';
import {
  DynamicImportTenant,
  DEFAULT_QS_PRIMARY_CATEGORIES,
  EXCLUDED_FORM_FIELDS,
  FORM_OBJECTS,
  CATEGORY_DEFINITION_READ_PATH,
  frameworkReadPath,
} from './dynamicImportConfig';
import { DynamicTaxonomy, TaxonomyFieldRef, buildTaxonomy } from './dynamicTaxonomy';

// ─── Types ────────────────────────────────────────────────────

export type DynamicObjectKind = 'course' | 'questionSet';

export interface FieldOption {
  /** Sent to the API when the field outputs identifiers */
  value: string;
  /** Shown in the template and typed by users */
  label: string;
}

export interface DynamicFormField extends TaxonomyFieldRef {
  /** Form field code — also the key sent to the create API */
  code: string;
  label: string;
  header: string;
  required: boolean;
  multi: boolean;
  kind: 'taxonomy' | 'options';
  /** Taxonomy: framework category ('' for options fields) */
  category: string;
  /** Send identifiers (target*Ids, option ids) instead of names */
  sendIdentifier: boolean;
  /** Options fields only */
  options?: FieldOption[];
}

export interface ProgramFieldSpec {
  /** Set when the form allows exactly one program — filled automatically */
  fixed?: string;
  options: string[];
  multi: boolean;
  required: boolean;
}

export interface DynamicObjectProfile {
  framework: string;
  definitionId: string;
  taxonomy: DynamicTaxonomy;
  /** Fixed fields present in the form → required flag */
  baseFields: Record<string, { required: boolean }>;
  /** Taxonomy + options fields, in form order */
  fields: DynamicFormField[];
  program: ProgramFieldSpec | null;
}

export interface DynamicImportProfile {
  tenant: DynamicImportTenant;
  course: DynamicObjectProfile;
  questionSet: DynamicObjectProfile;
  qsPrimaryCategories: string[];
}

/** Column definition carrying where its dropdown values come from */
export interface DynamicColumnDef extends ColumnDef {
  dynamicField?: DynamicFormField;
  /** Fixed list (QS primary category, Program) not in LOOKUP */
  staticOptions?: string[];
}

// ─── Form parsing ─────────────────────────────────────────────

const BASE_FIELDS = new Set([
  'name', 'englishName', 'description', 'keywords', 'appIcon', 'author',
  'contentLanguage', 'assessmentType', 'evaluationType',
]);
const SELECT_INPUTS = new Set(['select', 'nestedselect', 'multiselect']);
const MULTI_INPUTS = new Set(['nestedselect', 'multiselect']);

export const DYNAMIC_FIELD_PREFIX = 'dyn__';
export const dynamicApiField = (code: string) => `${DYNAMIC_FIELD_PREFIX}${code}`;

/** Every field of a definition's create form, in order, first occurrence per code */
const getCreateFormFields = (definition: any): any[] => {
  const fields: any[] = [];
  const seen = new Set<string>();
  const walk = (node: any) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    if (typeof node.code === 'string' && typeof node.inputType === 'string') {
      if (!seen.has(node.code)) { seen.add(node.code); fields.push(node); }
      return;
    }
    Object.values(node).forEach(walk);
  };
  walk(definition?.forms?.create);
  return fields;
};

const toOption = (item: any): FieldOption | null => {
  if (typeof item === 'string') return { value: item, label: item };
  if (item && typeof item === 'object') {
    const value = item.identifier ?? item.code ?? item.name ?? item.label;
    const label = item.label ?? item.name ?? item.identifier;
    return value && label ? { value: String(value), label: String(label) } : null;
  }
  return null;
};

const buildObjectProfile = (definition: any, framework: string, taxonomy: DynamicTaxonomy): DynamicObjectProfile => {
  const baseFields: Record<string, { required: boolean }> = {};
  const fields: DynamicFormField[] = [];
  let program: ProgramFieldSpec | null = null;

  const formFields = getCreateFormFields(definition);
  formFields.forEach((f) => {
    const code: string = f.code;
    const required = f.required === true;
    if (BASE_FIELDS.has(code)) { baseFields[code] = { required }; return; }

    if (code === 'program') {
      const options = (Array.isArray(f.range) ? f.range : []).map(toOption).filter(Boolean).map((o: FieldOption) => o.label);
      program = { fixed: options.length === 1 ? options[0] : undefined, options, multi: MULTI_INPUTS.has(f.inputType), required };
      return;
    }
    if (EXCLUDED_FORM_FIELDS.has(code) || !SELECT_INPUTS.has(f.inputType)) return;

    const label = String(f.label || code).trim();
    const multi = MULTI_INPUTS.has(f.inputType);
    let category = '';
    if (f.sourceCategory && taxonomy.terms[f.sourceCategory]) category = f.sourceCategory;
    else if (taxonomy.terms[code]) category = code;

    if (category) {
      fields.push({ code, label, header: '', required, multi, kind: 'taxonomy', category,
        sendIdentifier: f.output === 'identifier', constrainedBy: [], _depends: f.depends } as any);
      return;
    }
    const options = (Array.isArray(f.range) ? f.range : []).map(toOption).filter(Boolean) as FieldOption[];
    if (options.length > 0) {
      fields.push({ code, label, header: '', required, multi, kind: 'options', category: '',
        sendIdentifier: f.output === 'identifier', options, constrainedBy: [] });
    }
  });

  // ── Which earlier selections constrain each taxonomy field ──
  // A field with no `depends` is a root or standalone; a standalone field
  // (nothing depends on it, e.g. Course Type) neither constrains nor is
  // constrained. Any other field is checked against every earlier taxonomy
  // selection that is not standalone — the chain the editor enforces.
  const taxonomyFields = fields.filter((f) => f.kind === 'taxonomy');
  const dependsOf = (f: any): string[] => (Array.isArray(f._depends) ? f._depends : []);
  const dependedOn = new Set(taxonomyFields.flatMap(dependsOf));
  const isStandalone = (f: DynamicFormField) => dependsOf(f).length === 0 && !dependedOn.has(f.code);
  taxonomyFields.forEach((f, i) => {
    f.constrainedBy = dependsOf(f).length === 0
      ? []
      : taxonomyFields.slice(0, i).filter((p) => !isStandalone(p)).map((p) => p.code);
  });
  fields.forEach((f: any) => { delete f._depends; });

  return { framework, definitionId: definition?.identifier || '', taxonomy, baseFields, fields, program };
};

/** Pure: build the profile from already-fetched forms and framework reads */
export const buildDynamicImportProfile = (
  tenant: DynamicImportTenant,
  sources: { courseDefinition: any; questionSetDefinition: any; courseFrameworkRead: any; questionSetFrameworkRead: any }
): DynamicImportProfile => ({
  tenant,
  course: buildObjectProfile(sources.courseDefinition, tenant.collectionFramework, buildTaxonomy(sources.courseFrameworkRead)),
  questionSet: buildObjectProfile(sources.questionSetDefinition, tenant.questionSetFramework, buildTaxonomy(sources.questionSetFrameworkRead)),
  qsPrimaryCategories: DEFAULT_QS_PRIMARY_CATEGORIES,
});

// ─── Loading ──────────────────────────────────────────────────

export interface DynamicImportIO {
  getJson: (path: string) => Promise<any>;
  postJson: (path: string, body: any) => Promise<any>;
}

const readDefinition = async (io: DynamicImportIO, kind: DynamicObjectKind, channel: string) => {
  const { objectType, name } = FORM_OBJECTS[kind];
  const body = await io.postJson(CATEGORY_DEFINITION_READ_PATH, {
    request: { objectCategoryDefinition: { objectType, name, channel } },
  });
  const definition = body?.result?.objectCategoryDefinition;
  // The platform falls back to a generic "_all" form when a channel has none;
  // that form is for another taxonomy, so refuse rather than guess.
  if (!definition?.identifier || !String(definition.identifier).endsWith(`_${channel}`)) {
    throw new Error(`No "${name}" form is defined for channel "${channel}"`);
  }
  return definition;
};

export const loadDynamicImportProfile = async (
  tenant: DynamicImportTenant,
  io: DynamicImportIO
): Promise<DynamicImportProfile> => {
  const frameworkIds = [...new Set([tenant.collectionFramework, tenant.questionSetFramework])];
  const [reads, courseDefinition, questionSetDefinition] = await Promise.all([
    Promise.all(frameworkIds.map((id) => io.getJson(frameworkReadPath(id)))),
    readDefinition(io, 'course', tenant.channel),
    readDefinition(io, 'questionSet', tenant.channel),
  ]);
  const readFor = (id: string) => reads[frameworkIds.indexOf(id)];
  return buildDynamicImportProfile(tenant, {
    courseDefinition,
    questionSetDefinition,
    courseFrameworkRead: readFor(tenant.collectionFramework),
    questionSetFrameworkRead: readFor(tenant.questionSetFramework),
  });
};

// ─── Columns ──────────────────────────────────────────────────

const MULTI_NOTE = 'Comma or pipe-separated for multiple';

const base = (
  obj: DynamicObjectProfile | null, code: string, label: string, apiField: string,
  extra: Partial<DynamicColumnDef> = {}
): DynamicColumnDef[] => {
  if (obj && !obj.baseFields[code]) return [];
  const required = !!obj?.baseFields[code]?.required;
  return [{ header: `${label}${required ? '*' : ''}`, apiField, required, ...extra }];
};

const dynamicColumns = (obj: DynamicObjectProfile | null): DynamicColumnDef[] => {
  if (!obj) return [];
  const labelOf = (code: string) => obj.fields.find((f) => f.code === code)?.label ?? code;
  const program: DynamicColumnDef[] = obj.program && !obj.program.fixed && obj.program.options.length > 0
    ? [{ header: `Program${obj.program.required ? '*' : ''}`, apiField: 'program', required: obj.program.required,
         multiSelect: obj.program.multi, staticOptions: obj.program.options, note: obj.program.multi ? MULTI_NOTE : 'Single value' }]
    : [];
  return [
    ...program,
    ...obj.fields.map((f): DynamicColumnDef => ({
      header: `${f.label}${f.required ? '*' : ''}`,
      apiField: dynamicApiField(f.code),
      required: f.required,
      multiSelect: f.multi,
      dynamicField: f,
      note: [
        f.multi ? MULTI_NOTE : 'Single value',
        f.constrainedBy.length ? `Must be allowed for the selected ${f.constrainedBy.map(labelOf).join(' / ')}` : '',
      ].filter(Boolean).join('. '),
    })),
  ];
};

/** Make headers unique within a sheet (a form label could repeat a fixed header) */
const uniqueHeaders = (cols: DynamicColumnDef[]): DynamicColumnDef[] => {
  const seen = new Set<string>();
  return cols.map((c) => {
    let header = c.header;
    if (seen.has(header)) header = `${header} (${c.dynamicField?.code ?? c.apiField})`;
    seen.add(header);
    return { ...c, header };
  });
};

const questionSetColumns = (p?: DynamicImportProfile): DynamicColumnDef[] => {
  const obj = p?.questionSet ?? null;
  return uniqueHeaders([
    { header: 'Temp ID*', apiField: 'tempId', required: true, note: 'Format: TEMP_QS_N e.g. TEMP_QS_1' },
    ...base(obj, 'name', 'Name', 'name'),
    ...base(obj, 'englishName', 'English Name', 'englishName', { note: 'Title in English (englishName field)' }),
    ...base(obj, 'description', 'Description', 'description'),
    { header: 'Primary Category*', apiField: 'primaryCategory', required: true, staticOptions: p?.qsPrimaryCategories ?? DEFAULT_QS_PRIMARY_CATEGORIES },
    ...dynamicColumns(obj),
    ...base(obj, 'contentLanguage', 'Content Language', 'contentLanguage', { lookupKey: 'CONTENT_LANGUAGES', note: 'Single language' }),
    ...base(obj, 'assessmentType', 'Assessment Type', 'assessmentType', { lookupKey: 'ASSESSMENT_TYPES' }),
    ...base(obj, 'evaluationType', 'Evaluation Type', 'evaluationType', { lookupKey: 'EVALUATION_TYPES', note: 'Auto-Graded, Facilitator-Graded or AI-Assisted' }),
    { header: 'Show Feedback', apiField: 'showFeedback', required: false, note: 'true or false' },
    { header: 'Show Solutions', apiField: 'showSolutions', required: false, note: 'true or false' },
  ]);
};

const courseColumns = (p?: DynamicImportProfile): DynamicColumnDef[] => {
  const obj = p?.course ?? null;
  return uniqueHeaders([
    { header: 'Temp ID*', apiField: 'tempId', required: true, note: 'Format: TEMP_COURSE_N e.g. TEMP_COURSE_1' },
    ...base(obj, 'name', 'Name', 'name'),
    ...base(obj, 'englishName', 'English Name', 'englishName', { note: 'Title in English (englishName field)' }),
    ...base(obj, 'description', 'Description', 'description'),
    // Optional for every program's bulk import, as for POS/SCP
    ...(!obj || obj.baseFields.appIcon
      ? [{ header: 'App Icon Drive URL', apiField: 'appIconUrl', required: false, note: 'Optional — Google Drive public share link for thumbnail (PNG/JPEG)' }]
      : []),
    ...base(obj, 'keywords', 'Keywords', 'keywords', { note: 'Comma-separated keywords' }),
    ...dynamicColumns(obj),
    ...base(obj, 'contentLanguage', 'Content Language', 'contentLanguage', { lookupKey: 'CONTENT_LANGUAGES', note: 'Single language' }),
    ...base(obj, 'author', 'Author', 'author'),
  ]);
};

/**
 * Sheet columns for a dynamic program. Content, Questions and the mapping
 * sheets are the existing ones (content is L1 for every program).
 */
export const getDynamicColumns = (profile?: DynamicImportProfile) => ({
  ...getFrameworkColumns('pos-framework'),
  qsColumns: questionSetColumns(profile),
  courseColumns: courseColumns(profile),
});

/** Dropdown values for a column, or undefined if it has none of its own */
export const getDynamicColumnValues = (col: DynamicColumnDef, profile: DynamicImportProfile, kind: DynamicObjectKind): string[] | undefined => {
  if (col.staticOptions) return col.staticOptions;
  const f = col.dynamicField;
  if (!f) return undefined;
  if (f.kind === 'options') return (f.options || []).map((o) => o.label);
  const tax = profile[kind].taxonomy;
  const seen = new Set<string>();
  return (tax.terms[f.category] || []).map((t) => t.name).filter((n) => n && !seen.has(n) && (seen.add(n), true));
};
