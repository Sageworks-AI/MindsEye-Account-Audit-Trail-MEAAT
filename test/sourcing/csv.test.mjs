import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecords, read } from '../../sourcing/readers/csv.mjs';
import { readerFor } from '../../sourcing/readers/index.mjs';
import { fixture } from './helpers.mjs';

test('csv: quoted field keeps its comma and doubled quotes', () => {
  assert.deepEqual(parseRecords('a,b\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
});

test('csv: CRLF, newline inside quotes, BOM', () => {
  assert.deepEqual(parseRecords('﻿a,b\r\n"1\n2",3\r\n'), [['a', 'b'], ['1\n2', '3']]);
});

test('csv: unterminated or stray quote throws', () => {
  assert.throws(() => parseRecords('a\n"open\n'), /quote/);
  assert.throws(() => parseRecords('a\nx"y\n'), /quote/);
});

test('csv: rows are 1-based with the header as row 1; blank lines keep numbering', () => {
  const r = read('h1,h2\n1,2\n\n3,4\n');
  assert.deepEqual(r.header, ['h1', 'h2']);
  assert.deepEqual(r.rows.map((x) => x.row), [2, 4]);
  assert.equal(r.rows[1].fields.h2, '4');
});

test('csv: more fields than header throws', () => {
  assert.throws(() => read('a\n1,2\n'));
});

test('csv: fixture reads 20 rows and the quoted description survives', () => {
  const r = readerFor('bank-statement.csv').read(fixture('bank-statement.csv').toString('utf8'), {});
  assert.equal(r.rows.length, 20);
  assert.ok(r.rows.some((x) => x.fields.Description === 'Loan drawdown, First National Bank'));
  assert.throws(() => readerFor('statement.pdf'), /no reader/);
});
