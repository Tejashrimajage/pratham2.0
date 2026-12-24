# Bulk Import: Adding a New Program
**Pratham 2.0 | Workspace MFE**

This guide covers how to enable Bulk Import (QuestionSets and Courses) for a new program, such as one with its own L2 taxonomy.

---

## How it works

Bulk Import has two kinds of templates:

| Program | Template | Where the columns come from |
|---|---|---|
| POS, SCP | Hardcoded | `utils/frameworkConfig.ts` |
| Programs on the opt-in list (currently **Pathways**) | Dynamic | The program's **create forms** and **framework read** on the platform, at download and upload time |
| Any other program (e.g. Pragyanpath) | POS template, unchanged | `utils/frameworkConfig.ts` |

For a program on the opt-in list, the dynamic engine (`utils/dynamicImport/`) reads the following.

**From the Course and Practice Question Set create forms for the program's channel:**
- which fields appear;
- their labels;
- whether they are required;
- single or multi-select;
- the dependency chain (`depends`);
- whether identifiers or names are sent (`output`).

**From the framework read:**
- dropdown values;
- which values are allowed together (term associations).

Content always uses the L1 POS columns, for every program. These columns are **hardcoded** in `utils/frameworkConfig.ts`; they are not read from the platform. Step 4 covers what to check there.

Adding a program therefore needs **no new QuestionSet/Course columns, lookups or payload code**. It needs:
- correct platform setup;
- a tenant entry;
- one line in the opt-in list;
- the program's name in the Content sheet's Program list.

---

## Step 1: Check the platform setup (no code)

Check on **QA first**, then on **production**.

1. **The framework is live.**
   ```
   GET <MIDDLEWARE_URL>/api/framework/v1/read/<COLLECTION_FRAMEWORK>
   ```
   The response must contain categories, terms and associations. If the question set framework is different, check it too.

2. **A Course form exists for the channel.**
   ```
   POST <MIDDLEWARE_URL>/action/object/category/definition/v1/read?fields=objectMetadata,forms,name,label
   {"request":{"objectCategoryDefinition":{"objectType":"Collection","name":"Course","channel":"<CHANNEL_ID>"}}}
   ```
   The returned `identifier` must end in `_<CHANNEL_ID>`.

   If it ends in `_all`, the channel has no form of its own. The import refuses to run in that case, rather than guessing.

3. **A Practice Question Set form exists for the channel.** Use the same call with:
   ```
   {"request":{"objectCategoryDefinition":{"objectType":"QuestionSet","name":"Practice Question Set","channel":"<CHANNEL_ID>"}}}
   ```

4. **The forms are set up the way the editor uses them:**

   | Form property | What it needs |
   |---|---|
   | Taxonomy fields | `sourceCategory` set, or `code` equal to the category code |
   | `depends` | Correct, because it defines which earlier selections restrict a field's values |
   | `required` | Correct; required fields get a `*` in the template and are checked |
   | `output: "identifier"` | Set on course `target*Ids` fields |
   | `program` | Has a `range`. One value is filled in automatically, with no column. Several values give a Program column. |

---

## Step 2: Add the tenant (new programs only)

5. Add the tenant to **both** copies of the tenant config. They must stay identical.
   - `apps/admin-app-repo/src/pages/api/tenantConfig.ts`
   - `mfes/workspace/src/pages/api/tenantConfig.ts`

   ```ts
   '<tenant-id>': {
     CHANNEL_ID: '<channel>',
     CONTENT_FRAMEWORK: 'pos-framework',
     COLLECTION_FRAMEWORK: '<collectionFramework>',
     QUESTION_SET_FRAMEWORK: '<questionSetFramework>',
   },
   ```

---

## Step 3: Enable dynamic Bulk Import

6. Add the program's `COLLECTION_FRAMEWORK` to `DYNAMIC_BULK_IMPORT_FRAMEWORKS` in **both** copies:
   - `mfes/workspace/src/utils/dynamicImport/dynamicImportConfig.ts`
   - `apps/admin-app-repo/src/utils/dynamicImport/dynamicImportConfig.ts`

   ```ts
   export const DYNAMIC_BULK_IMPORT_FRAMEWORKS: readonly string[] = [
     'pathwayFramework', // Pathways
     'newProgramFw',     // New Program
   ];
   ```

7. *(Only if needed)* If the program uses question set categories other than Practice Question Set, update `DEFAULT_QS_PRIMARY_CATEGORIES` and `FORM_OBJECTS` in the same file. Each category needs its own form definition for the channel.

> The template API is served from `apps/admin-app-repo`. Keep `dynamicImportConfig.ts`, `dynamicTaxonomy.ts`, `dynamicProfile.ts` and `pages/api/bulk-import/template.ts` identical in both apps.

---

## Step 4: Update the Content sheet lists (hardcoded)

The Content sheet's dropdowns and checks come from static lists in **both** copies of `frameworkConfig.ts`:
- `mfes/workspace/src/utils/frameworkConfig.ts`
- `apps/admin-app-repo/src/utils/frameworkConfig.ts`

They are a copy of the content editor's form and of `pos-framework`, and are **not** updated automatically.

8. **Program.** Add the program's name to `LOOKUP.POS_PROGRAMS`. Use the same spelling and position as the content editor's Program list (see `pages/api/mocked-response.ts`, field `program`). Without this, the Content sheet's Program dropdown won't offer the program, and Content rows using it fail validation.

   ```ts
   POS_PROGRAMS: [
     ...
     'Second Chance',
     'Pathways',
     'New Program',   // ← add, in the editor's order
     ...
   ],
   ```

9. **Content subjects** *(only if the program's content uses new `pos-framework` subjects)*. Compare `LOOKUP.POS_SUBJECTS` and `POS_SUBDOMAIN_TO_SUBJECTS` with the live `GET /api/framework/v1/read/pos-framework` on QA **and** production. Each subject the program needs must be:
   - in `POS_SUBJECTS`;
   - listed under its sub-domain in `POS_SUBDOMAIN_TO_SUBJECTS`;
   - in `POS_SUBJECT_NAME_TO_ID` (used by POS courses).

   Only add subjects that exist on **production**. QA can contain test-only terms.

   These lists are shared by every program, so adding values is safe but **removing or renaming** values affects POS and SCP. Agree any change with the team first.

---

## Step 5: Test on QA

Log in as a user of the new program and go to **Workspace → Content → Bulk Import**.

10. **Download the template.** Check that:
   - the QuestionSets and Courses columns match the form labels, with `*` on required fields;
   - dropdowns show the framework's values;
   - the Instructions sheet lists the right dependent fields;
   - the Content sheet's Program dropdown includes the new program.
11. **Fill in the sample rows and upload.** Validation should pass.
12. **Try invalid values.** Both of these should be rejected with a clear message:
    - a value that doesn't exist;
    - a value that isn't allowed for the parent selected on the same row.
13. **Run the import.** Open the created question set and course in the editor. Check that:
    - all taxonomy fields show the right values;
    - Program is correct;
    - the course has the program's framework in `targetFWIds`.
14. **Regression check.** Do a quick import as a POS user and as an SCP user. Their templates and results should be unchanged.

---

## Step 6: Production

15. Repeat Step 1 and Step 5 (items 10–13) on production before release. Taxonomy values and identifiers can differ between QA and production.

---

## When more code is needed

The engine covers select, nestedselect and multiselect form fields. A program needs small changes in `dynamicProfile.ts` and/or `dynamicPayload.ts` if it needs any of these:

| Need | Where |
|---|---|
| A field type that Bulk Import must fill, other than select (e.g. text, date, number) | `dynamicProfile.ts`: classify the field; `dynamicPayload.ts`: send it |
| A form field that should not become a column | Add it to `EXCLUDED_FORM_FIELDS` in `dynamicImportConfig.ts` |
| Questions inheriting taxonomy other than subject, medium and grade | `buildDynamicHierarchyTaxonomy` in `dynamicPayload.ts` |
| A different create API or extra fixed values on the question set or course | `bulkImportQueue.ts`, behind `isDynamicImportFramework(...)` |

---

## Files reference

| File | Role |
|---|---|
| `utils/dynamicImport/dynamicImportConfig.ts` | Opt-in list, form objects, excluded fields (shared) |
| `utils/dynamicImport/dynamicTaxonomy.ts` | Framework read → lookups; checks allowed combinations (shared) |
| `utils/dynamicImport/dynamicProfile.ts` | Forms + framework → columns, dropdowns, dependency chain (shared) |
| `utils/dynamicImport/dynamicContext.ts` | Template download query; loads the profile at upload |
| `utils/dynamicImport/dynamicValidator.ts` | Program-specific validation |
| `utils/dynamicImport/dynamicPayload.ts` | Builds create-API fields (names or identifiers) |
| `pages/api/bulk-import/template.ts` | Generates the template (`handleDynamicTemplate`) |
| `utils/frameworkConfig.ts` | Hardcoded Content sheet lists (Program, subjects, …), shared by all programs (Step 4) |

Programs **not** on the opt-in list are never affected by these files.
