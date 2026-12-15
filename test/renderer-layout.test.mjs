// Layout guarantees for the card and strip SVGs: amounts are right-aligned
// by the renderer (text-anchor end) rather than by a width estimate, the
// header leaves room for its caption lines, and a frame too short for its
// sections makes the drawing taller (to be scaled down) instead of drawing
// the checks footer over the rows.
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { buildCard } from '../core/cards/index.mjs';
import { renderCard } from '../view/svg/slip.mjs';
import { getTheme } from '../view/svg/theme.mjs';
import { buildDemoLedger, DEMO_PERIOD } from './fixtures/ledger.mjs';

const THEME = getTheme('light');
const cashFlow = () => buildCard('cash_flow', buildDemoLedger().view(), DEMO_PERIOD);

function heightPt(svg) {
  return Number(/<svg[^>]* height="([\d.]+)pt"/.exec(svg)[1]);
}

test('layout: money cells are anchored at the column end', () => {
  const svg = renderCard(cashFlow(), { x: 0n, y: 0n, w: 60000n, h: 60000n }, 'full', THEME);
  const money = [...svg.matchAll(/<text[^>]*>(-?\d+\.\d\d)<\/text>/g)];
  assert.ok(money.length > 0);
  for (const m of money) assert.match(m[0], /text-anchor="end"/, m[0]);
});

test('layout: first section heading sits below both header caption lines', () => {
  const svg = renderCard(cashFlow(), { x: 0n, y: 0n, w: 60000n, h: 60000n }, 'full', THEME);
  const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => Number(m[1]));
  const [title, period, head, firstHeading] = ys;
  assert.ok(title < period && period < head && head < firstHeading, ys.slice(0, 4).join(','));
  assert.ok(firstHeading - head >= 13, `heading ${firstHeading} too close to header ${head}`);
});

test('layout: a short frame grows the drawing instead of overlapping', () => {
  const tall = renderCard(cashFlow(), { x: 0n, y: 0n, w: 60000n, h: 60000n }, 'full', THEME);
  const short = renderCard(cashFlow(), { x: 0n, y: 0n, w: 60000n, h: 15000n }, 'full', THEME);
  assert.equal(heightPt(tall), 600);
  assert.ok(heightPt(short) > 150, `short frame drawn at ${heightPt(short)}pt`);
});
