// ============================================================
// DYNAMIC BULK IMPORT — TAXONOMY ENGINE (pure, no network)
// Pratham 2.0 — Bulk Import
//
// Turns any framework read into lookups and resolves a row's display names to
// terms. Nothing here knows category names: categories, terms and which terms
// go together all come from the framework's `associations`.
//
// Rule (same as the editor's dropdowns): a value is allowed only if every
// selected value it is constrained by lists it. A selected term that lists
// nothing for the category imposes no constraint.
//
// NOTE: an identical copy lives in apps/admin-app-repo/src/utils/dynamicImport/
// and mfes/workspace/src/utils/dynamicImport/ — keep the two in sync.
// ============================================================

export interface TaxonomyTerm {
  identifier: string;
  code: string;
  name: string;
  category: string;
  index: number;
  /** category → identifiers this term lists (Live associations only) */
  associations: Record<string, string[]>;
}

export interface DynamicTaxonomy {
  frameworkId: string;
  /** category code → Live terms, in framework order */
  terms: Record<string, TaxonomyTerm[]>;
}

/** The parts of a template field the resolver needs */
export interface TaxonomyFieldRef {
  code: string;
  category: string;
  /** codes of earlier taxonomy fields whose selections constrain this one */
  constrainedBy: string[];
}

const isLive = (status?: string) => status !== 'Retired';

/** Build lookups from a `GET /api/framework/v1/read/<id>` response body */
export const buildTaxonomy = (frameworkReadBody: any): DynamicTaxonomy => {
  const framework = frameworkReadBody?.result?.framework;
  const categories: any[] = framework?.categories;
  if (!Array.isArray(categories) || categories.length === 0) {
    const forFramework = framework?.identifier ? ` for ${framework.identifier}` : '';
    throw new Error(`Framework read returned no categories${forFramework}`);
  }

  const terms: Record<string, TaxonomyTerm[]> = {};
  categories
    .filter((cat) => cat?.code && isLive(cat?.status))
    .forEach((cat) => {
      terms[cat.code] = (cat.terms || [])
        .filter((t: any) => isLive(t?.status))
        .map((t: any): TaxonomyTerm => {
          const associations: Record<string, string[]> = {};
          (t.associations || [])
            .filter((a: any) => isLive(a?.status) && a?.category && a?.identifier)
            .forEach((a: any) => {
              const ids = associations[a.category] ?? [];
              ids.push(a.identifier);
              associations[a.category] = ids;
            });
          return {
            identifier: t.identifier,
            code: t.code,
            name: String(t.name ?? '').trim(),
            category: cat.code,
            index: Number(t.index ?? 0),
            associations,
          };
        })
        .sort((a: TaxonomyTerm, b: TaxonomyTerm) => a.index - b.index);
    });

  return { frameworkId: framework?.identifier || '', terms };
};

/** Distinct display names of a category, in framework order (for dropdowns) */
export const getTermNames = (tax: DynamicTaxonomy, category: string): string[] => {
  const seen = new Set<string>();
  return (tax.terms[category] || [])
    .map((t) => t.name)
    .filter((n) => n && !seen.has(n) && (seen.add(n), true));
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const isAllowedByParents = (term: TaxonomyTerm, parents: TaxonomyTerm[]): boolean =>
  parents.every((p) => {
    const list = p.associations[term.category];
    return !list || list.length === 0 || list.includes(term.identifier);
  });

export interface SelectionIssue {
  fieldCode: string;
  value: string;
  reason: 'unknown' | 'notAllowed';
  /** Names that would be valid at this point */
  allowed: string[];
}

export interface SelectionResult {
  /** field code → resolved terms */
  terms: Record<string, TaxonomyTerm[]>;
  issues: SelectionIssue[];
}

/**
 * Resolve a row's names (field code → names) to terms, in field order. When
 * several terms share a name, the one its constraining selections list wins.
 */
export const resolveSelection = (
  tax: DynamicTaxonomy,
  fields: TaxonomyFieldRef[],
  values: Record<string, string[]>
): SelectionResult => {
  const terms: Record<string, TaxonomyTerm[]> = {};
  const issues: SelectionIssue[] = [];

  fields.forEach((field) => {
    const parents = field.constrainedBy.flatMap((code) => terms[code] || []);
    const categoryTerms = tax.terms[field.category] || [];
    const allowedNames = [...new Set(categoryTerms.filter((t) => isAllowedByParents(t, parents)).map((t) => t.name))];
    const resolved: TaxonomyTerm[] = [];
    terms[field.code] = resolved;

    (values[field.code] || []).forEach((value) => {
      const candidates = categoryTerms.filter((t) => sameName(t.name, value));
      if (candidates.length === 0) {
        issues.push({ fieldCode: field.code, value, reason: 'unknown', allowed: allowedNames });
        return;
      }
      const match = candidates.find((t) => isAllowedByParents(t, parents));
      if (!match) {
        issues.push({ fieldCode: field.code, value, reason: 'notAllowed', allowed: allowedNames });
        return;
      }
      if (!resolved.some((t) => t.identifier === match.identifier)) resolved.push(match);
    });
  });

  return { terms, issues };
};

/**
 * One valid value per field, used for template sample rows so examples are
 * valid in every environment. Depth-first, preferring terms that list the next
 * field's category so the sample shows a fully constrained path.
 */
export const pickSampleSelection = (
  tax: DynamicTaxonomy,
  fields: TaxonomyFieldRef[]
): Record<string, string> => {
  const walk = (depth: number, chosen: Record<string, TaxonomyTerm>): Record<string, TaxonomyTerm> | null => {
    const field: TaxonomyFieldRef | undefined = fields[depth];
    if (!field) return chosen;
    const nextCategory: string | undefined = fields[depth + 1]?.category;
    const parents = field.constrainedBy.map((c) => chosen[c]).filter(Boolean) as TaxonomyTerm[];
    const allowed = (tax.terms[field.category] || []).filter((t) => isAllowedByParents(t, parents));
    const listsNext = (t: TaxonomyTerm) => !nextCategory || (t.associations[nextCategory]?.length ?? 0) > 0;
    const options = [...allowed.filter(listsNext), ...allowed.filter((t) => !listsNext(t))];
    for (const term of options) {
      const found = walk(depth + 1, { ...chosen, [field.code]: term });
      if (found) return found;
    }
    return null;
  };

  const chosen = walk(0, {}) ?? {};
  return Object.fromEntries(fields.map((f) => [f.code, chosen[f.code]?.name ?? '']));
};
