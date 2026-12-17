import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount } from '../../sourcing/parse.mjs';

test('money: the three accepted shapes become integer minor units', () => {
  assert.equal(parseAmount('1,234.50'), 123450);
  assert.equal(parseAmount('-80.00'), -8000);
  assert.equal(parseAmount('(80.00)'), -8000);
  assert.equal(parseAmount('12'), 1200);
  assert.equal(parseAmount('0.5'), 50);
});

test('money: anything else is unknown (null), never guessed', () => {
  for (const s of ['', ' ', 'P80.00', '80.00-', '1,23.00', '1.234', '80.001', '--80', '(-80)', '1 000.00', 'abc', '80,00', '1e3', '+80'])
    assert.equal(parseAmount(s), null, JSON.stringify(s));
});

test('money: results are always safe integers', () => {
  const v = parseAmount('98,765,432.10');
  assert.ok(Number.isSafeInteger(v));
  assert.equal(v, 9876543210);
  assert.equal(parseAmount('99999999999999999999.00'), null);
});
