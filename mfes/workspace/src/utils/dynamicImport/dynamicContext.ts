// ============================================================
// DYNAMIC BULK IMPORT — TEMPLATE QUERY + UPLOAD-TIME CONTEXT
// Pratham 2.0 — Workspace MFE
//
// getTemplateQuery: the template download query for the logged-in tenant.
//   POS / SCP / any program not opted in: exactly the query used before.
//   Opted-in programs: also pass the tenant values the generator needs.
//
// addDynamicContext: called right after an Excel file is parsed. Returns the
//   parsed data untouched unless the file or the tenant is an opted-in
//   program. Otherwise it attaches the tenant's collection framework (for the
//   template ↔ tenant check) and, for files with question sets or courses,
//   the program profile read from the platform (forms + frameworks).
// ============================================================

import { ParsedImportData } from '../../types/bulkImport.types';
import { get, post } from '../../services/RestClient';
import TenantService from '../../services/TenantService';
import { DynamicImportTenant, isDynamicImportFramework } from './dynamicImportConfig';
import { DynamicImportIO, loadDynamicImportProfile } from './dynamicProfile';

/** Tenant-config shape (see pages/api/tenantConfig.ts) */
export interface TenantFrameworkConfig {
  CHANNEL_ID?: string;
  CONTENT_FRAMEWORK?: string;
  COLLECTION_FRAMEWORK?: string;
  QUESTION_SET_FRAMEWORK?: string;
}

export const toDynamicImportTenant = (config?: TenantFrameworkConfig | null): DynamicImportTenant | null => {
  if (!config?.CHANNEL_ID || !isDynamicImportFramework(config.COLLECTION_FRAMEWORK)) return null;
  return {
    channel: config.CHANNEL_ID,
    contentFramework: config.CONTENT_FRAMEWORK || 'pos-framework',
    collectionFramework: config.COLLECTION_FRAMEWORK as string,
    questionSetFramework: config.QUESTION_SET_FRAMEWORK || (config.COLLECTION_FRAMEWORK as string),
  };
};

/**
 * Template API query (without `type` and the cache-busting `t`).
 * Non-dynamic tenants: { framework } exactly as before — SCP gets SCP, every
 * other program the POS template.
 */
export const getTemplateQuery = (config?: TenantFrameworkConfig | null): Record<string, string> => {
  const dynamicTenant = toDynamicImportTenant(config);
  if (dynamicTenant) {
    return {
      framework: dynamicTenant.collectionFramework,
      channel: dynamicTenant.channel,
      qsFramework: dynamicTenant.questionSetFramework,
      contentFramework: dynamicTenant.contentFramework,
    };
  }
  let fw = config?.COLLECTION_FRAMEWORK;
  if (!fw && typeof window !== 'undefined') {
    fw = localStorage.getItem('collectionFramework') ?? undefined;
  }
  return { framework: fw === 'scp-framework' ? 'scp-framework' : 'pos-framework' };
};

const clientIO: DynamicImportIO = {
  getJson: async (path) => (await get(path))?.data,
  postJson: async (path, body) => (await post(path, body))?.data,
};

const getTenantConfig = async (): Promise<TenantFrameworkConfig | undefined> => {
  try {
    return (await TenantService.getTenantConfig()) ?? undefined;
  } catch (err) {
    console.error('[bulk-import] Could not read tenant config:', err);
    return undefined;
  }
};

export const addDynamicContext = async (parsed: ParsedImportData): Promise<ParsedImportData> => {
  const config = await getTenantConfig();
  const tenantFramework = config?.COLLECTION_FRAMEWORK;
  const isDynamicFile = isDynamicImportFramework(parsed.templateFramework);
  const isDynamicTenant = isDynamicImportFramework(tenantFramework);

  // POS / SCP / programs not opted in: nothing to add
  if (!isDynamicFile && !isDynamicTenant) return parsed;

  const next: ParsedImportData = { ...parsed, tenantCollectionFramework: tenantFramework };

  const hasL2Rows = parsed.questionSets.length > 0 || parsed.courses.length > 0;
  const tenant = toDynamicImportTenant(config);
  // A file for another program is reported by validation; no profile needed
  if (!isDynamicFile || !hasL2Rows || !tenant || tenant.collectionFramework !== parsed.templateFramework) {
    return next;
  }

  try {
    const profile = await loadDynamicImportProfile(tenant, clientIO);
    next.dynamicProfile = profile;
    // Program fixed by the form (single allowed value) is not a template column
    const qsProgram = profile.questionSet.program?.fixed;
    const courseProgram = profile.course.program?.fixed;
    next.questionSets = parsed.questionSets.map((row) => (qsProgram ? { ...row, program: qsProgram } : row));
    next.courses = parsed.courses.map((row) => (courseProgram ? { ...row, program: courseProgram } : row));
  } catch (err: any) {
    // Validation reports the missing profile and blocks the import
    console.error('[bulk-import] Could not load the program forms / taxonomy:', err);
    next.dynamicProfileError = err?.message || String(err);
  }
  return next;
};
