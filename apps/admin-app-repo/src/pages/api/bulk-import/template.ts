// ============================================================
// API ROUTE: /api/bulk-import/template
// Pratham 2.0 — Workspace MFE
//
// Generates a framework-aware Excel import template using exceljs.
// • Accepts ?framework=pos-framework | scp-framework
// • Different metadata columns per framework
// • All option columns have real Excel dropdown validations
//   (data validation referencing LookupData sheet ranges)
// • Outputs plain .xlsx — multi-select columns use comma-separated values
// ============================================================

import type { NextApiRequest, NextApiResponse } from 'next';
import ExcelJS from 'exceljs';



import {
  FrameworkId,
  ColumnDef,
  LOOKUP,
  getFrameworkColumns,
  getLookupColumns,
} from '../../../utils/frameworkConfig';
import {
  DynamicImportTenant,
  TEMPLATE_META_SHEET,
  isDynamicImportFramework,
  templateFileLabel,
} from '../../../utils/dynamicImport/dynamicImportConfig';
import { pickSampleSelection } from '../../../utils/dynamicImport/dynamicTaxonomy';
import {
  DynamicColumnDef,
  DynamicImportIO,
  DynamicImportProfile,
  DynamicObjectKind,
  getDynamicColumns,
  getDynamicColumnValues,
  loadDynamicImportProfile,
} from '../../../utils/dynamicImport/dynamicProfile';

// ─── Colour palette ───────────────────────────────────────────
const HEADER_BG   = 'FF2E1500';   // dark brown (primary brand)
const HEADER_FG   = 'FFFFFFFF';
const REQ_BG      = 'FFFFF3E0';   // light amber — required columns
const OPT_BG      = 'FFFAFAFA';   // near-white — optional columns
const LOOKUP_BG   = 'FFE8F5E9';   // light green — lookup sheet
const BORDER_COL  = 'FFBDBDBD';

const DATA_ROWS   = 1000;          // rows to receive dropdown validation

// ─── Helper: column letter from index (1-based) ───────────────
const colLetter = (idx: number): string => {
  let letter = '';
  while (idx > 0) {
    const mod = (idx - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    idx = Math.floor((idx - 1) / 26);
  }
  return letter;
};

// ─── Helper: apply header cell style ─────────────────────────
const styleHeader = (cell: ExcelJS.Cell, required: boolean) => {
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: HEADER_BG },
  };
  cell.font = { bold: true, color: { argb: HEADER_FG }, size: 11 };
  cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  cell.border = {
    top: { style: 'thin', color: { argb: BORDER_COL } },
    left: { style: 'thin', color: { argb: BORDER_COL } },
    bottom: { style: 'thin', color: { argb: BORDER_COL } },
    right: { style: 'thin', color: { argb: BORDER_COL } },
  };
};

// ─── Helper: style a data row cell ───────────────────────────
const styleDataCell = (cell: ExcelJS.Cell, required: boolean) => {
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: required ? REQ_BG : OPT_BG },
  };
  cell.alignment = { vertical: 'middle', wrapText: false };
  cell.border = {
    top: { style: 'hair', color: { argb: BORDER_COL } },
    left: { style: 'hair', color: { argb: BORDER_COL } },
    bottom: { style: 'hair', color: { argb: BORDER_COL } },
    right: { style: 'hair', color: { argb: BORDER_COL } },
  };
};

// ─── Compute LookupData ranges WITHOUT creating the sheet ─────
// The Excel range for each lookup list depends only on the column order and
// the number of values, both known up-front. Computing this separately lets us
// wire dropdowns into the data sheets while still adding the LookupData sheet
// last, so the workbook's tab order is Instructions → data sheets → Examples → LookupData.
const computeLookupRanges = (
  fw: FrameworkId,
  templateType: 'all' | 'content' | 'questionset' = 'all'
): Record<keyof typeof LOOKUP, string> => {
  const rangeMap: Partial<Record<keyof typeof LOOKUP, string>> = {};
  getLookupColumns(fw, templateType).forEach((lc, colIdx) => {
    const values = LOOKUP[lc.lookupKey] as readonly string[];
    const letter = colLetter(colIdx + 1);
    rangeMap[lc.lookupKey] = `LookupData!$${letter}$2:$${letter}$${values.length + 1}`;
  });
  return rangeMap as Record<keyof typeof LOOKUP, string>;
};

// ─── Build LookupData sheet and return column → range map ─────
const buildLookupSheet = (
  workbook: ExcelJS.Workbook,
  fw: FrameworkId,
  templateType: 'all' | 'content' | 'questionset' = 'all'
): Record<keyof typeof LOOKUP, string> => {
  const lookupSheet = workbook.addWorksheet('LookupData');
  const lookupCols = getLookupColumns(fw, templateType);

  // Set col widths
  lookupCols.forEach((_, i) => {
    lookupSheet.getColumn(i + 1).width = 32;
  });

  // ── Header row ──────────────────────────────────────────────
  const headerRow = lookupSheet.getRow(1);
  lookupCols.forEach((lc, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = lc.header;
    cell.font = { bold: true, color: { argb: HEADER_FG } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LOOKUP_BG.replace('FF', 'FF') } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF388E3C' } };
    cell.font = { bold: true, color: { argb: HEADER_FG }, size: 10 };
    cell.alignment = { horizontal: 'center' };
  });
  headerRow.height = 24;
  lookupSheet.views = [{ state: 'frozen', ySplit: 1 }];

  // ── Data rows ────────────────────────────────────────────────
  const rangeMap: Partial<Record<keyof typeof LOOKUP, string>> = {};

  lookupCols.forEach((lc, colIdx) => {
    const values = LOOKUP[lc.lookupKey] as readonly string[];
    const letter = colLetter(colIdx + 1);

    values.forEach((val, rowIdx) => {
      const cell = lookupSheet.getCell(`${letter}${rowIdx + 2}`);
      cell.value = val;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LOOKUP_BG } };
      cell.font = { size: 10 };
    });

    // Record the Excel range for this lookup list (e.g. "LookupData!$A$2:$A$16")
    rangeMap[lc.lookupKey] = `LookupData!$${letter}$2:$${letter}$${values.length + 1}`;
  });

  return rangeMap as Record<keyof typeof LOOKUP, string>;
};

// ─── Apply data validation to a range of cells ───────────────
// isMultiSelect = true → errorStyle 'warning' so user can still type pipe-separated values
const applyDropdown = (
  ws: ExcelJS.Worksheet,
  colLtr: string,
  rangeFormula: string,
  headerText: string,
  isMultiSelect = false,
  sampleValues: string[] = []
) => {
  const exampleComma = sampleValues.slice(0, 2).join(',');

  for (let row = 2; row <= DATA_ROWS; row++) {
    ws.getCell(`${colLtr}${row}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [rangeFormula],
      showErrorMessage: isMultiSelect, // hide stop-error for multi-select; show warning only
      errorStyle: isMultiSelect ? 'warning' : 'stop',
      errorTitle: isMultiSelect ? 'Multiple values allowed' : 'Invalid value',
      error: isMultiSelect
        ? `Use comma "," to separate multiple values. E.g.: ${exampleComma || 'Value1,Value2'}`
        : `Please select a valid ${headerText} from the dropdown list.`,
      showInputMessage: true,
      promptTitle: isMultiSelect ? `${headerText} — Multi-select` : headerText,
      prompt: isMultiSelect
        ? `Select one value from the dropdown, OR type multiple values separated by comma.\nExample: ${exampleComma || 'Value1,Value2'}`
        : `Select one value from the dropdown list`,
    };
  }
};

// ─── Build a generic entity sheet ────────────────────────────
// NOTE: Data sheets are intentionally left EMPTY (headers + dropdowns only).
// Sample rows live on the separate "Examples" sheet, which the parser ignores,
// so users can never accidentally import the sample records.
const buildEntitySheet = (
  workbook: ExcelJS.Workbook,
  sheetName: string,
  columns: ColumnDef[],
  rangeMap: Record<string, string>
) => {
  const ws = workbook.addWorksheet(sheetName);

  // Freeze header + add auto filter
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: 'A1', to: `${colLetter(columns.length)}1` };

  // ── Set column widths ────────────────────────────────────────
  columns.forEach((col, i) => {
    ws.getColumn(i + 1).width = Math.max(col.header.length + 4, 20);
  });

  // ── Header row ───────────────────────────────────────────────
  const headerRow = ws.getRow(1);
  headerRow.height = 30;
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    styleHeader(cell, col.required);
  });

  // ── Dropdowns for all data rows ──────────────────────────────
  columns.forEach((col, i) => {
    if (!col.lookupKey) return;
    const range = rangeMap[col.lookupKey];
    if (!range) return;
    // Pull sample values from LOOKUP for the input-message example
    const sampleVals: string[] = col.lookupKey ? (LOOKUP[col.lookupKey] as readonly string[]).slice(0, 3) as string[] : [];
    applyDropdown(
      ws, colLetter(i + 1), range,
      col.header.replace('*', '').trim(),
      col.multiSelect === true,
      sampleVals
    );
  });

  return ws;
};

// ─── Build the "Examples" reference sheet ────────────────────
// Holds the sample rows for every data sheet in the workbook.
// The importer only reads sheets named exactly 'Content', 'QuestionSets',
// 'Questions', 'Courses', 'CourseChildrenMapping' and 'ExistingContentMapping',
// so nothing on this sheet is ever imported. Users can copy a row from here
// into the matching data sheet and edit it.

interface ExampleBlock {
  sheetName: string;
  columns: ColumnDef[];
  sampleRows: (string | number)[][];
}

const EXAMPLE_SHEET_NAME = 'Examples';
const BANNER_BG = 'FFB71C1C';   // deep red — "not imported" warning

const buildExamplesSheet = (
  workbook: ExcelJS.Workbook,
  blocks: ExampleBlock[]
) => {
  const ws = workbook.addWorksheet(EXAMPLE_SHEET_NAME);

  // Widest block determines how many columns we style for the banner
  const maxCols = blocks.reduce((m, b) => Math.max(m, b.columns.length), 1);

  // ── Banner ───────────────────────────────────────────────────
  ws.mergeCells(1, 1, 1, maxCols);
  const banner = ws.getCell('A1');
  banner.value =
    'EXAMPLES ONLY — THIS SHEET IS NEVER IMPORTED. '
    + 'Copy a row into the matching data sheet and replace it with your own values.';
  banner.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  banner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BANNER_BG } };
  banner.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  ws.getRow(1).height = 30;

  // Column widths from the widest block
  for (let i = 1; i <= maxCols; i++) {
    ws.getColumn(i).width = 26;
  }

  // ── One block per data sheet ─────────────────────────────────
  let row = 3;   // leave row 2 blank under the banner

  blocks.forEach((block) => {
    // Block title — e.g. "Content — example rows"
    ws.mergeCells(row, 1, row, Math.max(block.columns.length, 1));
    const titleCell = ws.getCell(row, 1);
    titleCell.value = `${block.sheetName} — example rows`;
    titleCell.font = { bold: true, size: 12, color: { argb: HEADER_FG } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    ws.getRow(row).height = 24;
    row++;

    // Header row (same headers as the real sheet, so columns line up on paste)
    const hdr = ws.getRow(row);
    hdr.height = 28;
    block.columns.forEach((col, i) => {
      const cell = hdr.getCell(i + 1);
      cell.value = col.header;
      styleHeader(cell, col.required);
    });
    row++;

    // Sample rows
    block.sampleRows.forEach((rowData) => {
      const exRow = ws.getRow(row);
      exRow.height = 20;
      rowData.forEach((val, ci) => {
        const cell = exRow.getCell(ci + 1);
        cell.value = val;
        styleDataCell(cell, block.columns[ci]?.required ?? false);
      });
      row++;
    });

    row += 2;   // spacer between blocks
  });

  return ws;
};

// ─── Sample row factories ─────────────────────────────────────

// ── Content samples ───────────────────────────────────────────
// Columns (POS): TempID, Name, Desc, PrimaryCategory, Subject, Domain, SubDomain,
//   Medium, GradeLevel, TargetAgeGroup, PrimaryUser, ContentLanguage, Program,
//   Keywords, License, Copyright, CopyrightYear, Author, DriveURL, FileType

// POS Content columns (17): TempID, Name, Desc, PrimaryCategory, AppIconDriveURL,
//   Domain*(single), SubDomain*(multi|), Subject*(multi|), TargetAgeGroup(multi|),
//   PrimaryUser(multi|), ContentLanguage*(single), Program*(multi|),
//   Keywords, Author, Creator, File/ContentURL*, FileType*

const getPosContentSample = (): (string | number)[][] => [[
  'TEMP_CONTENT_1',
  'Introduction to Mathematics',
  'Introduction to Mathematics',  // English Name (optional)
  'Basic math concepts for students',
  'Learning Resource',
  'https://drive.google.com/file/d/SAMPLE_ICON_ID/view?usp=sharing', // App Icon Drive URL
  'Learning for School',    // Domain* (single)
  'Academics',              // Sub Domain* (pipe-sep for multi: Academics|Sports)
  'Math',                   // Subject* (pipe-sep for multi: Math|Science)
  '8-11 yrs',               // Target Age Group
  'Learners/Children',      // Primary User
  'English',                // Content Language* (single)
  'Elementary',             // Program* (pipe-sep for multi)
  'math, arithmetic',       // Keywords
  'Pratham Team',           // Author
  'Pratham Team',           // Creator
  'https://drive.google.com/file/d/SAMPLE_FILE_ID/view?usp=sharing', // File/Content URL*
  'pdf',                    // File Type*
]];

// SCP content also uses POS columns (content always uses pos-framework for all users)
const getScpContentSample = (): (string | number)[][] => [[
  'TEMP_CONTENT_1',
  'Science Study Material',
  'Science Study Material',       // English Name (optional)
  'Study material for Science',
  'Learning Resource',
  'https://drive.google.com/file/d/SAMPLE_ICON_ID/view?usp=sharing', // App Icon Drive URL
  'Learning for School',    // Domain* (single)
  'Academics',              // Sub Domain*
  'Science',                // Subject*
  '14-18 yrs',              // Target Age Group
  'Learners/Children',      // Primary User
  'Hindi',                  // Content Language* (single)
  'Second Chance',          // Program*
  'science',                // Keywords
  'Pratham Team',           // Author
  'Pratham Team',           // Creator
  'https://drive.google.com/file/d/SAMPLE_FILE_ID/view?usp=sharing', // File/Content URL*
  'pdf',                    // File Type*
]];

// ── QuestionSet samples ───────────────────────────────────────
// POS QS columns: TempID, Name, Desc, PrimaryCategory, Subject, Domain, SubDomain,
//   Medium, GradeLevel, Language, Program, AssessmentType, EvaluationType,
//   MaxAttempts, ShowFeedback, ShowSolutions
// AssessmentType allowed values: Pre Test | Post Test | Other | Unit Test | Mock Test | Eligibility Test

// POS QS columns (16): TempID, Name, Desc*, PrimaryCategory*, AppIconDriveURL,
//   Program(multi|), Domain*(single), SubDomain*(multi|), Subject*(multi|),
//   TargetAgeGroup(multi|), PrimaryUser(multi|), ContentLanguage(single),
//   AssessmentType, EvaluationType*, ShowFeedback, ShowSolutions
const getPosQsSample = (): (string | number)[][] => [
  [
    'TEMP_QS_1',
    'Mathematics Pre-Test',
    'Mathematics Pre-Test',         // English Name (optional)
    'Baseline assessment for Mathematics',
    'Practice Question Set',
    'https://drive.google.com/file/d/SAMPLE_ICON_ID/view?usp=sharing', // App Icon Drive URL
    'Elementary',             // Program
    'Learning for School',    // Domain* (single)
    'Academics',              // Sub Domain*
    'Math',                   // Subject*
    '8-11 yrs',               // Target Age Group
    'Learners/Children',      // Primary User
    'English',                // Content Language
    'Pre Test',               // Assessment Type
    'Auto-Graded',                 // Evaluation Type*
    'true',                   // Show Feedback
    'false',                  // Show Solutions
  ],
  [
    'TEMP_QS_2',
    'Mathematics Post-Test',
    'Mathematics Post-Test',        // English Name (optional)
    'End-of-unit assessment for Mathematics',
    'Practice Question Set',
    'https://drive.google.com/file/d/SAMPLE_ICON_ID/view?usp=sharing',
    'Elementary',
    'Learning for School',
    'Academics',
    'Math',
    '8-11 yrs',
    'Learners/Children',
    'English',
    'Post Test',
    'Auto-Graded',
    'true',
    'true',
  ],
];

// SCP QS columns (15): TempID, Name, Desc*, PrimaryCategory*,
//   Program(multi|), Board*(single), Medium*(multi|), GradeLevel*(multi|),
//   Subject*(multi|), CourseType*(multi|), ContentLanguage(single),
//   AssessmentType, EvaluationType*, ShowFeedback, ShowSolutions
const getScpQsSample = (): (string | number)[][] => [
  [
    'TEMP_QS_1',
    'Science Pre-Test — Grade 10',
    'Science Pre-Test — Grade 10',  // English Name (optional)
    'Baseline assessment for Grade 10 Science',
    'Practice Question Set',
    'Second Chance',                       // Program
    'Maharashtra State Education Board',   // Board* (single)
    'Marathi',                             // Medium* (pipe-sep for multi)
    'Grade 10',                            // Grade Level* (pipe-sep for multi)
    'Science',                             // Subject* (pipe-sep for multi)
    'Main Course',                         // Course Type* (pipe-sep for multi)
    'Hindi',                               // Content Language
    'Pre Test',                            // Assessment Type
    'Auto-Graded',                              // Evaluation Type*
    'true',                                // Show Feedback
    'false',                               // Show Solutions
  ],
  [
    'TEMP_QS_2',
    'Science Unit Test — Grade 10',
    'Science Unit Test — Grade 10', // English Name (optional)
    'Unit-level test for Grade 10 Science',
    'Practice Question Set',
    'Second Chance',
    'Maharashtra State Education Board',
    'Marathi',
    'Grade 10',
    'Science',
    'Main Course',
    'Hindi',
    'Unit Test',
    'Auto-Graded',
    'true',
    'true',
  ],
];

// ── Course samples ────────────────────────────────────────────
// POS Course columns: TempID, Name, Desc, Subject, Domain, SubDomain,
//   Medium, GradeLevel, TargetAgeGroup, Language, Program,
//   Keywords, License, Copyright, CopyrightYear, Author

// POS Course columns (13): TempID, Name, Desc, AppIconDriveURL*,
//   Keywords, Program*(multi|), Domain*(single→targetDomainIds),
//   SubDomain*(multi|→targetSubDomainIds), Subject*(multi|→targetSubjectIds),
//   TargetAgeGroup*(multi|), PrimaryUser(multi|), ContentLanguage(single), Author
const getPosCoursesSample = (): (string | number)[][] => [[
  'TEMP_COURSE_1',
  'Math Fundamentals',
  'Math Fundamentals',            // English Name (optional)
  'Introductory mathematics course',
  'https://drive.google.com/file/d/SAMPLE_ICON_ID/view?usp=sharing', // App Icon Drive URL*
  'math, grade 5',          // Keywords
  'Elementary',             // Program*
  'Learning for School',    // Domain* (single → targetDomainIds identifier)
  'Academics',              // Sub Domain* (pipe-sep for multi → targetSubDomainIds)
  'Math',                   // Subject* (pipe-sep for multi → targetSubjectIds)
  '8-11 yrs',               // Target Age Group* (pipe-sep for multi)
  'Learners/Children',      // Primary User
  'English',                // Content Language
  'Pratham Team',           // Author
]];

// SCP Course columns (13): TempID, Name, Desc, AppIconDriveURL*,
//   Keywords, Program*, Board*(single→targetBoardIds),
//   Medium*(multi|→targetMediumIds), GradeLevel*(multi|→targetGradeLevelIds),
//   Subject*(multi|→targetSubjectIds), CourseType*(multi|→targetCourseTypeIds),
//   ContentLanguage(single), Author
const getScpCoursesSample = (): (string | number)[][] => [[
  'TEMP_COURSE_1',
  'Grade 10 Science Course',
  'Grade 10 Science Course',      // English Name (optional)
  'Complete Science course for Grade 10',
  'https://drive.google.com/file/d/SAMPLE_ICON_ID/view?usp=sharing', // App Icon Drive URL*
  'science, grade 10',      // Keywords
  'Second Chance',          // Program*
  'Maharashtra State Education Board', // Board* (single → targetBoardIds identifier)
  'Marathi',                // Medium* (pipe-sep for multi → targetMediumIds)
  'Grade 10',               // Grade Level* (pipe-sep for multi → targetGradeLevelIds)
  'Science',                // Subject* (pipe-sep for multi → targetSubjectIds)
  'Main Course',            // Course Type* (pipe-sep for multi → targetCourseTypeIds)
  'Hindi',                  // Content Language
  'Pratham Team',           // Author
]];

// ── Questions sample ──────────────────────────────────────────
// Columns: QuestionSetTempID, SectionName, SectionDescription, SectionInstructions,
//   QuestionType, Visibility, QuestionText,
//   Options, CorrectAnswer, MaxScore, Hint, Solution
// NOTE: Blooms Level and Difficulty removed — platform API rejects them.
//
// Visibility: Parent = question belongs to this QS only (not independently searchable)
//             Public = question is publicly accessible / independently discoverable
//
// MCQ      Options: pipe-separated choices (A|B|C|D)
//          CorrectAnswer: exact text of the correct option
// Match    Options: Key:Value pairs separated by | e.g. Dog:Bark|Cat:Meow
//          CorrectAnswer: same Key:Value pairs in correct order
// Arrange  Options: items in any order, pipe-separated
//          CorrectAnswer: items in the correct sequence, pipe-separated
// Subjective  Options & CorrectAnswer: leave blank

const getQuestionsample = (): (string | number)[][] => [
  // ── MCQ questions ──────────────────────────────────────────────
  [
    'TEMP_QS_1',
    'Section 1: Basic Concepts',
    'Questions testing basic science and math concepts', // Section Description
    'Answer each question carefully. Select the best option.',  // Section Instructions
    'MCQ',
    'Parent',   // Visibility — Parent: belongs to this QS only
    'Which planet in our solar system is known as the Red Planet?',
    'Venus|Mars|Jupiter|Saturn',
    'Mars',
    1,
    'Think about the colour of the planet surface',
    'Mars appears red due to iron oxide (rust) on its surface',
  ],
  [
    'TEMP_QS_1',
    'Section 1: Basic Concepts',
    '',   // Section Description (blank — only fill for the first question in a section)
    '',   // Section Instructions (blank — only fill for the first question in a section)
    'MCQ',
    'Parent',
    'What is the chemical symbol for water?',
    'HO|H2O|CO2|NaCl',
    'H2O',
    1,
    'Water is made of Hydrogen and Oxygen',
    'Water (H2O) has 2 Hydrogen atoms and 1 Oxygen atom',
  ],
  [
    'TEMP_QS_1',
    'Section 1: Basic Concepts',
    '',
    '',
    'MCQ',
    'Parent',
    'Which of the following is a prime number?',
    '4|6|7|9',
    '7',
    1,
    'A prime number has exactly two factors: 1 and itself',
    '7 is divisible only by 1 and 7, so it is prime',
  ],
  // ── Match question ─────────────────────────────────────────────
  [
    'TEMP_QS_1',
    'Section 2: Match the Following',
    'Match each item on the left with the correct item on the right', // Section Description
    'Draw a line from each word to its correct match.',               // Section Instructions
    'Match',
    'Parent',
    'Match each animal with the sound it makes:',
    'Dog:Bark|Cat:Meow|Cow:Moo|Lion:Roar',
    'Dog:Bark|Cat:Meow|Cow:Moo|Lion:Roar',
    2,
    'Think about common animals you see or hear',
    'Dog → Bark, Cat → Meow, Cow → Moo, Lion → Roar',
  ],
  // ── Arrange question ───────────────────────────────────────────
  [
    'TEMP_QS_1',
    'Section 3: Arrange in Order',
    'Put the items in the correct sequence', // Section Description
    'Drag the items into the correct order.', // Section Instructions
    'Arrange',
    'Parent',
    'Arrange the following stages of the water cycle in the correct order:',
    'Precipitation|Condensation|Evaporation|Collection',
    'Evaporation|Condensation|Precipitation|Collection',
    2,
    'Water starts its journey from the surface of the Earth',
    'Correct order: Evaporation → Condensation → Precipitation → Collection',
  ],
  // ── Subjective question ────────────────────────────────────────
  [
    'TEMP_QS_1',
    'Section 4: Short Answer',
    'Write your own answer in complete sentences', // Section Description
    'Think carefully and write 2-3 sentences.',    // Section Instructions
    'Subjective',
    'Parent',
    'In your own words, explain why trees are important for the environment.',
    '',
    '',
    3,
    'Think about what trees provide to humans, animals and the atmosphere',
    'Trees provide oxygen, absorb carbon dioxide, prevent soil erosion, provide habitat for animals and help regulate climate',
  ],
];

// CourseChildrenMapping columns (10): CourseTempID, UnitLevel1-4,
//   UnitDescription, UnitIconDriveURL, ChildRef, ChildType, Sequence
//
// Units nest up to 4 levels. Fill Unit Level 1 for a top-level unit and add
// deeper levels to nest; leave deeper levels blank to attach the child higher
// up. Parent units are created automatically — no filler rows needed.
// Unit Description / Unit Icon apply to the DEEPEST filled level on that row;
// fill them on one row per unit and leave blank on the rest.
const getCourseMappingsSample = (): (string | number)[][] => [
  // Content directly under a top-level unit
  [
    'TEMP_COURSE_1', 'Unit 1: Introduction', '', '', '',
    'Foundational concepts to get started',                                // Unit Description
    'https://drive.google.com/file/d/SAMPLE_UNIT_ICON_ID/view?usp=sharing', // Unit Icon Drive URL
    'TEMP_CONTENT_1', 'content', 1,
  ],
  // Sub-unit (level 2) inside Unit 1 — "Unit 1: Introduction" is reused, not duplicated
  [
    'TEMP_COURSE_1', 'Unit 1: Introduction', 'Basics', '', '',
    'Core building blocks',   // describes the level-2 unit "Basics"
    '',
    'TEMP_QS_1', 'questionset', 2,
  ],
  // Level 3 nested inside "Basics"
  [
    'TEMP_COURSE_1', 'Unit 1: Introduction', 'Basics', 'Practice', '',
    'Practice exercises',
    '',
    'TEMP_QS_2', 'questionset', 3,
  ],
  // Level 4 — the deepest the platform allows
  [
    'TEMP_COURSE_1', 'Unit 1: Introduction', 'Basics', 'Practice', 'Extra Drills',
    'Optional additional practice',
    '',
    'TEMP_CONTENT_1', 'content', 4,
  ],
  // A second top-level unit
  [
    'TEMP_COURSE_1', 'Unit 2: Assessment', '', '', '',
    'End-of-course assessment',
    'https://drive.google.com/file/d/SAMPLE_UNIT_ICON_ID/view?usp=sharing',
    'TEMP_QS_2', 'questionset', 1,
  ],
];

// ExistingContentMapping columns (6): TempID, ExistingIdentifier, EntityType,
//   CourseTempID (optional), UnitName (optional), Sequence (optional)
// Fill Course Temp ID + Unit Name + Sequence to add directly to a course unit.
// Leave Course Temp ID blank if only using as a reference.
const getExistingMappingsSample = (): (string | number)[][] => [
  // Add existing content directly to a course unit (no CourseChildrenMapping needed)
  ['TEMP_EXISTING_1', 'do_abc1234567890', 'content',     'TEMP_COURSE_1', 'Unit 1: Introduction', '', '', '', 3],
  // Existing content can target a nested sub-unit too
  ['TEMP_EXISTING_2', 'do_xyz0987654321', 'questionset', 'TEMP_COURSE_1', 'Unit 1: Introduction', 'Basics', 'Practice', '', 4],
  // Reference only — used in CourseChildrenMapping or as a QS reference
  ['TEMP_EXISTING_3', 'do_pqr1122334455', 'questionset', '', '', '', '', '', ''],
];

// ─── Instructions sheet ───────────────────────────────────────

const buildInstructionsSheet = (workbook: ExcelJS.Workbook, fw: FrameworkId) => {
  const ws = workbook.addWorksheet('Instructions');
  ws.getColumn(1).width = 30;
  ws.getColumn(2).width = 80;

  const title = ws.getCell('A1');
  title.value = `Bulk Import Template — ${fw === 'scp-framework' ? 'SCP Framework' : 'POS Framework'}`;
  title.font = { bold: true, size: 14, color: { argb: HEADER_BG } };
  ws.mergeCells('A1:B1');
  ws.getRow(1).height = 28;

  const rows = [
    ['', ''],
    ['SHEETS OVERVIEW', ''],
    ['Content',               'Create content (PDF/ZIP/MP4/H5P). Provide Google Drive public share URL.'],
    ['QuestionSets',          'Create question set containers with metadata.'],
    ['Questions',             'Add MCQ / Arrange / Match / Subjective questions linked to a QuestionSet.'],
    ['Courses',               'Create course containers.'],
    ['CourseChildrenMapping', 'Map content and question sets into course units. Units nest up to 4 levels via Unit Level 1-4. Also sets each unit\'s description and icon.'],
    ['ExistingContentMapping','Reference existing platform items (do_xxx) using a Temp ID.'],
    ['Examples',              'Sample rows for every sheet. NOT imported — copy a row into the sheet above and edit it.'],
    ['LookupData',            'Reference sheet — all valid dropdown values. Do NOT edit this sheet.'],
    ['', ''],
    ['HOW TO FILL THIS TEMPLATE', ''],
    ['1. Open the Examples sheet', 'See a filled-in sample row for each sheet.'],
    ['2. Copy a sample row',       'Copy the row and paste it into the matching data sheet (row 2 onward).'],
    ['3. Replace with your data',  'Overwrite every value with your own. Do not leave sample values in place.'],
    ['4. Delete unused rows',      'Only rows you actually filled in are imported. Blank rows are skipped.'],
    ['Note',                       'Data sheets ship EMPTY on purpose so sample records can never be imported by mistake.'],
    ['', ''],
    ['NESTED COURSE UNITS', ''],
    ['Unit Level 1-4',   'Units nest up to 4 levels. Fill Level 1 for a top-level unit; add deeper levels to nest.'],
    ['Attach higher up', 'Leave deeper levels blank to attach the child to the last filled level.'],
    ['Parents are automatic', 'Listing "Unit 1 / Basics" creates both — no separate row needed for the parent.'],
    ['No gaps',          'Fill levels in order. Level 3 with Level 2 blank is rejected during validation.'],
    ['', ''],
    ['TEMP ID FORMAT', ''],
    ['Content',         'TEMP_CONTENT_1, TEMP_CONTENT_2, ...'],
    ['QuestionSet',     'TEMP_QS_1, TEMP_QS_2, ...'],
    ['Course',          'TEMP_COURSE_1, TEMP_COURSE_2, ...'],
    ['Existing (ref)',  'TEMP_EXISTING_1, TEMP_EXISTING_2, ...'],
    ['', ''],
    ['GOOGLE DRIVE URLS', ''],
    ['Format',          'https://drive.google.com/file/d/FILE_ID/view?usp=sharing'],
    ['Requirement',     'File must be shared as "Anyone with the link can view"'],
    ['', ''],
    ['COLUMN COLOURS', ''],
    ['Amber background', 'Required fields — must be filled'],
    ['White background', 'Optional fields'],
    ['', ''],
    ['FRAMEWORK', fw === 'scp-framework' ? 'SCP Framework (Board, Medium, Grade, Subject, CourseType, Program)' : 'POS Framework (Domain, SubDomain, Subject, Medium, Grade, TargetAge, Program)'],
  ];

  rows.forEach((row, i) => {
    const exRow = ws.getRow(i + 2);
    const c1 = exRow.getCell(1);
    const c2 = exRow.getCell(2);
    c1.value = row[0];
    c2.value = row[1];
    if (row[0] && !row[1]) {
      // section header
      c1.font = { bold: true, color: { argb: HEADER_BG } };
    }
    exRow.height = 18;
  });
};

// ─── Disable Next.js response body-size limit (Excel files can be large) ─────
export const config = {
  api: {
    responseLimit: false,
  },
};



// ─── Template type ─────────────────────────────────────────────
// ?type=all       → all 8 sheets (default)
// ?type=content   → Instructions + Content + LookupData
// ?type=questionset → Instructions + QuestionSets + Questions + LookupData

type TemplateType = 'all' | 'content' | 'questionset';

const resolveTemplateType = (raw: unknown): TemplateType => {
  if (raw === 'content') return 'content';
  if (raw === 'questionset') return 'questionset';
  return 'all';
};

// ════════════════════════════════════════════════════════════════
// DYNAMIC TEMPLATE (programs opted in via utils/dynamicImport)
// Self-contained: reuses the sheet helpers above unchanged and never touches
// the POS/SCP path. QuestionSets and Courses columns, dropdown values and
// dependency rules come from the program's create forms and framework read at
// download time, so they match whichever environment serves the request.
// ════════════════════════════════════════════════════════════════

interface LookupListDef {
  rangeKey: string;
  header: string;
  values: readonly string[];
}

const SAFE_ID = /^[A-Za-z0-9_.-]{1,100}$/;

/** Tenant values from the query (TemplateDownload passes them from tenant config) */
const readDynamicTenant = (req: NextApiRequest): DynamicImportTenant | null => {
  const q = (k: string) => (typeof req.query[k] === 'string' ? (req.query[k] as string) : '');
  const tenant: DynamicImportTenant = {
    collectionFramework: q('framework'),
    channel: q('channel'),
    questionSetFramework: q('qsFramework') || q('framework'),
    contentFramework: q('contentFramework') || 'pos-framework',
  };
  return Object.values(tenant).every((v) => SAFE_ID.test(v)) ? tenant : null;
};

const serverIO: DynamicImportIO = {
  getJson: async (path) => {
    const base = process.env.NEXT_PUBLIC_MIDDLEWARE_URL;
    if (!base) throw new Error('NEXT_PUBLIC_MIDDLEWARE_URL is not set');
    const response = await fetch(`${base}${path}`, { headers: { 'Content-Type': 'application/json' } });
    if (!response.ok) throw new Error(`GET ${path} failed with HTTP ${response.status}`);
    return response.json();
  },
  postJson: async (path, body) => {
    const base = process.env.NEXT_PUBLIC_MIDDLEWARE_URL;
    if (!base) throw new Error('NEXT_PUBLIC_MIDDLEWARE_URL is not set');
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`POST ${path} failed with HTTP ${response.status}`);
    return response.json();
  },
};

/** Range-map key for a column's own list (kept apart from LOOKUP keys) */
const dynamicRangeKey = (col: DynamicColumnDef, profile: DynamicImportProfile, kind: DynamicObjectKind) => {
  const f = col.dynamicField;
  if (f?.kind === 'taxonomy') return `tax:${profile[kind].framework}:${f.category}`;
  return `list:${kind}:${col.apiField}`;
};

/** LookupData columns: the existing POS/shared lists + the program's lists */
const getDynamicLookupLists = (
  templateType: TemplateType,
  profile: DynamicImportProfile | null,
  sheets: { kind: DynamicObjectKind; columns: DynamicColumnDef[] }[]
): LookupListDef[] => {
  // Content (L1) and the shared QS lists are the same as the POS template.
  // POS QS primary categories are dropped: the program has its own list.
  const lists: LookupListDef[] = getLookupColumns('pos-framework', templateType)
    .filter((lc) => lc.lookupKey !== 'POS_PRIMARY_CATEGORIES_QS')
    .map((lc) => ({ rangeKey: lc.lookupKey, header: lc.header, values: LOOKUP[lc.lookupKey] as readonly string[] }));
  if (!profile) return lists;

  const headers = new Set(lists.map((l) => l.header));
  sheets.forEach(({ kind, columns }) => {
    columns.forEach((col) => {
      const values = getDynamicColumnValues(col, profile, kind);
      if (!values) return;
      const rangeKey = dynamicRangeKey(col, profile, kind);
      if (lists.some((l) => l.rangeKey === rangeKey)) return;
      const base = col.header.replace('*', '').trim();
      let header = col.apiField === 'primaryCategory' ? 'QS Primary Categories' : base;
      if (headers.has(header)) header = `${base} (${kind === 'course' ? 'Courses' : 'QuestionSets'})`;
      headers.add(header);
      lists.push({ rangeKey, header, values });
    });
  });
  return lists;
};

const computeDynamicLookupRanges = (lists: LookupListDef[]): Record<string, string> => {
  const rangeMap: Record<string, string> = {};
  lists.forEach((list, colIdx) => {
    const letter = colLetter(colIdx + 1);
    rangeMap[list.rangeKey] = `LookupData!$${letter}$2:$${letter}$${Math.max(list.values.length, 1) + 1}`;
  });
  return rangeMap;
};

const buildDynamicLookupSheet = (workbook: ExcelJS.Workbook, lists: LookupListDef[]) => {
  const ws = workbook.addWorksheet('LookupData');
  const headerRow = ws.getRow(1);
  lists.forEach((list, i) => {
    ws.getColumn(i + 1).width = 32;
    const cell = headerRow.getCell(i + 1);
    cell.value = list.header;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF388E3C' } };
    cell.font = { bold: true, color: { argb: HEADER_FG }, size: 10 };
    cell.alignment = { horizontal: 'center' };
    const letter = colLetter(i + 1);
    list.values.forEach((val, rowIdx) => {
      const c = ws.getCell(`${letter}${rowIdx + 2}`);
      c.value = val;
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LOOKUP_BG } };
      c.font = { size: 10 };
    });
  });
  headerRow.height = 24;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
};

/** Data sheet: the shared builder, then dropdowns for the program's own lists */
const buildDynamicEntitySheet = (
  workbook: ExcelJS.Workbook,
  sheetName: string,
  columns: DynamicColumnDef[],
  rangeMap: Record<string, string>,
  lists: LookupListDef[],
  profile: DynamicImportProfile | null,
  kind?: DynamicObjectKind
) => {
  const ws = buildEntitySheet(workbook, sheetName, columns, rangeMap);
  if (!profile || !kind) return;
  columns.forEach((col, i) => {
    if (!getDynamicColumnValues(col, profile, kind)) return;
    const rangeKey = dynamicRangeKey(col, profile, kind);
    const range = rangeMap[rangeKey];
    if (!range) return;
    const values = lists.find((l) => l.rangeKey === rangeKey)?.values ?? [];
    applyDropdown(
      ws, colLetter(i + 1), range,
      col.header.replace('*', '').trim(),
      col.multiSelect === true,
      values.slice(0, 3) as string[]
    );
  });
};

const pickSampleLanguage = (candidate?: string) =>
  candidate && (LOOKUP.CONTENT_LANGUAGES as readonly string[]).includes(candidate) ? candidate : 'English';

/** One valid value per form field (taxonomy path + first option) */
const sampleFieldValues = (profile: DynamicImportProfile, kind: DynamicObjectKind): Record<string, string> => {
  const obj = profile[kind];
  const taxonomyFields = obj.fields.filter((f) => f.kind === 'taxonomy');
  const taxonomy = pickSampleSelection(obj.taxonomy, taxonomyFields);
  return Object.fromEntries(obj.fields.map((f) => [
    f.code,
    f.kind === 'taxonomy' ? taxonomy[f.code] ?? '' : f.options?.[0]?.label ?? '',
  ]));
};

/** Subject-like value for sample titles: subject if the form has one, else the last taxonomy value */
const sampleTopic = (profile: DynamicImportProfile, kind: DynamicObjectKind, values: Record<string, string>) => {
  const fields = profile[kind].fields.filter((f) => f.kind === 'taxonomy' && values[f.code]);
  const subject = fields.find((f) => f.category === 'subject');
  return (subject ? values[subject.code] : values[fields.at(-1)?.code ?? '']) || 'Sample';
};

const sampleMedium = (profile: DynamicImportProfile, kind: DynamicObjectKind, values: Record<string, string>) => {
  const medium = profile[kind].fields.find((f) => f.category === 'medium');
  return medium ? values[medium.code] : undefined;
};

const buildSampleRow = (columns: DynamicColumnDef[], values: Record<string, string | undefined>) =>
  columns.map((c) => (c.dynamicField ? values[`field:${c.dynamicField.code}`] : values[c.apiField]) ?? '');

const getDynamicQsSample = (profile: DynamicImportProfile, columns: DynamicColumnDef[]): (string | number)[][] => {
  const fields = sampleFieldValues(profile, 'questionSet');
  const topic = sampleTopic(profile, 'questionSet', fields);
  const shared = {
    ...Object.fromEntries(Object.entries(fields).map(([code, v]) => [`field:${code}`, v])),
    primaryCategory: profile.qsPrimaryCategories[0],
    program: columns.find((c) => c.apiField === 'program')?.staticOptions?.[0],
    contentLanguage: pickSampleLanguage(sampleMedium(profile, 'questionSet', fields)),
    evaluationType: 'Auto-Graded',
    showFeedback: 'true',
  };
  const row = (tempId: string, title: string, description: string, assessmentType: string, showSolutions: string) =>
    buildSampleRow(columns, { ...shared, tempId, name: title, englishName: title, description, assessmentType, showSolutions });
  return [
    row('TEMP_QS_1', `${topic} Pre-Test`, `Baseline assessment for ${topic}`, 'Pre Test', 'false'),
    row('TEMP_QS_2', `${topic} Unit Test`, `Unit-level test for ${topic}`, 'Unit Test', 'true'),
  ];
};

const getDynamicCoursesSample = (profile: DynamicImportProfile, columns: DynamicColumnDef[]): (string | number)[][] => {
  const fields = sampleFieldValues(profile, 'course');
  const topic = sampleTopic(profile, 'course', fields);
  const title = `${topic} Course`;
  return [buildSampleRow(columns, {
    ...Object.fromEntries(Object.entries(fields).map(([code, v]) => [`field:${code}`, v])),
    tempId: 'TEMP_COURSE_1',
    name: title,
    englishName: title,
    description: `Complete ${topic} course`,
    appIconUrl: 'https://drive.google.com/file/d/SAMPLE_ICON_ID/view?usp=sharing',
    keywords: topic.toLowerCase(),
    program: columns.find((c) => c.apiField === 'program')?.staticOptions?.[0],
    contentLanguage: pickSampleLanguage(sampleMedium(profile, 'course', fields)),
    author: 'Pratham Team',
  })];
};

/** Shared Instructions sheet, retitled, with the program's notes appended */
const buildDynamicInstructionsSheet = (
  workbook: ExcelJS.Workbook,
  programLabel: string,
  profile: DynamicImportProfile | null
) => {
  buildInstructionsSheet(workbook, 'pos-framework');
  const ws = workbook.getWorksheet('Instructions')!;
  ws.getCell('A1').value = `Bulk Import Template — ${programLabel}`;

  const fieldLabels = (kind: DynamicObjectKind) =>
    profile ? profile[kind].fields.map((f) => f.label).join(', ') : '';

  let lastRow = 2;
  ws.eachRow((row, r) => {
    lastRow = r;
    if (row.getCell(1).value === 'FRAMEWORK') {
      row.getCell(2).value = profile
        ? `${programLabel}: QuestionSets (${fieldLabels('questionSet')}) and Courses (${fieldLabels('course')}). Content uses the POS L1 columns.`
        : `${programLabel}: Content uses the POS L1 columns.`;
    }
  });

  const notes: [string, string][] = [['', ''], [`${programLabel.toUpperCase()} NOTES`, '']];
  if (profile) {
    (['questionSet', 'course'] as DynamicObjectKind[]).forEach((kind) => {
      const obj = profile[kind];
      const sheet = kind === 'course' ? 'Courses' : 'QuestionSets';
      const labelOf = (code: string) => obj.fields.find((f) => f.code === code)?.label ?? code;
      if (obj.program?.fixed) notes.push([`Program (${sheet})`, `Set automatically to "${obj.program.fixed}" — there is no Program column.`]);
      const dependent = obj.fields.filter((f) => f.constrainedBy.length > 0);
      if (dependent.length > 0) {
        notes.push([`Dependent fields (${sheet})`, dependent
          .map((f) => `${f.label} must be allowed for the selected ${f.constrainedBy.map(labelOf).join(' / ')}`)
          .join('. ') + '.']);
      }
    });
    notes.push(['Question set category', `Available: ${profile.qsPrimaryCategories.join(', ')}.`]);
  }
  notes.push(['Dropdowns', 'Dropdowns list every value. Combinations that are not allowed are reported in the Validate step.']);
  notes.forEach(([a, b], i) => {
    const row = ws.getRow(lastRow + 1 + i);
    row.getCell(1).value = a;
    row.getCell(2).value = b;
    if (a && !b) row.getCell(1).font = { bold: true, color: { argb: HEADER_BG } };
    row.height = 18;
  });
};

/** File-name suffix per template type (the full template has none) */
const DYNAMIC_FILE_SUFFIX: Record<string, string> = { content: '_Content', questionset: '_QuestionSet' };

const handleDynamicTemplate = async (req: NextApiRequest, res: NextApiResponse) => {
  const templateType = resolveTemplateType(req.query.type);
  const tenant = readDynamicTenant(req);
  if (!tenant) {
    res.status(400).json({ error: 'Missing or invalid program details (channel / frameworks) for the template.' });
    return;
  }

  // Content-only templates are pure L1 (POS) and need no program profile
  let profile: DynamicImportProfile | null = null;
  if (templateType !== 'content') {
    try {
      profile = await loadDynamicImportProfile(tenant, serverIO);
    } catch (err: any) {
      console.error('[bulk-import/template] Program forms / taxonomy unavailable:', err);
      res.status(502).json({
        error: "Could not load your program's forms and taxonomy, so the template cannot be generated. Please try again.",
        details: err?.message,
      });
      return;
    }
  }

  const label = templateFileLabel(tenant.channel);
  const programLabel = profile?.course.program?.fixed || profile?.questionSet.program?.fixed || label;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Pratham Bulk Import';
  workbook.created = new Date();

  const cols = getDynamicColumns(profile ?? undefined);
  const includeQs = !!profile && (templateType === 'all' || templateType === 'questionset');
  const includeCourses = !!profile && templateType === 'all';

  const lists = getDynamicLookupLists(templateType, profile, [
    ...(includeQs ? [{ kind: 'questionSet' as const, columns: cols.qsColumns }] : []),
    ...(includeCourses ? [{ kind: 'course' as const, columns: cols.courseColumns }] : []),
  ]);
  const rangeMap = computeDynamicLookupRanges(lists);

  buildDynamicInstructionsSheet(workbook, programLabel, profile);

  const blocks: (ExampleBlock & { kind?: DynamicObjectKind })[] = [];
  if (templateType === 'all' || templateType === 'content') {
    blocks.push({ sheetName: 'Content', columns: cols.contentColumns, sampleRows: getPosContentSample() });
  }
  if (includeQs && profile) {
    blocks.push(
      { sheetName: 'QuestionSets', columns: cols.qsColumns, sampleRows: getDynamicQsSample(profile, cols.qsColumns), kind: 'questionSet' },
      { sheetName: 'Questions', columns: cols.questionColumns, sampleRows: getQuestionsample() }
    );
  }
  if (includeCourses && profile) {
    blocks.push(
      { sheetName: 'Courses', columns: cols.courseColumns, sampleRows: getDynamicCoursesSample(profile, cols.courseColumns), kind: 'course' },
      { sheetName: 'CourseChildrenMapping', columns: cols.mappingColumns, sampleRows: getCourseMappingsSample() },
      { sheetName: 'ExistingContentMapping', columns: cols.existingColumns, sampleRows: getExistingMappingsSample() }
    );
  }

  blocks.forEach((b) => buildDynamicEntitySheet(workbook, b.sheetName, b.columns, rangeMap, lists, profile, b.kind));
  buildExamplesSheet(workbook, blocks);
  buildDynamicLookupSheet(workbook, lists);

  // Hidden sheet read by the parser: the framework, and header → field for
  // the form-driven sheets (headers come from form labels)
  const meta = workbook.addWorksheet(TEMPLATE_META_SHEET, { state: 'veryHidden' });
  meta.addRow(['framework', tenant.collectionFramework]);
  blocks
    .filter((b) => b.kind)
    .forEach((b) => b.columns.forEach((c) => meta.addRow(['column', b.sheetName, c.header, c.apiField])));

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const typeSuffix = DYNAMIC_FILE_SUFFIX[templateType] ?? '';
  const fileName = `Bulk_Import_Template_${label}${typeSuffix}.xlsx`;

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Length', buffer.byteLength);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.status(200).send(buffer);
};

// ─── Main handler ─────────────────────────────────────────────

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    // Programs opted in to the dynamic template have their own generator;
    // POS/SCP (and any program not opted in) continue below unchanged
    if (typeof req.query.framework === 'string' && isDynamicImportFramework(req.query.framework)) {
      await handleDynamicTemplate(req, res);
      return;
    }

    const fw: FrameworkId =
      req.query.framework === 'scp-framework' ? 'scp-framework' : 'pos-framework';

    const templateType = resolveTemplateType(req.query.type);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Pratham Bulk Import';
    workbook.created = new Date();

    // ── 1. Compute lookup ranges up-front (does NOT create the sheet yet).
    //       The LookupData sheet itself is added last so tab order reads:
    //       Instructions → data sheets → Examples → LookupData.
    const rangeMap = computeLookupRanges(fw, templateType);

    // ── 2. Instructions sheet (first tab the user sees)
    buildInstructionsSheet(workbook, fw);

    // ── 3. Get framework-specific column definitions
    const cols = getFrameworkColumns(fw);

    // ── 4–9. Decide which data sheets this template contains ───────
    // Each entry pairs the sheet with its sample rows. The data sheet itself is
    // created EMPTY; the samples go on the separate 'Examples' sheet only.
    const blocks: ExampleBlock[] = [];

    if (templateType === 'all' || templateType === 'content') {
      blocks.push({
        sheetName: 'Content',
        columns: cols.contentColumns,
        sampleRows: fw === 'scp-framework' ? getScpContentSample() : getPosContentSample(),
      });
    }

    if (templateType === 'all' || templateType === 'questionset') {
      blocks.push({
        sheetName: 'QuestionSets',
        columns: cols.qsColumns,
        sampleRows: fw === 'scp-framework' ? getScpQsSample() : getPosQsSample(),
      });
      blocks.push({
        sheetName: 'Questions',
        columns: cols.questionColumns,
        sampleRows: getQuestionsample(),
      });
    }

    if (templateType === 'all') {
      blocks.push({
        sheetName: 'Courses',
        columns: cols.courseColumns,
        sampleRows: fw === 'scp-framework' ? getScpCoursesSample() : getPosCoursesSample(),
      });
      blocks.push({
        sheetName: 'CourseChildrenMapping',
        columns: cols.mappingColumns,
        sampleRows: getCourseMappingsSample(),
      });
      blocks.push({
        sheetName: 'ExistingContentMapping',
        columns: cols.existingColumns,
        sampleRows: getExistingMappingsSample(),
      });
    }

    // Create each data sheet — headers + dropdowns only, no sample rows
    blocks.forEach((b) => {
      buildEntitySheet(workbook, b.sheetName, b.columns, rangeMap);
    });

    // ── 10. Examples sheet — all sample rows live here, never imported ──
    buildExamplesSheet(workbook, blocks);

    // ── 11. LookupData sheet LAST so it sits at the end of the tab strip.
    //        (Sheets are written in creation order; ExcelJS's `worksheets`
    //        getter returns a copy, so sorting it after the fact is a no-op.)
    buildLookupSheet(workbook, fw, templateType);

    // ── 12. Write xlsx buffer ──────────────────────────────────────
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const fwLabel = fw === 'scp-framework' ? 'SCP' : 'POS';
    const typeSuffix = templateType === 'content' ? '_Content' : templateType === 'questionset' ? '_QuestionSet' : '';
    const fileName = `Bulk_Import_Template_${fwLabel}${typeSuffix}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', buffer.byteLength);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.status(200).send(buffer);
  } catch (err: any) {
    console.error('[bulk-import/template] Error generating template:', err);
    res.status(500).json({ error: 'Failed to generate template', details: err?.message });
  }
}
