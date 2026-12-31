/**
 * Pure CSV and JSON conversion helpers.
 *
 * Parsing follows RFC 4180 quoting for comma, semicolon, tab and pipe
 * delimiters, accepts CRLF, LF and CR record endings, and skips blank lines.
 * Every input and output is bounded so callers can run conversions locally on
 * untrusted text without logging or uploading it.
 */

export type CsvDelimiter = ',' | ';' | '\t' | '|';

export const CSV_DELIMITERS: readonly CsvDelimiter[] = [',', ';', '\t', '|'];

/** Largest CSV or JSON input accepted, in characters. */
export const CSV_MAX_CHARS = 1_000_000;
/** Largest number of records accepted. */
export const CSV_MAX_ROWS = 50_000;
/** Largest number of columns accepted per record. */
export const CSV_MAX_COLUMNS = 200;

export type CsvErrorCode =
  | 'empty'
  | 'too-large'
  | 'quote'
  | 'rows'
  | 'columns'
  | 'json'
  | 'json-shape'
  | 'no-data';

const CSV_ERROR_MESSAGES: Record<CsvErrorCode, string> = {
  empty: 'There is no CSV data to convert.',
  'too-large': 'The input exceeds the maximum supported length.',
  quote: 'A quoted CSV field is malformed or unterminated.',
  rows: 'The data has too many rows.',
  columns: 'The data has too many columns.',
  json: 'The input is not valid JSON.',
  'json-shape': 'The JSON must be an array of objects.',
  'no-data': 'There are no rows to convert.',
};

/** Typed failure so callers can map each conversion problem separately. */
export class CsvError extends Error {
  readonly code: CsvErrorCode;

  constructor(code: CsvErrorCode, message?: string) {
    super(message ?? CSV_ERROR_MESSAGES[code]);
    this.name = 'CsvError';
    this.code = code;
  }
}

export interface CsvToJsonOptions {
  delimiter?: CsvDelimiter;
  header?: boolean;
}

export interface CsvToJsonResult {
  json: string;
  rowCount: number;
  columnCount: number;
}

export interface JsonToCsvOptions {
  delimiter?: CsvDelimiter;
}

export interface JsonToCsvResult {
  csv: string;
  rowCount: number;
  columnCount: number;
}

function stripBom(input: string): string {
  return input.startsWith('\uFEFF') ? input.slice(1) : input;
}

function isDelimiterChar(ch: string): ch is CsvDelimiter {
  return ch === ',' || ch === ';' || ch === '\t' || ch === '|';
}

/**
 * Choose a delimiter from the first logical record.
 *
 * Delimiters inside quoted fields are ignored and ties resolve in the order
 * comma, semicolon, tab, pipe. Input without delimiters defaults to comma.
 */
export function detectDelimiter(input: string): CsvDelimiter {
  const text = stripBom(input);
  const counts: Record<CsvDelimiter, number> = { ',': 0, ';': 0, '\t': 0, '|': 0 };
  let inQuotes = false;
  let fieldHasChars = false;

  for (let index = 0; index < text.length; index += 1) {
    const ch = text.charAt(index);
    if (inQuotes) {
      if (ch === '"') {
        if (text.charAt(index + 1) === '"') {
          index += 1;
        } else {
          inQuotes = false;
        }
      }
      continue;
    }
    if (ch === '"' && !fieldHasChars) {
      inQuotes = true;
      fieldHasChars = true;
      continue;
    }
    if (ch === '\r' || ch === '\n') break;
    if (isDelimiterChar(ch)) {
      counts[ch] += 1;
      fieldHasChars = false;
      continue;
    }
    fieldHasChars = true;
  }

  let best: CsvDelimiter = ',';
  for (const delimiter of CSV_DELIMITERS) {
    if (counts[delimiter] > counts[best]) best = delimiter;
  }
  return best;
}

/**
 * Parse CSV text into rows of string fields.
 *
 * A leading UTF-8 BOM is removed. Blank lines are skipped, while quoted empty
 * fields are preserved. Spaces are data and are never trimmed. A quote inside
 * an unquoted field is kept literally; a quote that closes a quoted field must
 * be followed by a delimiter, a record ending, or the end of input.
 */
export function parseCsv(input: string, delimiter: CsvDelimiter = ','): string[][] {
  const text = stripBom(input);
  if (text.length > CSV_MAX_CHARS) throw new CsvError('too-large');

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let fieldWasQuoted = false;
  let recordHasContent = false;
  let inQuotes = false;

  const finishRecord = (): void => {
    if (recordHasContent || field.length > 0 || row.length > 0 || fieldWasQuoted) {
      row.push(field);
      if (row.length > CSV_MAX_COLUMNS) throw new CsvError('columns');
      rows.push(row);
      if (rows.length > CSV_MAX_ROWS) throw new CsvError('rows');
    }
    row = [];
    field = '';
    fieldWasQuoted = false;
    recordHasContent = false;
  };

  for (let index = 0; index < text.length; index += 1) {
    const ch = text.charAt(index);

    if (inQuotes) {
      if (ch === '"') {
        if (text.charAt(index + 1) === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (fieldWasQuoted) {
      if (ch === delimiter) {
        row.push(field);
        field = '';
        fieldWasQuoted = false;
        recordHasContent = true;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text.charAt(index + 1) === '\n') index += 1;
        finishRecord();
        continue;
      }
      throw new CsvError('quote');
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
        fieldWasQuoted = true;
        recordHasContent = true;
      } else {
        field += ch;
        recordHasContent = true;
      }
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = '';
      recordHasContent = true;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text.charAt(index + 1) === '\n') index += 1;
      finishRecord();
      continue;
    }

    field += ch;
    recordHasContent = true;
  }

  if (inQuotes) throw new CsvError('quote');
  finishRecord();
  return rows;
}

function encodeField(field: string, delimiter: CsvDelimiter): string {
  const needsQuotes =
    field.includes(delimiter) ||
    field.includes('"') ||
    field.includes('\r') ||
    field.includes('\n');
  return needsQuotes ? `"${field.replace(/"/g, '""')}"` : field;
}

function joinCsv(records: readonly (readonly string[])[], delimiter: CsvDelimiter): string {
  if (records.length === 0) return '';
  const lines = records.map((record) => {
    // A lone empty field must be quoted so parseCsv does not treat the record as a blank line.
    if (record.length === 1 && record[0] === '') return '""';
    return record.map((field) => encodeField(field, delimiter)).join(delimiter);
  });
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Serialize rows as CSV with CRLF record endings and a trailing CRLF.
 *
 * Fields are quoted only when they contain the delimiter, a double quote, CR,
 * or LF; embedded double quotes are doubled.
 */
export function serializeCsv(
  rows: readonly (readonly string[])[],
  delimiter: CsvDelimiter = ',',
): string {
  if (rows.length > CSV_MAX_ROWS) throw new CsvError('rows');
  for (const row of rows) {
    if (row.length > CSV_MAX_COLUMNS) throw new CsvError('columns');
  }
  return joinCsv(rows, delimiter);
}

function buildHeaderKeys(rows: readonly (readonly string[])[], header: boolean): string[] {
  const columnCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (!header) {
    return Array.from({ length: columnCount }, (_, index) => `column${index + 1}`);
  }

  const headerRow = rows[0]!;
  const used = new Set<string>();
  const keys: string[] = [];
  for (let index = 0; index < columnCount; index += 1) {
    const cell = headerRow[index];
    const base = cell !== undefined && cell !== '' ? cell : `column${index + 1}`;
    let key = base;
    let suffix = 2;
    while (used.has(key)) {
      key = `${base}_${suffix}`;
      suffix += 1;
    }
    used.add(key);
    keys.push(key);
  }
  return keys;
}

/**
 * Convert CSV text to a pretty-printed JSON array of objects.
 *
 * With `header` enabled (the default), the first row provides keys. Empty or
 * missing header cells become `columnN`, duplicates gain `_2`, `_3`, ... until
 * unique, and extra data cells gain generated keys. Values always stay strings
 * and short rows are padded with empty strings.
 */
export function csvToJson(input: string, options?: CsvToJsonOptions): CsvToJsonResult {
  const delimiter = options?.delimiter ?? detectDelimiter(input);
  const rows = parseCsv(input, delimiter);
  if (rows.length === 0) throw new CsvError('empty');

  const header = options?.header ?? true;
  const keys = buildHeaderKeys(rows, header);
  const dataRows = header ? rows.slice(1) : rows;
  const data: Record<string, string>[] = dataRows.map((row) =>
    Object.fromEntries(keys.map((key, index): [string, string] => [key, row[index] ?? ''])),
  );

  return {
    json: JSON.stringify(data, null, 2) ?? '[]',
    rowCount: data.length,
    columnCount: keys.length,
  };
}

function formatJsonCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value) ?? '';
}

/**
 * Convert a JSON array of objects to CSV.
 *
 * Keys are unioned in first-seen order to build the header. Missing values and
 * null become empty cells, nested objects and arrays become compact JSON, and
 * every other value is written as text. Output uses CRLF endings and a trailing
 * CRLF. An array without any keys has no data to export.
 */
export function jsonToCsv(input: string, options?: JsonToCsvOptions): JsonToCsvResult {
  if (input.length > CSV_MAX_CHARS) throw new CsvError('too-large');

  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    throw new CsvError('json');
  }
  if (!Array.isArray(parsed)) throw new CsvError('json-shape');
  if (parsed.length === 0) throw new CsvError('no-data');

  const rows: Record<string, unknown>[] = [];
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new CsvError('json-shape');
    }
    const row = item as Record<string, unknown>;
    rows.push(row);
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key);
        keys.push(key);
      }
    }
  }

  if (rows.length > CSV_MAX_ROWS) throw new CsvError('rows');
  if (keys.length === 0) throw new CsvError('no-data');
  if (keys.length > CSV_MAX_COLUMNS) throw new CsvError('columns');

  const records: string[][] = [
    keys,
    ...rows.map((row) =>
      keys.map((key) => formatJsonCell(Object.hasOwn(row, key) ? row[key] : undefined)),
    ),
  ];

  return {
    csv: joinCsv(records, options?.delimiter ?? ','),
    rowCount: rows.length,
    columnCount: keys.length,
  };
}
