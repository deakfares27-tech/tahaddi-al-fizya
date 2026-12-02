import {
  ClassifyItem,
  GradeLevel,
  MatchingPair,
  QUESTION_TYPE_LABELS,
  Question,
  QuestionType,
  Student,
} from '../types';

export interface ParsedTableSheet {
  name: string;
  rows: string[][];
}

export interface StudentColumnGuess {
  headerRowIndex: number; // -1 if no header row detected
  mode: 'single' | 'split';
  nameCol: number;
  lastNameCol: number;
  firstNameCol: number;
  genderCol: number; // -1 if none
}

export interface QuestionColumnGuess {
  headerRowIndex: number;
  questionCol: number;
  optionCols: [number, number, number, number];
  correctCol: number;
}

const ARABIC_HEADER_KEYWORDS = [
  'الاسم',
  'الإسم',
  'اللقب',
  'الطالب',
  'التلميذ',
  'الاسم واللقب',
  'اللقب والاسم',
  'الاسم الكامل',
  'الجنس',
  'النوع',
  'الرقم',
  'name',
  'first name',
  'last name',
  'full name',
  'student',
  'gender',
  'nom',
  'prenom',
  'prénom',
];

function normalizeText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHeader(val: string): string {
  return normalizeText(val)
    .toLowerCase()
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[_-]/g, ' ');
}

function isNumericOnly(val: string): boolean {
  return /^\d+([.,]\d+)?$/.test(val.trim());
}

/**
 * Decodes an ArrayBuffer of text/CSV with UTF-8 / UTF-16 BOM detection and Windows-1256 fallback for Arabic files.
 */
export function decodeTextBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1256').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

/**
 * Parses CSV/TSV text with automatic delimiter detection (;, ,, \t) and quote handling.
 */
export function parseDelimitedText(text: string): string[][] {
  const cleanText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!cleanText) return [];

  const sampleLines = cleanText.split('\n').slice(0, 10);
  const candidates = ['\t', ';', ','];
  let bestDelimiter = ',';
  let bestScore = 0;

  for (const delim of candidates) {
    const counts = sampleLines
      .map((line) => line.split(delim).length - 1)
      .filter((c) => c > 0);
    if (counts.length > 0) {
      const avg = counts.reduce((a, b) => a + b, 0) / sampleLines.length;
      if (avg > bestScore) {
        bestScore = avg;
        bestDelimiter = delim;
      }
    }
  }

  // If no multi-column delimiter found, treat each line as a single-cell row
  if (bestScore < 0.3) {
    return cleanText
      .split('\n')
      .map((line) => [normalizeText(line)])
      .filter((r) => r[0].length > 0);
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === bestDelimiter) {
        currentRow.push(normalizeText(currentField));
        currentField = '';
      } else if (ch === '\n') {
        currentRow.push(normalizeText(currentField));
        if (currentRow.some((cell) => cell.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  currentRow.push(normalizeText(currentField));
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

/**
 * Reads an uploaded file (.xlsx, .xls, .ods, .csv, .tsv, .txt) into normalized table sheets.
 */
export async function parseSpreadsheetFile(file: File): Promise<ParsedTableSheet[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = await file.arrayBuffer();

  if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
    const decoded = decodeTextBuffer(buffer);
    const rows = parseDelimitedText(decoded);
    return [{ name: file.name, rows }];
  }

  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheets: ParsedTableSheet[] = [];

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    const normalizedRows = rawRows
      .map((row) => (Array.isArray(row) ? row.map(normalizeText) : []))
      .filter((row) => row.some((cell) => cell.length > 0));

    if (normalizedRows.length > 0) {
      sheets.push({ name: sheetName, rows: normalizedRows });
    }
  }

  return sheets;
}

/**
 * Strips leading bullet/numbering prefixes like "1- ", "12. ", "• " from plain text lines.
 */
export function cleanPastedName(raw: string): string {
  return normalizeText(raw)
    .replace(/^[\d\u0660-\u0669]+\s*[-–.)/:\\]\s*/u, '')
    .replace(/^[•\-–*▪▸►]+\s*/u, '')
    .trim();
}

/**
 * Parses raw pasted text into a list of Students.
 */
export function parsePastedStudentText(text: string): Student[] {
  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return [];

  // Check if pasted text is tabular (tab/semicolon/comma separated across lines)
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  const hasTabs = lines.some((l) => l.includes('\t'));

  if (hasTabs) {
    const rows = parseDelimitedText(clean);
    const guess = guessStudentColumns(rows);
    return extractStudentsFromRows(rows, guess);
  }

  // If a single line with commas/semicolons, split by them
  const rawNames: string[] = [];
  for (const line of lines) {
    if ((line.includes('،') || line.includes(',') || line.includes(';')) && lines.length <= 3) {
      const parts = line.split(/[،,;]+/);
      for (const part of parts) {
        const cleaned = cleanPastedName(part);
        if (cleaned) rawNames.push(cleaned);
      }
    } else {
      const cleaned = cleanPastedName(line);
      if (cleaned) rawNames.push(cleaned);
    }
  }

  const seen = new Set<string>();
  const students: Student[] = [];
  rawNames.forEach((name, idx) => {
    if (!name || isNumericOnly(name) || seen.has(name)) return;
    seen.add(name);
    students.push({
      id: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      gender: 'male',
    });
  });

  return students;
}

export function detectGender(val: string): 'male' | 'female' {
  const norm = normalizeHeader(val);
  if (
    norm.includes('انثي') ||
    norm.includes('بنت') ||
    norm.includes('فتاه') ||
    norm === 'f' ||
    norm === 'female' ||
    norm === 'feminin' ||
    norm === 'féminin'
  ) {
    return 'female';
  }
  return 'male';
}

/**
 * Auto-detects header row and name/gender columns in a parsed sheet.
 */
export function guessStudentColumns(rows: string[][]): StudentColumnGuess {
  const maxScan = Math.min(rows.length, 20);
  let headerRowIndex = -1;
  let nameCol = -1;
  let firstNameCol = -1;
  let lastNameCol = -1;
  let genderCol = -1;

  for (let r = 0; r < maxScan; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    let rowMatches = 0;
    let tempFullCol = -1;
    let tempFirstCol = -1;
    let tempLastCol = -1;
    let tempGenderCol = -1;

    row.forEach((cell, cIdx) => {
      const h = normalizeHeader(cell);
      if (!h) return;

      const isKnownHeader = ARABIC_HEADER_KEYWORDS.some((kw) => h.includes(normalizeHeader(kw)));
      if (isKnownHeader) rowMatches++;

      if (
        h.includes('الاسم واللقب') ||
        h.includes('اللقب والاسم') ||
        h.includes('الاسم الكامل') ||
        h.includes('اسم الطالب') ||
        h.includes('اسم التلميذ') ||
        h === 'full name' ||
        h === 'student' ||
        h === 'student name' ||
        h === 'nom et prenom' ||
        h === 'nom & prenom'
      ) {
        tempFullCol = cIdx;
      } else if (
        h === 'اللقب' ||
        h === 'لقب' ||
        h === 'nom' ||
        h === 'last name' ||
        h === 'surname'
      ) {
        tempLastCol = cIdx;
      } else if (
        h === 'الاسم' ||
        h === 'اسم' ||
        h === 'prenom' ||
        h === 'first name'
      ) {
        tempFirstCol = cIdx;
      } else if (h === 'name' && tempFullCol === -1) {
        tempFullCol = cIdx;
      }

      if (h.includes('الجنس') || h.includes('النوع') || h === 'gender' || h === 'sex' || h === 'sexe') {
        tempGenderCol = cIdx;
      }
    });

    if (tempFullCol !== -1 || (tempFirstCol !== -1 && tempLastCol !== -1) || rowMatches >= 2) {
      headerRowIndex = r;
      nameCol = tempFullCol !== -1 ? tempFullCol : tempFirstCol;
      firstNameCol = tempFirstCol;
      lastNameCol = tempLastCol;
      genderCol = tempGenderCol;
      break;
    }
  }

  // Fallback when no header row is found: pick the column with the most non-numeric text entries
  if (headerRowIndex === -1 && rows.length > 0) {
    const colCount = Math.max(...rows.slice(0, 20).map((r) => r.length), 1);
    let bestCol = 0;
    let bestTextScore = -1;

    for (let c = 0; c < colCount; c++) {
      let textCount = 0;
      let totalLen = 0;
      for (let r = 0; r < Math.min(rows.length, 25); r++) {
        const val = normalizeText(rows[r]?.[c] ?? '');
        if (val && !isNumericOnly(val)) {
          textCount++;
          totalLen += val.length;
        }
      }
      const score = textCount * 100 + totalLen;
      if (score > bestTextScore) {
        bestTextScore = score;
        bestCol = c;
      }
    }

    return {
      headerRowIndex: -1,
      mode: 'single',
      nameCol: bestCol,
      lastNameCol: bestCol,
      firstNameCol: Math.min(bestCol + 1, colCount - 1),
      genderCol: -1,
    };
  }

  const mode: 'single' | 'split' =
    firstNameCol !== -1 && lastNameCol !== -1 && firstNameCol !== lastNameCol ? 'split' : 'single';

  return {
    headerRowIndex,
    mode,
    nameCol: nameCol !== -1 ? nameCol : 0,
    lastNameCol: lastNameCol !== -1 ? lastNameCol : 0,
    firstNameCol: firstNameCol !== -1 ? firstNameCol : 0,
    genderCol,
  };
}

export function extractStudentsFromRows(rows: string[][], config: StudentColumnGuess): Student[] {
  const startRow = config.headerRowIndex >= 0 ? config.headerRowIndex + 1 : 0;
  const students: Student[] = [];
  const seen = new Set<string>();

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;

    let fullName = '';
    if (config.mode === 'split') {
      const last = normalizeText(row[config.lastNameCol] ?? '');
      const first = normalizeText(row[config.firstNameCol] ?? '');
      fullName = [first, last].filter(Boolean).join(' ').trim();
    } else {
      fullName = cleanPastedName(row[config.nameCol] ?? '');
    }

    if (!fullName || isNumericOnly(fullName)) continue;

    // Skip obvious repeated header or summary rows
    const norm = normalizeHeader(fullName);
    if (
      norm === 'الاسم واللقب' ||
      norm === 'اللقب والاسم' ||
      norm === 'الاسم الكامل' ||
      norm === 'المجموع' ||
      norm === 'total'
    ) {
      continue;
    }

    if (seen.has(fullName)) continue;
    seen.add(fullName);

    const gender: 'male' | 'female' =
      config.genderCol >= 0 && row[config.genderCol]
        ? detectGender(row[config.genderCol])
        : 'male';

    students.push({
      id: `imp-${Date.now()}-${r}-${Math.random().toString(36).slice(2, 6)}`,
      name: fullName,
      gender,
    });
  }

  return students;
}

// --- QUESTIONS IMPORT & EXPORT ---

function parseCorrectOptionIndex(raw: string, options: string[]): number {
  const trimmed = normalizeText(raw);
  if (!trimmed) return 0;

  const num = Number(trimmed);
  if (!Number.isNaN(num) && Number.isInteger(num)) {
    if (num >= 1 && num <= 4) return num - 1;
    if (num === 0) return 0;
  }

  const lower = normalizeHeader(trimmed);
  if (lower === 'أ' || lower === 'ا' || lower === 'a') return 0;
  if (lower === 'ب' || lower === 'b') return 1;
  if (lower === 'ج' || lower === 'c') return 2;
  if (lower === 'د' || lower === 'd') return 3;

  const matchIdx = options.findIndex((o) => normalizeHeader(o) === lower);
  return matchIdx >= 0 ? matchIdx : 0;
}

export function guessQuestionColumns(rows: string[][]): QuestionColumnGuess {
  let headerRowIndex = -1;
  let questionCol = 0;
  const optionCols: [number, number, number, number] = [1, 2, 3, 4];
  let correctCol = 5;

  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r];
    if (!row) continue;
    const normalized = row.map(normalizeHeader);

    const qIdx = normalized.findIndex(
      (h) => h.includes('السؤال') || h.includes('سؤال') || h === 'question'
    );
    if (qIdx !== -1) {
      headerRowIndex = r;
      questionCol = qIdx;

      const optMatches: number[] = [];
      normalized.forEach((h, idx) => {
        if (
          idx !== qIdx &&
          (h.includes('خيار') ||
            h.includes('اختيار') ||
            h.includes('option') ||
            h.includes('choice') ||
            /^[أبجدabcd]$/.test(h))
        ) {
          optMatches.push(idx);
        }
      });

      if (optMatches.length >= 4) {
        optionCols[0] = optMatches[0];
        optionCols[1] = optMatches[1];
        optionCols[2] = optMatches[2];
        optionCols[3] = optMatches[3];
      } else {
        optionCols[0] = qIdx + 1;
        optionCols[1] = qIdx + 2;
        optionCols[2] = qIdx + 3;
        optionCols[3] = qIdx + 4;
      }

      const cIdx = normalized.findIndex(
        (h) =>
          h.includes('الصحيح') ||
          h.includes('الاجابه') ||
          h.includes('correct') ||
          h.includes('answer')
      );
      correctCol = cIdx !== -1 ? cIdx : optionCols[3] + 1;
      break;
    }
  }

  return { headerRowIndex, questionCol, optionCols, correctCol };
}

export function extractQuestionsFromRows(rows: string[][], config: QuestionColumnGuess): Question[] {
  const startRow = config.headerRowIndex >= 0 ? config.headerRowIndex + 1 : 0;
  const questions: Question[] = [];
  const baseId = Date.now();

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;

    const questionText = normalizeText(row[config.questionCol] ?? '');
    if (!questionText) continue;

    const options = config.optionCols.map((cIdx) => normalizeText(row[cIdx] ?? ''));
    const validOptions = options.filter((o) => o.length > 0);
    if (validOptions.length < 2) continue;

    const paddedOptions = [
      options[0] || '—',
      options[1] || '—',
      options[2] || '—',
      options[3] || '—',
    ];

    const correctAnswer = parseCorrectOptionIndex(row[config.correctCol] ?? '1', paddedOptions);

    questions.push({
      id: baseId + r,
      question: questionText,
      options: paddedOptions,
      correctAnswer,
    });
  }

  return questions;
}

export function parsePastedQuestionsText(text: string): Question[] {
  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return [];

  // Support pipe-separated format: Question | Opt1 | Opt2 | Opt3 | Opt4 | 1
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => l.includes('|'))) {
    const rows = lines.map((l) => l.split('|').map(normalizeText));
    return extractQuestionsFromRows(rows, {
      headerRowIndex: -1,
      questionCol: 0,
      optionCols: [1, 2, 3, 4],
      correctCol: 5,
    });
  }

  const rows = parseDelimitedText(clean);
  const guess = guessQuestionColumns(rows);
  return extractQuestionsFromRows(rows, guess);
}

// --- EXCEL TEMPLATES & EXPORTS ---

export async function downloadStudentTemplate() {
  const XLSX = await import('xlsx');
  const data = [
    ['الاسم واللقب', 'الجنس'],
    ['أحمد بن علي', 'ذكر'],
    ['سارة منصوري', 'أنثى'],
    ['يوسف قاسمي', 'ذكر'],
    ['مريم بوزيد', 'أنثى'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'قائمة الطلاب');
  XLSX.writeFile(wb, 'نموذج_قائمة_الطلاب.xlsx');
}

export async function exportStudentsToExcel(students: Student[]) {
  const XLSX = await import('xlsx');
  const data = [
    ['الرقم', 'الاسم واللقب', 'الجنس'],
    ...students.map((s, idx) => [idx + 1, s.name, s.gender === 'female' ? 'أنثى' : 'ذكر']),
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'الطلاب');
  XLSX.writeFile(wb, 'قائمة_الطلاب.xlsx');
}

export async function downloadQuestionTemplate() {
  const XLSX = await import('xlsx');
  const data = [
    ['السؤال', 'الخيار 1', 'الخيار 2', 'الخيار 3', 'الخيار 4', 'رقم الإجابة الصحيحة (1-4)'],
    ['ما هي وحدة قياس الكتلة في الجملة الدولية؟', 'الغرام', 'الكيلوغرام', 'النيوتن', 'المتر', 2],
    ['جهاز قياس شدة التيار الكهربائي هو:', 'الفولطمتر', 'الأوممتر', 'الأمبيرمتر', 'الدينامومتر', 3],
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'نموذج الأسئلة');
  XLSX.writeFile(wb, 'نموذج_بنك_الأسئلة.xlsx');
}

export async function exportQuestionsToExcel(questions: Question[]) {
  const XLSX = await import('xlsx');
  const data = [
    ['السؤال', 'الخيار 1', 'الخيار 2', 'الخيار 3', 'الخيار 4', 'رقم الإجابة الصحيحة', 'نمط السؤال', 'التفاصيل الإضافية'],
    ...questions.map((q) => {
      const qType = q.type || 'mcq';
      const typeLabel = QUESTION_TYPE_LABELS[qType] || QUESTION_TYPE_LABELS.mcq;

      if (qType === 'matching') {
        const pairs = (q.pairs || []).map((p) => `${p.left} ↔ ${p.right}`);
        return [
          q.question,
          pairs[0] ?? '',
          pairs[1] ?? '',
          pairs[2] ?? '',
          pairs[3] ?? '',
          pairs.slice(4).join(' | ') || 'ربط الأزواج',
          typeLabel,
          q.topic ?? '',
        ];
      }

      if (qType === 'drag_fill') {
        const tokens = q.correctTokens || [];
        return [
          q.question,
          q.fillTemplate || '',
          tokens[0] ?? '',
          tokens[1] ?? '',
          tokens[2] ?? '',
          tokens.join(' | '),
          typeLabel,
          (q.distractorTokens || []).join(' | '),
        ];
      }

      if (qType === 'drag_word') {
        const tokens = q.correctTokens || [];
        return [
          q.question,
          tokens[0] ?? '',
          tokens[1] ?? '',
          tokens[2] ?? '',
          tokens[3] ?? '',
          tokens.join(' | '),
          typeLabel,
          (q.distractorTokens || []).join(' | '),
        ];
      }

      if (qType === 'classify') {
        const cats = q.categories || [];
        const items = (q.classifyItems || []).map(
          (it) => `${it.text} (${cats[it.categoryIndex] || ''})`
        );
        return [
          q.question,
          cats[0] ?? '',
          cats[1] ?? '',
          cats[2] ?? '',
          cats[3] ?? '',
          items.join(' | '),
          typeLabel,
          q.topic ?? '',
        ];
      }

      if (qType === 'ordering') {
        const steps = q.orderItems || [];
        return [
          q.question,
          steps[0] ?? '',
          steps[1] ?? '',
          steps[2] ?? '',
          steps[3] ?? '',
          steps.join(' ← '),
          typeLabel,
          q.orderDirectionLabel || q.topic || '',
        ];
      }

      if (qType === 'find_error') {
        const segs = q.errorSegments || [];
        const fix = q.correctionOptions?.[q.correctCorrectionIndex ?? 0] ?? '';
        return [
          q.question,
          segs.join(' '),
          segs[q.errorIndex ?? 0] ?? '',
          fix,
          '',
          fix,
          typeLabel,
          q.topic ?? '',
        ];
      }

      if (qType === 'true_false') {
        return [
          q.question,
          q.options?.[0] ?? 'صحيح',
          q.options?.[1] ?? 'خطأ',
          '',
          '',
          q.correctAnswer + 1,
          typeLabel,
          q.topic ?? '',
        ];
      }

      return [
        q.question,
        q.options?.[0] ?? '',
        q.options?.[1] ?? '',
        q.options?.[2] ?? '',
        q.options?.[3] ?? '',
        q.correctAnswer + 1,
        typeLabel,
        q.topic ?? '',
      ];
    }),
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'بنك الأسئلة');
  XLSX.writeFile(wb, 'بنك_الأسئلة.xlsx');
}

// --- JSON QUESTION BANK IMPORT, AUTO-CLASSIFICATION & EXPORT ---

export interface JsonQuestionImportResult {
  questions: Question[];
  skippedCount: number;
  typeCounts: Record<QuestionType, number>;
  hasExplicitLevels: boolean;
}

function parseQuestionTypeAlias(raw: unknown): QuestionType | null {
  if (typeof raw !== 'string') return null;
  const norm = normalizeHeader(raw).replace(/[/:\\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!norm) return null;

  if (
    norm === 'mcq' ||
    norm === 'qcm' ||
    norm === 'multiple choice' ||
    norm === 'multiplechoice' ||
    norm === 'choice' ||
    norm.includes('اختيار من متعدد') ||
    norm.includes('اختيار متعدد') ||
    norm.includes('متعدد الخيارات')
  ) {
    return 'mcq';
  }

  if (
    norm === 'true false' ||
    norm === 'truefalse' ||
    norm === 'tf' ||
    norm === 'boolean' ||
    norm === 'bool' ||
    norm === 'vrai faux' ||
    norm === 'vraifaux' ||
    norm.includes('صح ام خطا') ||
    norm.includes('صح او خطا') ||
    norm.includes('صح وخطا') ||
    norm.includes('صواب وخطا') ||
    norm.includes('صح خطا')
  ) {
    return 'true_false';
  }

  if (
    norm === 'matching' ||
    norm === 'match' ||
    norm === 'pairs' ||
    norm === 'pair' ||
    norm === 'association' ||
    norm.includes('ربط') ||
    norm.includes('مزاوجه') ||
    norm.includes('وصل')
  ) {
    return 'matching';
  }

  if (
    norm === 'drag fill' ||
    norm === 'dragfill' ||
    norm === 'fill' ||
    norm === 'fill blank' ||
    norm === 'fill in blank' ||
    norm === 'fill in the blank' ||
    norm === 'cloze' ||
    norm === 'complete' ||
    norm.includes('اكمال العباره') ||
    norm.includes('سحب لاكمال') ||
    norm.includes('ملء الفراغ') ||
    norm.includes('املا الفراغ')
  ) {
    return 'drag_fill';
  }

  if (
    norm === 'classify' ||
    norm === 'classification' ||
    norm === 'categorize' ||
    norm === 'categories' ||
    norm === 'sort' ||
    norm === 'sorting' ||
    norm === 'bins' ||
    norm.includes('تصنيف') ||
    norm.includes('صناديق') ||
    norm.includes('مجموعات')
  ) {
    return 'classify';
  }

  if (
    norm === 'ordering' ||
    norm === 'sequence' ||
    norm === 'steps' ||
    norm === 'rank' ||
    norm === 'ranking' ||
    norm.includes('الترتيب التسلسلي') ||
    norm.includes('ترتيب تسلسلي') ||
    norm.includes('ترتيب خطوات') ||
    norm.includes('ترتيب قيم')
  ) {
    return 'ordering';
  }

  if (
    norm === 'find error' ||
    norm === 'finderror' ||
    norm === 'spot error' ||
    norm === 'spoterror' ||
    norm === 'error' ||
    norm === 'fix error' ||
    norm === 'correction' ||
    norm.includes('اكتشف الخطا') ||
    norm.includes('تصحيح الخطا') ||
    norm.includes('صحح المعادله') ||
    norm.includes('صحح العباره')
  ) {
    return 'find_error';
  }

  if (
    norm === 'drag word' ||
    norm === 'dragword' ||
    norm === 'drag' ||
    norm === 'order' ||
    norm === 'reorder' ||
    norm === 'arrange' ||
    norm === 'word order' ||
    norm === 'tokens' ||
    norm === 'letters' ||
    norm.includes('سحب الكلمات') ||
    norm.includes('سحب الحروف') ||
    norm.includes('ترتيب الكلمات') ||
    norm.includes('ترتيب الحروف')
  ) {
    return 'drag_word';
  }

  return null;
}

function parseGradeLevelAlias(raw: unknown): GradeLevel | null {
  if (typeof raw === 'number') {
    if (raw === 1) return '1am';
    if (raw === 2) return '2am';
    if (raw === 3) return '3am';
    if (raw === 4) return '4am';
  }
  if (typeof raw !== 'string') return null;
  const norm = normalizeHeader(raw);
  if (!norm) return null;
  if (norm === '1am' || norm === '1م' || norm === '1' || norm.includes('1 متوسط') || norm.includes('اولي متوسط')) {
    return '1am';
  }
  if (norm === '2am' || norm === '2م' || norm === '2' || norm.includes('2 متوسط') || norm.includes('ثانيه متوسط')) {
    return '2am';
  }
  if (norm === '3am' || norm === '3م' || norm === '3' || norm.includes('3 متوسط') || norm.includes('ثالثه متوسط')) {
    return '3am';
  }
  if (norm === '4am' || norm === '4م' || norm === '4' || norm.includes('4 متوسط') || norm.includes('رابعه متوسط')) {
    return '4am';
  }
  return null;
}

function isTrueKeyword(val: unknown): boolean {
  if (typeof val === 'boolean') return val === true;
  if (typeof val !== 'string') return false;
  const norm = normalizeHeader(val);
  return (
    norm === 'true' ||
    norm === 'صحيح' ||
    norm === 'صح' ||
    norm === 'صواب' ||
    norm === 'vrai' ||
    norm === 'yes' ||
    norm === 'نعم'
  );
}

function isFalseKeyword(val: unknown): boolean {
  if (typeof val === 'boolean') return val === false;
  if (typeof val !== 'string') return false;
  const norm = normalizeHeader(val);
  return (
    norm === 'false' ||
    norm === 'خطا' ||
    norm === 'غير صحيح' ||
    norm === 'faux' ||
    norm === 'no' ||
    norm === 'لا'
  );
}

function normalizeBlankMarkers(text: string): string {
  return normalizeText(text)
    .replace(/_{3,}/g, '___')
    .replace(/\.{4,}/g, '___')
    .replace(/\[(?:blank|\.{2,}|_+)\]/gi, '___')
    .replace(/\{(?:blank|\d+)\}/gi, '___')
    .replace(/\(___+\)/g, '___');
}

function parseTokenArray(raw: unknown, maxCount = 10): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string' || typeof item === 'number') {
          return normalizeText(item).slice(0, 120);
        }
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return normalizeText(obj.text ?? obj.label ?? obj.value ?? obj.token ?? '').slice(0, 120);
        }
        return '';
      })
      .filter(Boolean)
      .slice(0, maxCount);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const splitter = raw.includes('|') ? '|' : raw.includes('،') ? '،' : raw.includes(',') ? ',' : /\s+/;
    return raw
      .split(splitter)
      .map((s) => normalizeText(s).slice(0, 120))
      .filter(Boolean)
      .slice(0, maxCount);
  }
  return [];
}

function parsePairsArray(raw: unknown): MatchingPair[] {
  if (!Array.isArray(raw)) return [];
  const pairs: MatchingPair[] = [];

  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      const left = normalizeText(item[0]).slice(0, 200);
      const right = normalizeText(item[1]).slice(0, 200);
      if (left && right) pairs.push({ left, right });
    } else if (typeof item === 'string') {
      const arrowSplit = item.split(/\s*(?:↔|->|=>|<->|::)\s*/);
      if (arrowSplit.length >= 2) {
        const left = normalizeText(arrowSplit[0]).slice(0, 200);
        const right = normalizeText(arrowSplit.slice(1).join(' ')).slice(0, 200);
        if (left && right) pairs.push({ left, right });
      }
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const left = normalizeText(
        obj.left ?? obj.term ?? obj.source ?? obj.first ?? obj.key ?? obj.a ?? obj.prompt ?? ''
      ).slice(0, 200);
      const right = normalizeText(
        obj.right ?? obj.definition ?? obj.target ?? obj.second ?? obj.value ?? obj.b ?? obj.match ?? ''
      ).slice(0, 200);
      if (left && right) pairs.push({ left, right });
    }
    if (pairs.length >= 6) break;
  }

  return pairs;
}

function areTokensLtr(tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  return tokens.every((tok) => /^[A-Za-z0-9+\-*/=().,\s→←]+$/.test(tok));
}

function extractRawOptions(raw: Record<string, unknown>): {
  options: string[];
  markedCorrectIndex: number | null;
} {
  const candidate = raw.options ?? raw.choices ?? raw.alternatives;
  if (!Array.isArray(candidate)) {
    return { options: [], markedCorrectIndex: null };
  }
  const options: string[] = [];
  let markedCorrectIndex: number | null = null;

  candidate.slice(0, 6).forEach((entry, idx) => {
    if (typeof entry === 'string' || typeof entry === 'number') {
      const clean = normalizeText(entry).slice(0, 250);
      if (clean) options.push(clean);
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const clean = normalizeText(obj.text ?? obj.label ?? obj.value ?? obj.option ?? '').slice(0, 250);
      if (clean) {
        const currentIdx = options.length;
        options.push(clean);
        if ((obj.isCorrect === true || obj.correct === true) && markedCorrectIndex === null) {
          markedCorrectIndex = currentIdx;
        }
      }
      void idx;
    }
  });

  return { options, markedCorrectIndex };
}

function resolveMcqCorrectIndex(
  raw: Record<string, unknown>,
  options: string[],
  markedCorrectIndex: number | null
): number {
  if (markedCorrectIndex !== null && markedCorrectIndex < options.length) {
    return markedCorrectIndex;
  }

  const rawAnswer =
    raw.correctAnswer ??
    raw.correctIndex ??
    raw.answerIndex ??
    raw.correctOption ??
    raw.answer ??
    raw.correct;

  if (typeof rawAnswer === 'number' && Number.isFinite(rawAnswer)) {
    const intVal = Math.floor(rawAnswer);
    const usesOneBasedField =
      raw.correctAnswer === undefined &&
      raw.correctIndex === undefined &&
      raw.answerIndex === undefined &&
      raw.correctOption !== undefined;
    const adjusted = usesOneBasedField && intVal >= 1 ? intVal - 1 : intVal;
    return Math.min(Math.max(0, adjusted), Math.max(0, options.length - 1), 5);
  }

  if (typeof rawAnswer === 'string') {
    const trimmed = normalizeText(rawAnswer);
    if (trimmed) {
      const asNum = Number(trimmed);
      if (!Number.isNaN(asNum) && Number.isInteger(asNum)) {
        if (asNum >= 0 && asNum < options.length && raw.correctAnswer !== undefined) {
          return asNum;
        }
        if (asNum >= 1 && asNum <= options.length) {
          return asNum - 1;
        }
      }
      const lower = normalizeHeader(trimmed);
      if (lower === 'أ' || lower === 'ا' || lower === 'a') return 0;
      if (lower === 'ب' || lower === 'b') return 1 < options.length ? 1 : 0;
      if (lower === 'ج' || lower === 'c') return 2 < options.length ? 2 : 0;
      if (lower === 'د' || lower === 'd') return 3 < options.length ? 3 : 0;

      const idx = options.findIndex((o) => normalizeHeader(o) === lower);
      if (idx >= 0) return idx;
    }
  }

  return 0;
}

interface RawJsonCandidate {
  item: unknown;
  groupTypeHint?: QuestionType;
  groupLevelHint?: GradeLevel;
}

function collectJsonCandidates(parsed: unknown): RawJsonCandidate[] {
  if (Array.isArray(parsed)) {
    return parsed.map((item) => ({ item }));
  }
  if (!parsed || typeof parsed !== 'object') {
    return [];
  }

  const obj = parsed as Record<string, unknown>;
  const wrapperKeys = ['questions', 'items', 'data', 'bank', 'quiz', 'records', 'results'];
  for (const key of wrapperKeys) {
    if (Array.isArray(obj[key])) {
      return (obj[key] as unknown[]).map((item) => ({ item }));
    }
  }

  // Check if grouped by QuestionType or GradeLevel keys
  const grouped: RawJsonCandidate[] = [];
  for (const [key, val] of Object.entries(obj)) {
    if (Array.isArray(val)) {
      const typeHint = parseQuestionTypeAlias(key) ?? undefined;
      const levelHint = parseGradeLevelAlias(key) ?? undefined;
      val.forEach((item) => {
        grouped.push({ item, groupTypeHint: typeHint, groupLevelHint: levelHint });
      });
    }
  }
  if (grouped.length > 0) {
    return grouped;
  }

  // Single question object
  if (obj.question || obj.text || obj.prompt || obj.fillTemplate) {
    return [{ item: obj }];
  }

  return [];
}

/**
 * Parses a JSON string representing a question bank and automatically classifies
 * each question into its appropriate QuestionType (mcq, true_false, matching, drag_fill, drag_word).
 */
export function parseJsonQuestionsBank(jsonText: string): JsonQuestionImportResult {
  const cleaned = jsonText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return {
      questions: [],
      skippedCount: 0,
      typeCounts: {
        mcq: 0,
        true_false: 0,
        matching: 0,
        drag_fill: 0,
        drag_word: 0,
        classify: 0,
        ordering: 0,
        find_error: 0,
      },
      hasExplicitLevels: false,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('صيغة JSON غير صالحة. تأكد من سلامة الأقواس وعلامات التنصيص والفواصل.');
  }

  const candidates = collectJsonCandidates(parsed);
  if (candidates.length === 0) {
    throw new Error('لم يتم العثور على مصفوفة أسئلة داخل ملف JSON.');
  }

  const baseId = Date.now();
  const usedIds = new Set<number>();
  const questions: Question[] = [];
  let skippedCount = 0;
  let hasExplicitLevels = false;
  const typeCounts: Record<QuestionType, number> = {
    mcq: 0,
    true_false: 0,
    matching: 0,
    drag_fill: 0,
    drag_word: 0,
    classify: 0,
    ordering: 0,
    find_error: 0,
  };

  candidates.forEach(({ item, groupTypeHint, groupLevelHint }, idx) => {
    if (!item || typeof item !== 'object') {
      skippedCount++;
      return;
    }

    const raw = item as Record<string, unknown>;
    const rawQuestionText = normalizeText(
      raw.question ?? raw.prompt ?? raw.title ?? raw.text ?? raw.statement ?? ''
    );
    const rawFillTemplate = normalizeBlankMarkers(
      String(raw.fillTemplate ?? raw.template ?? raw.sentence ?? raw.clozeText ?? raw.fillText ?? '')
    );

    const pairs = parsePairsArray(raw.pairs ?? raw.matches ?? raw.matchingPairs ?? raw.leftRight);

    // Parse classify fields
    const categories = Array.isArray(raw.categories ?? raw.bins ?? raw.groups)
      ? ((raw.categories ?? raw.bins ?? raw.groups) as unknown[])
          .map((c) => normalizeText(c).slice(0, 80))
          .filter(Boolean)
          .slice(0, 4)
      : [];
    const classifyItemsRaw = raw.classifyItems ?? raw.cards ?? raw.categorizeItems;
    const classifyItems: ClassifyItem[] = [];
    if (Array.isArray(classifyItemsRaw) && categories.length >= 2) {
      for (const entry of classifyItemsRaw) {
        if (!entry || typeof entry !== 'object') continue;
        const obj = entry as Record<string, unknown>;
        const text = normalizeText(obj.text ?? obj.label ?? obj.item ?? '').slice(0, 120);
        let categoryIndex =
          typeof obj.categoryIndex === 'number' && Number.isFinite(obj.categoryIndex)
            ? Math.floor(obj.categoryIndex)
            : -1;
        if (categoryIndex < 0 && typeof obj.category === 'string') {
          const catNorm = normalizeHeader(obj.category);
          categoryIndex = categories.findIndex((c) => normalizeHeader(c) === catNorm);
        }
        if (text && categoryIndex >= 0 && categoryIndex < categories.length) {
          classifyItems.push({ text, categoryIndex });
        }
        if (classifyItems.length >= 12) break;
      }
    }

    // Parse ordering fields
    const orderItems = Array.isArray(raw.orderItems ?? raw.steps ?? raw.orderedItems)
      ? ((raw.orderItems ?? raw.steps ?? raw.orderedItems) as unknown[])
          .map((s) => normalizeText(s).slice(0, 160))
          .filter(Boolean)
          .slice(0, 8)
      : [];
    const orderDirectionLabel = normalizeText(
      raw.orderDirectionLabel ?? raw.direction ?? raw.orderHint ?? ''
    ).slice(0, 120);

    // Parse find_error fields
    const errorSegments = Array.isArray(raw.errorSegments ?? raw.segments ?? raw.parts)
      ? ((raw.errorSegments ?? raw.segments ?? raw.parts) as unknown[])
          .map((s) => normalizeText(s).slice(0, 120))
          .filter(Boolean)
          .slice(0, 12)
      : [];
    const correctionOptions = Array.isArray(raw.correctionOptions ?? raw.corrections ?? raw.fixes)
      ? ((raw.correctionOptions ?? raw.corrections ?? raw.fixes) as unknown[])
          .map((s) => normalizeText(s).slice(0, 120))
          .filter(Boolean)
          .slice(0, 4)
      : [];

    const correctTokens = parseTokenArray(
      raw.correctTokens ??
        raw.tokens ??
        raw.blanks ??
        raw.correctWords ??
        raw.letters ??
        raw.chars ??
        raw.sequence ??
        (Array.isArray(raw.answers) && !raw.options ? raw.answers : undefined),
      10
    );
    const distractorTokens = parseTokenArray(
      raw.distractorTokens ?? raw.distractors ?? raw.wrongTokens ?? raw.extraTokens,
      10
    );
    const { options, markedCorrectIndex } = extractRawOptions(raw);

    const explicitType =
      parseQuestionTypeAlias(raw.type ?? raw.questionType ?? raw.pattern ?? raw.format ?? raw.kind) ??
      groupTypeHint ??
      null;

    // Auto-classify by structure when explicit type is absent or reinforce classification
    let detectedType: QuestionType | null = explicitType;

    const questionHasBlanks = normalizeBlankMarkers(rawQuestionText).includes('___');
    const templateToUse = rawFillTemplate || (questionHasBlanks ? normalizeBlankMarkers(rawQuestionText) : '');

    if (!detectedType) {
      if (categories.length >= 2 && classifyItems.length >= 2) {
        detectedType = 'classify';
      } else if (orderItems.length >= 2) {
        detectedType = 'ordering';
      } else if (errorSegments.length >= 2 && correctionOptions.length >= 2) {
        detectedType = 'find_error';
      } else if (pairs.length >= 2) {
        detectedType = 'matching';
      } else if (templateToUse.includes('___') && correctTokens.length > 0) {
        detectedType = 'drag_fill';
      } else if (
        correctTokens.length > 0 ||
        typeof raw.ordered === 'boolean' ||
        typeof raw.ltrTokens === 'boolean'
      ) {
        detectedType = 'drag_word';
      } else {
        const tfAnswer = raw.correctAnswer ?? raw.answer ?? raw.correct ?? raw.isTrue;
        const optionsAreTF =
          options.length === 2 &&
          ((isTrueKeyword(options[0]) && isFalseKeyword(options[1])) ||
            (isFalseKeyword(options[0]) && isTrueKeyword(options[1])));
        if (
          optionsAreTF ||
          typeof tfAnswer === 'boolean' ||
          (options.length === 0 && (isTrueKeyword(tfAnswer) || isFalseKeyword(tfAnswer)))
        ) {
          detectedType = 'true_false';
        } else if (options.length >= 2) {
          detectedType = 'mcq';
        }
      }
    }

    if (!detectedType) {
      skippedCount++;
      return;
    }

    // Build validated Question per detected pattern
    const rawLevel = parseGradeLevelAlias(raw.level ?? raw.grade ?? raw.year ?? groupLevelHint);
    if (rawLevel) hasExplicitLevels = true;
    const topic = normalizeText(raw.topic ?? raw.unit ?? raw.category ?? '').slice(0, 120);

    let numericId =
      typeof raw.id === 'number' && Number.isFinite(raw.id) && raw.id > 0
        ? Math.floor(raw.id)
        : baseId + idx;
    while (usedIds.has(numericId)) {
      numericId++;
    }
    usedIds.add(numericId);

    const safePrompt = (rawQuestionText || (detectedType === 'drag_fill' ? 'اسحب الكلمات المناسبة لإكمال العبارة:' : ''))
      .trim()
      .slice(0, 500);
    if (safePrompt.length < 2) {
      skippedCount++;
      return;
    }

    if (detectedType === 'classify') {
      if (categories.length < 2 || classifyItems.length < 2) {
        skippedCount++;
        return;
      }
      typeCounts.classify++;
      questions.push({
        id: numericId,
        type: 'classify',
        question: safePrompt,
        options: [],
        correctAnswer: 0,
        categories,
        classifyItems,
        ...(rawLevel ? { level: rawLevel } : {}),
        ...(topic ? { topic } : {}),
      });
      return;
    }

    if (detectedType === 'ordering') {
      if (orderItems.length < 2) {
        skippedCount++;
        return;
      }
      typeCounts.ordering++;
      questions.push({
        id: numericId,
        type: 'ordering',
        question: safePrompt,
        options: [],
        correctAnswer: 0,
        orderItems,
        ...(orderDirectionLabel ? { orderDirectionLabel } : {}),
        ...(rawLevel ? { level: rawLevel } : {}),
        ...(topic ? { topic } : {}),
      });
      return;
    }

    if (detectedType === 'find_error') {
      if (errorSegments.length < 2 || correctionOptions.length < 2) {
        skippedCount++;
        return;
      }
      const rawErrIdx = Number(raw.errorIndex ?? raw.wrongIndex ?? 0);
      const errorIndex = Number.isInteger(rawErrIdx)
        ? Math.min(Math.max(0, rawErrIdx), errorSegments.length - 1)
        : 0;
      const rawFixIdx = Number(raw.correctCorrectionIndex ?? raw.correctFixIndex ?? 0);
      const correctCorrectionIndex = Number.isInteger(rawFixIdx)
        ? Math.min(Math.max(0, rawFixIdx), correctionOptions.length - 1)
        : 0;
      const ltrTokens =
        typeof raw.ltrTokens === 'boolean' ? raw.ltrTokens : areTokensLtr(errorSegments);
      typeCounts.find_error++;
      questions.push({
        id: numericId,
        type: 'find_error',
        question: safePrompt,
        options: [],
        correctAnswer: 0,
        errorSegments,
        errorIndex,
        correctionOptions,
        correctCorrectionIndex,
        ltrTokens,
        ...(rawLevel ? { level: rawLevel } : {}),
        ...(topic ? { topic } : {}),
      });
      return;
    }

    if (detectedType === 'matching') {
      if (pairs.length === 0) {
        skippedCount++;
        return;
      }
      typeCounts.matching++;
      questions.push({
        id: numericId,
        type: 'matching',
        question: safePrompt,
        options: [],
        correctAnswer: 0,
        pairs,
        ...(rawLevel ? { level: rawLevel } : {}),
        ...(topic ? { topic } : {}),
      });
      return;
    }

    if (detectedType === 'drag_fill') {
      const finalTemplate = (templateToUse || safePrompt).slice(0, 600);
      if (!finalTemplate || correctTokens.length === 0) {
        skippedCount++;
        return;
      }
      typeCounts.drag_fill++;
      questions.push({
        id: numericId,
        type: 'drag_fill',
        question: safePrompt,
        options: [],
        correctAnswer: 0,
        fillTemplate: finalTemplate,
        correctTokens,
        distractorTokens,
        ...(rawLevel ? { level: rawLevel } : {}),
        ...(topic ? { topic } : {}),
      });
      return;
    }

    if (detectedType === 'drag_word') {
      if (correctTokens.length === 0) {
        skippedCount++;
        return;
      }
      const ordered = typeof raw.ordered === 'boolean' ? raw.ordered : true;
      const ltrTokens =
        typeof raw.ltrTokens === 'boolean' ? raw.ltrTokens : areTokensLtr(correctTokens);
      typeCounts.drag_word++;
      questions.push({
        id: numericId,
        type: 'drag_word',
        question: safePrompt,
        options: [],
        correctAnswer: 0,
        correctTokens,
        distractorTokens,
        ordered,
        ltrTokens,
        ...(rawLevel ? { level: rawLevel } : {}),
        ...(topic ? { topic } : {}),
      });
      return;
    }

    if (detectedType === 'true_false') {
      const tfRaw = raw.correctAnswer ?? raw.answer ?? raw.correct ?? raw.isTrue;
      let tfIndex = 0;
      if (typeof tfRaw === 'boolean') {
        tfIndex = tfRaw ? 0 : 1;
      } else if (isTrueKeyword(tfRaw)) {
        tfIndex = 0;
      } else if (isFalseKeyword(tfRaw)) {
        tfIndex = 1;
      } else if (typeof tfRaw === 'number' && (tfRaw === 0 || tfRaw === 1)) {
        if (options.length === 2 && isFalseKeyword(options[0]) && isTrueKeyword(options[1])) {
          tfIndex = tfRaw === 0 ? 1 : 0;
        } else {
          tfIndex = tfRaw;
        }
      } else if (markedCorrectIndex !== null) {
        if (options.length === 2 && isFalseKeyword(options[markedCorrectIndex])) {
          tfIndex = 1;
        } else {
          tfIndex = markedCorrectIndex === 1 ? 1 : 0;
        }
      }
      typeCounts.true_false++;
      questions.push({
        id: numericId,
        type: 'true_false',
        question: safePrompt,
        options: ['صحيح', 'خطأ'],
        correctAnswer: tfIndex,
        ...(rawLevel ? { level: rawLevel } : {}),
        ...(topic ? { topic } : {}),
      });
      return;
    }

    // mcq
    if (options.length < 2) {
      skippedCount++;
      return;
    }
    const correctAnswer = resolveMcqCorrectIndex(raw, options, markedCorrectIndex);
    typeCounts.mcq++;
    questions.push({
      id: numericId,
      type: 'mcq',
      question: safePrompt,
      options,
      correctAnswer,
      ...(rawLevel ? { level: rawLevel } : {}),
      ...(topic ? { topic } : {}),
    });
  });

  return {
    questions,
    skippedCount,
    typeCounts,
    hasExplicitLevels,
  };
}

export function downloadQuestionJsonTemplate() {
  const sampleBank = {
    questions: [
      {
        question: 'ما هي وحدة قياس شدة القوة في الجملة الدولية؟',
        options: ['الغرام', 'النيوتن', 'الجول', 'الواط'],
        correctAnswer: 1,
        level: '3am',
        topic: 'الميكانيك',
      },
      {
        question: 'الاحتراق التام لغاز الميثان يحدث بوفرة غاز الأكسجين وينتج عنه لهب أزرق.',
        correctAnswer: true,
        level: '3am',
        topic: 'التفاعل الكيميائي',
      },
      {
        question: 'اربط كل غاز بطريقة الكشف عنه:',
        pairs: [
          { left: 'غاز الهيدروجين (H2)', right: 'يحدث فرقعة عند تقريب عود ثقاب' },
          { left: 'غاز ثنائي أكسيد الكربون (CO2)', right: 'يعكّر رائق الكلس' },
          { left: 'غاز الأكسجين (O2)', right: 'يزيد من توهج اللهب' },
        ],
        level: '3am',
        topic: 'التفاعل الكيميائي',
      },
      {
        question: 'اسحب الكلمات المناسبة لإكمال القاعدة:',
        fillTemplate: 'تُكتب المتفاعلات على ___ السهم، بينما تُكتب النواتج على ___.',
        correctTokens: ['يسار', 'يمينه'],
        distractorTokens: ['أسفل', 'وسط'],
        level: '3am',
        topic: 'معادلة التفاعل الكيميائي',
      },
      {
        question: 'اسحب الحروف بالترتيب لتكوين الصيغة الكيميائية للماء:',
        correctTokens: ['H', '2', 'O'],
        distractorTokens: ['C', 'N'],
        ordered: true,
        ltrTokens: true,
        level: '3am',
        topic: 'معادلة التفاعل الكيميائي',
      },
      {
        question: 'صنّف التحولات التالية إلى فيزيائية أو كيميائية:',
        categories: ['تحول فيزيائي', 'تحول كيميائي'],
        classifyItems: [
          { text: 'انصهار الجليد', categoryIndex: 0 },
          { text: 'احتراق الميثان', categoryIndex: 1 },
          { text: 'تبخر الماء', categoryIndex: 0 },
          { text: 'صدأ الحديد', categoryIndex: 1 },
        ],
        level: '3am',
        topic: 'التفاعل الكيميائي',
      },
      {
        question: 'رتّب وحدات الكتلة تصاعدياً من الأصغر إلى الأكبر:',
        orderDirectionLabel: 'من الأصغر إلى الأكبر',
        orderItems: ['mg', 'g', 'kg', 't'],
        level: '3am',
        topic: 'المقادير الفيزيائية',
      },
      {
        question: 'اكتشف الجزء الخاطئ في المعادلة التالية وصحّحه:',
        errorSegments: ['CH4(g)', '+', 'O2(g)', '→', 'CO2(g)', '+', '2 H2O(l)'],
        errorIndex: 2,
        correctionOptions: ['2 O2(g)', '3 O2(g)', '4 O2(g)'],
        correctCorrectionIndex: 0,
        ltrTokens: true,
        level: '3am',
        topic: 'معادلة التفاعل الكيميائي',
      },
    ],
  };

  const blob = new Blob([JSON.stringify(sampleBank, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'نموذج_بنك_الأسئلة.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportQuestionsToJson(questions: Question[]) {
  const payload = {
    exportedAt: new Date().toISOString(),
    count: questions.length,
    questions: questions.map((q) => {
      const base: Record<string, unknown> = {
        id: q.id,
        type: q.type || 'mcq',
        question: q.question,
        level: q.level || '3am',
      };
      if (q.topic) base.topic = q.topic;
      if ((q.type || 'mcq') === 'matching') {
        base.pairs = q.pairs || [];
      } else if (q.type === 'drag_fill') {
        base.fillTemplate = q.fillTemplate || '';
        base.correctTokens = q.correctTokens || [];
        if (q.distractorTokens?.length) base.distractorTokens = q.distractorTokens;
      } else if (q.type === 'drag_word') {
        base.correctTokens = q.correctTokens || [];
        if (q.distractorTokens?.length) base.distractorTokens = q.distractorTokens;
        base.ordered = q.ordered ?? true;
        base.ltrTokens = q.ltrTokens ?? false;
      } else if (q.type === 'classify') {
        base.categories = q.categories || [];
        base.classifyItems = q.classifyItems || [];
      } else if (q.type === 'ordering') {
        base.orderItems = q.orderItems || [];
        if (q.orderDirectionLabel) base.orderDirectionLabel = q.orderDirectionLabel;
      } else if (q.type === 'find_error') {
        base.errorSegments = q.errorSegments || [];
        base.errorIndex = q.errorIndex ?? 0;
        base.correctionOptions = q.correctionOptions || [];
        base.correctCorrectionIndex = q.correctCorrectionIndex ?? 0;
        base.ltrTokens = q.ltrTokens ?? false;
      } else {
        base.options = q.options || [];
        base.correctAnswer = q.correctAnswer ?? 0;
      }
      return base;
    }),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'بنك_الأسئلة.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
