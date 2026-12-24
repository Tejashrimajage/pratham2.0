// ============================================================
// DYNAMIC BULK IMPORT — OPT-IN CONFIG
// Pratham 2.0 — Bulk Import
//
// POS and SCP use the hardcoded templates in frameworkConfig.ts. A program
// whose collection framework is listed below instead gets a template built at
// runtime from the platform:
//   • its course and question set create forms (which fields, labels, required,
//     dependencies, how each value is sent), and
//   • its framework read (dropdown values and which values go together).
//
// To enable a new program: add its tenant to tenantConfig.ts (needed for any
// new program), test it on QA, then add its COLLECTION_FRAMEWORK here.
// Programs NOT listed keep their current Bulk Import behaviour unchanged.
//
// NOTE: an identical copy lives in apps/admin-app-repo/src/utils/dynamicImport/
// and mfes/workspace/src/utils/dynamicImport/ (the template API is served from
// the admin app) — keep the two in sync.
// ============================================================

export const DYNAMIC_BULK_IMPORT_FRAMEWORKS: readonly string[] = [
  'pathwayFramework', // Pathways
];

export const isDynamicImportFramework = (framework?: string | null): boolean =>
  !!framework && DYNAMIC_BULK_IMPORT_FRAMEWORKS.includes(framework);

/** The tenant-config values a dynamic program is built from */
export interface DynamicImportTenant {
  channel: string;
  /** L1 framework for content (and the `framework` field on course nodes) */
  contentFramework: string;
  /** L2 framework for courses (sent in targetFWIds) — the opt-in key */
  collectionFramework: string;
  /** Framework for question sets (may differ from the course framework) */
  questionSetFramework: string;
}

/** Question set categories offered in the template (must exist for the channel) */
export const DEFAULT_QS_PRIMARY_CATEGORIES = ['Practice Question Set'];

/** Object category definitions whose create forms drive the template */
export const FORM_OBJECTS = {
  course: { objectType: 'Collection', name: 'Course' },
  questionSet: { objectType: 'QuestionSet', name: 'Practice Question Set' },
} as const;

export const frameworkReadPath = (framework: string) => `/api/framework/v1/read/${framework}`;
export const CATEGORY_DEFINITION_READ_PATH =
  '/action/object/category/definition/v1/read?fields=objectMetadata,forms,name,label';

/** Hidden sheet written into dynamic templates; the parser reads it back */
export const TEMPLATE_META_SHEET = '_meta';

/**
 * Form fields that never become template columns: editor-only settings, or
 * fields Bulk Import already handles with its own fixed columns / defaults.
 */
export const EXCLUDED_FORM_FIELDS = new Set([
  'shell', 'certificateTemplate', 'instructions', 'maxTime', 'showTimer',
  'requiresSubmit', 'summaryType',
]);

/** File-name label for a program's template: 'pathways-channel' → 'PATHWAYS' */
export const templateFileLabel = (channel?: string): string =>
  (channel || 'PROGRAM').replace(/-channel$/i, '').replace(/[^A-Za-z0-9]+/g, '_').toUpperCase();
