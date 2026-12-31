import { describe, expect, it } from 'vitest';
import {
  CSV_DELIMITERS,
  CSV_MAX_CHARS,
  CSV_MAX_COLUMNS,
  CSV_MAX_ROWS,
  CsvError,
  csvToJson,
  detectDelimiter,
  jsonToCsv,
  parseCsv,
  serializeCsv,
  type CsvDelimiter,
  type CsvErrorCode,
} from '@/lib/csv/csv';

function expectCsvError(run: () => unknown, code: CsvErrorCode): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CsvError);
  expect(caught).toBeInstanceOf(Error);
  const csvError = caught as CsvError;
  expect(csvError.code).toBe(code);
  expect(csvError.name).toBe('CsvError');
  expect(csvError.message.length).toBeGreaterThan(0);
}

const DELIMITERS: readonly CsvDelimiter[] = CSV_DELIMITERS;

describe('CSV constants and errors', () => {
  it('exposes the supported delimiters and bounds', () => {
    expect(CSV_DELIMITERS).toEqual([',', ';', '\t', '|']);
    expect(CSV_MAX_CHARS).toBe(1_000_000);
    expect(CSV_MAX_ROWS).toBe(50_000);
    expect(CSV_MAX_COLUMNS).toBe(200);
  });

  it('builds typed errors for every code with default and custom messages', () => {
    const codes: readonly CsvErrorCode[] = [
      'empty',
      'too-large',
      'quote',
      'rows',
      'columns',
      'json',
      'json-shape',
      'no-data',
    ];
    for (const code of codes) {
      const error = new CsvError(code);
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('CsvError');
      expect(error.code).toBe(code);
      expect(error.message.length).toBeGreaterThan(0);
    }
    expect(new CsvError('json', 'custom message').message).toBe('custom message');
  });
});

describe('detectDelimiter', () => {
  it('finds the most frequent delimiter on the first record', () => {
    expect(detectDelimiter('a,b,c')).toBe(',');
    expect(detectDelimiter('a;b;c')).toBe(';');
    expect(detectDelimiter('a\tb\tc')).toBe('\t');
    expect(detectDelimiter('a|b|c')).toBe('|');
    expect(detectDelimiter('\uFEFFa;b;c')).toBe(';');
    expect(detectDelimiter('a,b,c;d')).toBe(',');
    expect(detectDelimiter('a;b;c,d')).toBe(';');
    expect(detectDelimiter('a\tb\tc,d;e')).toBe('\t');
    expect(detectDelimiter('a|b|c;d,e\tf')).toBe('|');
  });

  it('breaks ties in comma, semicolon, tab, pipe order and defaults to comma', () => {
    expect(detectDelimiter('a,b;c')).toBe(',');
    expect(detectDelimiter('a;b|c')).toBe(';');
    expect(detectDelimiter('a\tb|c')).toBe('\t');
    expect(detectDelimiter('a,b;c|d\tf')).toBe(',');
    expect(detectDelimiter('abc')).toBe(',');
    expect(detectDelimiter('')).toBe(',');
    expect(detectDelimiter('   ')).toBe(',');
    expect(detectDelimiter('\n;|')).toBe(',');
  });

  it('ignores records after the first logical record', () => {
    expect(detectDelimiter('a,b\nc;d;e;f')).toBe(',');
    expect(detectDelimiter('a\r\nb;c;d;e')).toBe(',');
    expect(detectDelimiter('a\rb;c;d;e')).toBe(',');
  });

  it('ignores delimiters inside quoted fields, including escaped quotes and embedded newlines', () => {
    expect(detectDelimiter('"a,b";c;d')).toBe(';');
    expect(detectDelimiter('"a;b;c",d')).toBe(',');
    expect(detectDelimiter('"a""b,c";d')).toBe(';');
    expect(detectDelimiter('"a,b\nc,d";e')).toBe(';');
    expect(detectDelimiter('"a,b"')).toBe(',');
    expect(detectDelimiter('a,"b,c";d;e')).toBe(';');
    expect(detectDelimiter('"unterminated,b;c')).toBe(',');
  });

  it('treats quotes inside unquoted fields as literal characters', () => {
    expect(detectDelimiter('a"b,c,d;e')).toBe(',');
    expect(detectDelimiter('a"b;c;d,e')).toBe(';');
  });
});

describe('parseCsv', () => {
  it('parses simple rows with LF, CRLF, and CR line endings', () => {
    expect(parseCsv('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a,b\r1,2\r')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a,b\r\nc,d\ne,f\rg,h')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
      ['g', 'h'],
    ]);
  });

  it('returns no rows for empty input and skips blank lines', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\uFEFF')).toEqual([]);
    expect(parseCsv('\n\r\n\r')).toEqual([]);
    expect(parseCsv('\n\na,b\n\n1,2\n\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('a,b\n\n\n1,2\r\n\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('strips a leading UTF-8 BOM', () => {
    expect(parseCsv('\uFEFFa,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('\uFEFF"a",b')).toEqual([['a', 'b']]);
  });

  it('parses quoted fields, escaped quotes, and embedded delimiters', () => {
    expect(parseCsv('a,"b,c","say ""hi"""\n1,"2",3')).toEqual([
      ['a', 'b,c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
    expect(parseCsv('"a,b","c""d",e')).toEqual([['a,b', 'c"d', 'e']]);
    expect(parseCsv('a,"",b')).toEqual([['a', '', 'b']]);
    expect(parseCsv('"a""b",c')).toEqual([['a"b', 'c']]);
  });

  it('preserves embedded CRLF, LF, and CR newlines inside quoted fields', () => {
    expect(parseCsv('a,"line1\r\nline2"\r\nb,"line3\nline4"\rc,"line5\rline6"')).toEqual([
      ['a', 'line1\r\nline2'],
      ['b', 'line3\nline4'],
      ['c', 'line5\rline6'],
    ]);
  });

  it('keeps quoted empty fields while skipping blank lines', () => {
    expect(parseCsv('a,b\n""\n,\n""""\n')).toEqual([['a', 'b'], [''], ['', ''], ['"']]);
  });

  it('preserves whitespace and treats quotes inside unquoted fields literally', () => {
    expect(parseCsv(' a , b \n  c  ," d "')).toEqual([
      [' a ', ' b '],
      ['  c  ', ' d '],
    ]);
    expect(parseCsv('a"b,c"d')).toEqual([['a"b', 'c"d']]);
    expect(parseCsv('ab"cd,e"f,g')).toEqual([['ab"cd', 'e"f', 'g']]);
    expect(parseCsv('   ')).toEqual([['   ']]);
  });

  it('keeps empty fields at the edges and between delimiters', () => {
    expect(parseCsv('a,b,')).toEqual([['a', 'b', '']]);
    expect(parseCsv(',')).toEqual([['', '']]);
    expect(parseCsv('a,,b')).toEqual([['a', '', 'b']]);
    expect(parseCsv('a,\n,')).toEqual([
      ['a', ''],
      ['', ''],
    ]);
    expect(parseCsv('a,b\n,')).toEqual([
      ['a', 'b'],
      ['', ''],
    ]);
    expect(parseCsv('"a",\n')).toEqual([['a', '']]);
  });

  it('supports every delimiter without treating other punctuation as separators', () => {
    expect(parseCsv('a;"b;c";d', ';')).toEqual([['a', 'b;c', 'd']]);
    expect(parseCsv('a,b;c', ';')).toEqual([['a,b', 'c']]);
    expect(parseCsv('a\t"b\tc"\td', '\t')).toEqual([['a', 'b\tc', 'd']]);
    expect(parseCsv('a|"b|c"|d', '|')).toEqual([['a', 'b|c', 'd']]);
    for (const delimiter of DELIMITERS) {
      expect(parseCsv(`a${delimiter}"b${delimiter}c"${delimiter}d`, delimiter)).toEqual([
        ['a', `b${delimiter}c`, 'd'],
      ]);
    }
  });

  it('rejects unterminated quoted fields', () => {
    for (const raw of ['a,"b', '"abc', '"a""', '"a,b\nc,d', '"a\n', '"']) {
      expectCsvError(() => parseCsv(raw), 'quote');
    }
  });

  it('rejects characters after a closing quote', () => {
    for (const raw of ['"a"b,c', '"a" ,b', '"a""b"c', '"a" "b"', '"a"\tx', '"a"x']) {
      expectCsvError(() => parseCsv(raw), 'quote');
    }
  });

  it('allows 200 columns and rejects 201', () => {
    const atLimit = Array.from({ length: CSV_MAX_COLUMNS }, (_, index) => `v${index}`);
    expect(parseCsv(atLimit.join(','))).toEqual([atLimit]);
    expectCsvError(() => parseCsv([...atLimit, 'extra'].join(',')), 'columns');
    expectCsvError(() => parseCsv(`a,b\n${[...atLimit, 'extra'].join(',')}`), 'columns');
  });

  it('allows 50,000 rows and rejects 50,001', () => {
    const rows = Array.from({ length: CSV_MAX_ROWS }, (_, index) => String(index % 10));
    const parsed = parseCsv(rows.join('\n'));
    expect(parsed).toHaveLength(CSV_MAX_ROWS);
    expect(parsed[0]).toEqual(['0']);
    expect(parsed[CSV_MAX_ROWS - 1]).toEqual(['9']);
    expectCsvError(() => parseCsv([...rows, '0'].join('\n')), 'rows');
  });

  it('rejects input beyond the character bound after BOM removal', () => {
    const atLimit = 'a'.repeat(CSV_MAX_CHARS);
    const parsed = parseCsv(atLimit);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.[0]).toHaveLength(CSV_MAX_CHARS);
    expect(parseCsv(`\uFEFF${atLimit}`)).toHaveLength(1);
    expectCsvError(() => parseCsv(`${atLimit}a`), 'too-large');
    expectCsvError(() => parseCsv(`\uFEFF${atLimit}a`), 'too-large');
    expectCsvError(() => parseCsv(`"${atLimit}`), 'too-large');
  });
});

describe('serializeCsv', () => {
  it('joins records with CRLF and ends with a trailing CRLF', () => {
    expect(serializeCsv([['a', 'b'], ['1', '2']])).toBe('a,b\r\n1,2\r\n');
    expect(serializeCsv([])).toBe('');
    expect(serializeCsv([['only']])).toBe('only\r\n');
  });

  it('quotes a single empty field so it round-trips as a record', () => {
    expect(serializeCsv([['']])).toBe('""\r\n');
    expect(parseCsv('""\r\n')).toEqual([['']]);
    expect(parseCsv(serializeCsv([[''], ['x']]))).toEqual([[''], ['x']]);
  });

  it('quotes only fields containing the delimiter, quotes, CR, or LF', () => {
    const csv = serializeCsv([
      ['a,b', 'say "hi"', 'line1\nline2', 'cr\rhere', 'plain', ' spaced ', 'semi;colon', 'pipe|here'],
    ]);
    expect(csv).toBe(
      '"a,b","say ""hi""","line1\nline2","cr\rhere",plain, spaced ,semi;colon,pipe|here\r\n',
    );
  });

  it('uses the selected delimiter for separation and quoting', () => {
    const fields = ['plain', 'has,comma', 'has;semi', 'has\ttab', 'has|pipe', 'has "quote"', 'has\nline'];
    expect(serializeCsv([fields], ';')).toBe(
      'plain;has,comma;"has;semi";has\ttab;has|pipe;"has ""quote""";"has\nline"\r\n',
    );
    expect(serializeCsv([fields], '\t')).toBe(
      'plain\thas,comma\thas;semi\t"has\ttab"\thas|pipe\t"has ""quote"""\t"has\nline"\r\n',
    );
    expect(serializeCsv([fields], '|')).toBe(
      'plain|has,comma|has;semi|has\ttab|"has|pipe"|"has ""quote"""|"has\nline"\r\n',
    );
    expect(serializeCsv([fields], ',')).toBe(
      'plain,"has,comma",has;semi,has\ttab,has|pipe,"has ""quote""","has\nline"\r\n',
    );
  });

  it('round-trips tricky fields through parseCsv for every delimiter', () => {
    const rows = [
      [
        'plain',
        'with,comma',
        'with "quotes"',
        'line\nbreak',
        'cr\rhere',
        'crlf\r\nhere',
        ' leading',
        'trailing ',
        '',
        'semi;colon',
        'tab\there',
        'pipe|here',
        'tiếng Việt',
      ],
      ['', 'second', '"start', 'end"', ',,,', '""', 'a;b|c\td', 'done', '', '', '', '', ''],
    ];
    for (const delimiter of DELIMITERS) {
      const csv = serializeCsv(rows, delimiter);
      expect(parseCsv(csv, delimiter)).toEqual(rows);
    }
  });

  it('validates row and column counts', () => {
    expect(serializeCsv(Array.from({ length: CSV_MAX_ROWS }, () => ['x']))).toBe(
      'x\r\n'.repeat(CSV_MAX_ROWS),
    );
    expectCsvError(
      () => serializeCsv(Array.from({ length: CSV_MAX_ROWS + 1 }, () => ['x'])),
      'rows',
    );
    const atLimit = Array.from({ length: CSV_MAX_COLUMNS }, () => 'x');
    expect(serializeCsv([atLimit])).toBe(`${atLimit.join(',')}\r\n`);
    expectCsvError(() => serializeCsv([[...atLimit, 'x']]), 'columns');
  });
});

describe('csvToJson', () => {
  it('maps rows to objects using the first row as header', () => {
    const result = csvToJson('name,age,city\r\nAn,30,Hanoi\r\nBình,25,Hue\r\n');
    const expected = [
      { name: 'An', age: '30', city: 'Hanoi' },
      { name: 'Bình', age: '25', city: 'Hue' },
    ];
    expect(result).toEqual({
      json: JSON.stringify(expected, null, 2),
      rowCount: 2,
      columnCount: 3,
    });
    const parsed: unknown = JSON.parse(result.json);
    expect(parsed).toEqual(expected);
  });

  it('keeps every value as a string', () => {
    const result = csvToJson('id,active,score\n1,true,3.50');
    const parsed: unknown = JSON.parse(result.json);
    expect(parsed).toEqual([{ id: '1', active: 'true', score: '3.50' }]);
  });

  it('uses columnN keys when there is no header row', () => {
    const result = csvToJson('a,b\n1,2\n3\n', { header: false });
    expect(result.rowCount).toBe(3);
    expect(result.columnCount).toBe(2);
    expect(result.json).toBe(
      JSON.stringify(
        [
          { column1: 'a', column2: 'b' },
          { column1: '1', column2: '2' },
          { column1: '3', column2: '' },
        ],
        null,
        2,
      ),
    );
  });

  it('makes empty and duplicate header cells safe and unique', () => {
    const result = csvToJson(',name,,name,name_2,name\n1,An,3,4,5,6');
    const expected = [
      {
        column1: '1',
        name: 'An',
        column3: '3',
        name_2: '4',
        name_2_2: '5',
        name_3: '6',
      },
    ];
    expect(result.json).toBe(JSON.stringify(expected, null, 2));
    expect(result.rowCount).toBe(1);
    expect(result.columnCount).toBe(6);
  });

  it('adds generated keys for cells beyond the header, avoiding collisions', () => {
    const result = csvToJson('a,column3\n1,2,3,4');
    expect(result.rowCount).toBe(1);
    expect(result.columnCount).toBe(4);
    expect(result.json).toBe(
      JSON.stringify([{ a: '1', column3: '2', column3_2: '3', column4: '4' }], null, 2),
    );
  });

  it('pads short rows and preserves quoted values and unicode', () => {
    const result = csvToJson(
      'name,note,extra\r\n"Nguyễn, Văn","line1\nline2",ok\r\n"Trần ""B""",only\r\n',
    );
    const expected = [
      { name: 'Nguyễn, Văn', note: 'line1\nline2', extra: 'ok' },
      { name: 'Trần "B"', note: 'only', extra: '' },
    ];
    expect(result.json).toBe(JSON.stringify(expected, null, 2));
    expect(result.rowCount).toBe(2);
    expect(result.columnCount).toBe(3);
  });

  it('auto-detects semicolon, tab, and pipe delimiters', () => {
    for (const delimiter of [';', '\t', '|'] as const) {
      const input = `name${delimiter}score\r\nAn${delimiter}10\r\nBình${delimiter}9\r\n`;
      const result = csvToJson(input);
      const parsed: unknown = JSON.parse(result.json);
      expect(parsed).toEqual([
        { name: 'An', score: '10' },
        { name: 'Bình', score: '9' },
      ]);
      expect(result.rowCount).toBe(2);
      expect(result.columnCount).toBe(2);
    }
  });

  it('honours an explicit delimiter over auto-detection', () => {
    const result = csvToJson('a;b,c\n1;2,3', { delimiter: ';' });
    expect(result.json).toBe(JSON.stringify([{ a: '1', 'b,c': '2,3' }], null, 2));
  });

  it('returns an empty array when only the header row is present', () => {
    expect(csvToJson('a,b\r\n')).toEqual({ json: '[]', rowCount: 0, columnCount: 2 });
  });

  it('ignores blank lines around data rows', () => {
    const result = csvToJson('\nname,score\n\nAn,10\n\nBình,9\n\n');
    const parsed: unknown = JSON.parse(result.json);
    expect(parsed).toEqual([
      { name: 'An', score: '10' },
      { name: 'Bình', score: '9' },
    ]);
    expect(result.rowCount).toBe(2);
    expect(result.columnCount).toBe(2);
  });

  it('handles a single column with no delimiter', () => {
    const result = csvToJson('name\nAn\nBình');
    expect(result.json).toBe(JSON.stringify([{ name: 'An' }, { name: 'Bình' }], null, 2));
    expect(result.rowCount).toBe(2);
    expect(result.columnCount).toBe(1);
  });

  it('throws empty for empty or blank input', () => {
    for (const raw of ['', '\n', '\r\n\r\n', '\uFEFF']) {
      expectCsvError(() => csvToJson(raw), 'empty');
      expectCsvError(() => csvToJson(raw, { header: false }), 'empty');
    }
  });

  it('propagates parse failures and bounds', () => {
    expectCsvError(() => csvToJson('a,b\n"unterminated'), 'quote');
    const tooManyColumns = Array.from(
      { length: CSV_MAX_COLUMNS + 1 },
      (_, index) => `h${index}`,
    ).join(',');
    expectCsvError(() => csvToJson(`${tooManyColumns}\n1`), 'columns');
    expectCsvError(() => csvToJson('a'.repeat(CSV_MAX_CHARS + 1)), 'too-large');
  });

  it('preserves special property names as own keys', () => {
    const result = csvToJson('__proto__,constructor\nx,y');
    const expected = [Object.fromEntries([['__proto__', 'x'], ['constructor', 'y']])];
    expect(result.json).toBe(JSON.stringify(expected, null, 2));
    const parsed: unknown = JSON.parse(result.json);
    expect(parsed).toEqual(expected);
  });
});

describe('jsonToCsv', () => {
  it('round-trips single-column rows with an empty string through csvToJson', () => {
    const result = jsonToCsv('[{"a":""},{"a":"x"}]');
    expect(result.csv).toBe('a\r\n""\r\nx\r\n');
    expect(result.rowCount).toBe(2);
    const parsed = csvToJson(result.csv);
    expect(JSON.parse(parsed.json)).toEqual([{ a: '' }, { a: 'x' }]);
  });

  it('serializes an array of objects with a header row and CRLF endings', () => {
    const result = jsonToCsv(
      JSON.stringify([
        { name: 'An', age: 30, active: true },
        { name: 'Bình', age: 25, active: false },
      ]),
    );
    expect(result.csv).toBe('name,age,active\r\nAn,30,true\r\nBình,25,false\r\n');
    expect(result.rowCount).toBe(2);
    expect(result.columnCount).toBe(3);
  });

  it('unions keys in first-seen order and fills missing values with empty strings', () => {
    const result = jsonToCsv('[{"b":2,"a":1},{"c":3,"a":4}]');
    expect(result.csv).toBe('b,a,c\r\n2,1,\r\n,4,3\r\n');
    expect(result.rowCount).toBe(2);
    expect(result.columnCount).toBe(3);
  });

  it('writes empty cells for rows missing a __proto__ key', () => {
    const parsed: unknown = JSON.parse('[{"__proto__":"x","a":"1"},{"a":"2"}]');
    const result = jsonToCsv(JSON.stringify(parsed));
    expect(result.csv).toBe('__proto__,a\r\nx,1\r\n,2\r\n');
    expect(result.rowCount).toBe(2);
    expect(result.columnCount).toBe(2);
  });

  it('converts null, booleans, numbers, and strings', () => {
    const result = jsonToCsv(
      JSON.stringify([
        { s: 'text', n: 0, neg: -1.5, b: false, nil: null, empty: '', padded: ' x ' },
      ]),
    );
    expect(result.csv).toBe('s,n,neg,b,nil,empty,padded\r\ntext,0,-1.5,false,,, x \r\n');
  });

  it('serializes nested objects and arrays as compact JSON', () => {
    const result = jsonToCsv(
      JSON.stringify([{ id: 1, meta: { a: 1, b: ['x', 'y'] }, tags: ['a', 'b'] }]),
    );
    expect(result.csv).toBe(
      'id,meta,tags\r\n1,"{""a"":1,""b"":[""x"",""y""]}","[""a"",""b""]"\r\n',
    );
  });

  it('escapes nested JSON strings through CSV quoting', () => {
    const result = jsonToCsv(JSON.stringify([{ meta: { note: 'x,y "q"\nnext' } }]));
    const cell = JSON.stringify({ note: 'x,y "q"\nnext' });
    const expectedCell = `"${cell.replace(/"/g, '""')}"`;
    expect(result.csv).toBe(`meta\r\n${expectedCell}\r\n`);
  });

  it('quotes values containing delimiters, quotes, and newlines', () => {
    const result = jsonToCsv(
      JSON.stringify([{ text: 'a,b', quote: 'say "hi"', line: 'x\ny' }]),
    );
    expect(result.csv).toBe('text,quote,line\r\n"a,b","say ""hi""","x\ny"\r\n');
  });

  it('uses the selected delimiter', () => {
    expect(jsonToCsv(JSON.stringify([{ a: 'x;y', b: 'p,q' }]), { delimiter: ';' }).csv).toBe(
      'a;b\r\n"x;y";p,q\r\n',
    );
    expect(jsonToCsv(JSON.stringify([{ a: 'x\ty', b: 'p,q' }]), { delimiter: '\t' }).csv).toBe(
      'a\tb\r\n"x\ty"\tp,q\r\n',
    );
    expect(jsonToCsv(JSON.stringify([{ a: 'x|y', b: 'p,q' }]), { delimiter: '|' }).csv).toBe(
      'a|b\r\n"x|y"|p,q\r\n',
    );
  });

  it('matches serializeCsv for a regular table', () => {
    const result = jsonToCsv(
      JSON.stringify([
        { name: 'An', note: 'a,b' },
        { name: 'Bình', note: 'say "hi"' },
      ]),
    );
    expect(result.csv).toBe(
      serializeCsv([
        ['name', 'note'],
        ['An', 'a,b'],
        ['Bình', 'say "hi"'],
      ]),
    );
  });

  it('round-trips through parseCsv for every delimiter', () => {
    const input = JSON.stringify([
      { name: 'An', note: 'x,y;z"q|w\tt' },
      { name: 'Bình', note: 'line1\nline2' },
    ]);
    for (const delimiter of DELIMITERS) {
      const result = jsonToCsv(input, { delimiter });
      expect(parseCsv(result.csv, delimiter)).toEqual([
        ['name', 'note'],
        ['An', 'x,y;z"q|w\tt'],
        ['Bình', 'line1\nline2'],
      ]);
      expect(result.rowCount).toBe(2);
      expect(result.columnCount).toBe(2);
    }
  });

  it('rejects input beyond the character bound before parsing JSON', () => {
    expectCsvError(() => jsonToCsv(' '.repeat(CSV_MAX_CHARS + 1)), 'too-large');
    expectCsvError(() => jsonToCsv(`[${' '.repeat(CSV_MAX_CHARS)}]`), 'too-large');
    const value = 'x'.repeat(CSV_MAX_CHARS - 10);
    const atLimit = `[{"a":"${value}"}]`;
    expect(atLimit).toHaveLength(CSV_MAX_CHARS);
    const result = jsonToCsv(atLimit);
    expect(result.csv).toBe(`a\r\n${value}\r\n`);
    expect(result.rowCount).toBe(1);
    expect(result.columnCount).toBe(1);
  });

  it('reports malformed JSON', () => {
    for (const raw of ['', 'not json', '{bad', '[{"a":1},]', '{"a":1']) {
      expectCsvError(() => jsonToCsv(raw), 'json');
    }
  });

  it('requires a top-level array of objects', () => {
    for (const raw of ['{}', '"text"', '1', 'null', 'true']) {
      expectCsvError(() => jsonToCsv(raw), 'json-shape');
    }
    for (const raw of [
      '[1]',
      '[null]',
      '[[]]',
      '["a"]',
      '[{"a":1},null]',
      '[{"a":1},[2]]',
      '[{"a":1},"x"]',
    ]) {
      expectCsvError(() => jsonToCsv(raw), 'json-shape');
    }
  });

  it('reports empty arrays and objects with no keys as no data', () => {
    expectCsvError(() => jsonToCsv('[]'), 'no-data');
    expectCsvError(() => jsonToCsv('[{},{}]'), 'no-data');
  });

  it('allows 50,000 data rows and rejects 50,001', () => {
    const make = (count: number): string =>
      `[${Array.from({ length: count }, (_, index) => `{"a":${index % 10}}`).join(',')}]`;
    const atLimit = make(CSV_MAX_ROWS);
    expect(atLimit.length).toBeLessThanOrEqual(CSV_MAX_CHARS);
    const result = jsonToCsv(atLimit);
    expect(result.rowCount).toBe(CSV_MAX_ROWS);
    expect(result.columnCount).toBe(1);
    expect(result.csv.startsWith('a\r\n0\r\n1\r\n')).toBe(true);
    expect(result.csv.endsWith('\r\n')).toBe(true);
    expect(result.csv.split('\r\n')).toHaveLength(CSV_MAX_ROWS + 2);
    expectCsvError(() => jsonToCsv(make(CSV_MAX_ROWS + 1)), 'rows');
  });

  it('allows 200 columns and rejects 201 across the union of keys', () => {
    const keys = Array.from({ length: CSV_MAX_COLUMNS }, (_, index) => `k${index}`);
    const row = Object.fromEntries(keys.map((key, index) => [key, index]));
    const result = jsonToCsv(JSON.stringify([row]));
    expect(result.rowCount).toBe(1);
    expect(result.columnCount).toBe(CSV_MAX_COLUMNS);
    expect(result.csv.split('\r\n')[0]).toBe(keys.join(','));

    const tooMany = Object.fromEntries([...keys, 'extra'].map((key, index) => [key, index]));
    expectCsvError(() => jsonToCsv(JSON.stringify([tooMany])), 'columns');

    const spread = [
      Object.fromEntries(keys.slice(0, 100).map((key) => [key, 1])),
      Object.fromEntries([...keys.slice(100), 'extra'].map((key) => [key, 2])),
    ];
    expectCsvError(() => jsonToCsv(JSON.stringify(spread)), 'columns');
  });
});
