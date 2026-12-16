// The deployable static site (scripts/build-site.mjs). Proves every page is
// built, that pages are enclosed (no external scripts, styles, images or
// fonts), that links stay relative so the site works under any sub-path
// (GitHub Pages serves it under /<repo>/), and that a failed system run
// blocks the build instead of publishing.
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite } from '../scripts/build-site.mjs';

const BOARD = [
  '| Check | Result | Time | Detail |',
  '| --- | --- | --- | --- |',
  '| Layer boundaries | PASS | 0.1s | boundary check: OK |',
  '| Taxi simulation (BWP) | PASS | 0.0s | taxi verify: OK |',
].join('\n');

const RUN = {
  ok: true, node: 'v20.0.0', ranAt: '2027-01-01T00:00:00.000Z', commit: 'abc123',
  steps: [{ name: 'Production server starts', ok: true, ms: 10, detail: 'health <ok>' }],
  taxiLog: 'week to 2027-01-10: cards all checks pass',
};

function withSite(opts, fn) {
  const out = mkdtempSync(join(tmpdir(), 'meaat-site-'));
  try {
    return fn(out, buildSite({ out, weeks: 3, ...opts }));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

test('site: builds every page and copies the taxi week-1 files', () => {
  withSite({ board: BOARD, run: RUN }, (out, pages) => {
    assert.deepEqual(pages, ['index.html', 'report.html', 'taxi/index.html', 'taxi/weeks.html', 'run.html', 'sourcing.html']);
    for (const p of pages) assert.ok(existsSync(join(out, p)), p);
    assert.ok(existsSync(join(out, '.nojekyll')));
    assert.ok(existsSync(join(out, 'taxi', 'week-1', 'journal.jsonl')));
    const taxi = readFileSync(join(out, 'taxi', 'index.html'), 'utf8');
    assert.match(taxi, /P15,020\.00/, 'week-1 shared fares');
    assert.match(taxi, /Gaborone Bus Rank/);
    assert.doesNotMatch(taxi, /class="fail"/);
  });
});

test('site: the Sourcing page shows slot subtotals, Unplaced and is in the nav', () => {
  withSite({ board: BOARD, run: RUN }, (out) => {
    const src = readFileSync(join(out, 'sourcing.html'), 'utf8');
    assert.match(src, /Subtotal 2026-01<\/b>/);
    assert.match(src, /BWP 2214\.50/);
    assert.match(src, /Unplaced \(3\)/);
    assert.match(src, /bank-statement\.csv:7#3/);
    assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /href="sourcing\.html">Sourcing</);
  });
});

test('site: pages are enclosed and use relative links only', () => {
  withSite({ board: BOARD, run: RUN }, (out, pages) => {
    for (const p of pages) {
      const html = readFileSync(join(out, p), 'utf8');
      assert.doesNotMatch(html, /<(script|link|img|iframe)[^>]+(src|href)="(https?:)?\/\//i, `${p}: external resource`);
      assert.doesNotMatch(html, /href="\/(?!\/)/, `${p}: root-absolute link breaks under a sub-path`);
      assert.doesNotMatch(html, /@import|url\(\s*["']?https?:/i, `${p}: external CSS`);
    }
  });
});

test('site: board and run transcript are shown, and escaped', () => {
  withSite({ board: BOARD, run: RUN }, (out) => {
    const index = readFileSync(join(out, 'index.html'), 'utf8');
    assert.match(index, /2\/2 pass/);
    const run = readFileSync(join(out, 'run.html'), 'utf8');
    assert.match(run, /health &lt;ok&gt;/);
    assert.match(run, /abc123/);
  });
});

test('site: taxi pages are byte-stable across builds', () => {
  const a = withSite({ board: BOARD, run: RUN }, (out) => readFileSync(join(out, 'taxi', 'weeks.html'), 'utf8'));
  const b = withSite({ board: BOARD, run: RUN }, (out) => readFileSync(join(out, 'taxi', 'weeks.html'), 'utf8'));
  assert.equal(a, b);
});

test('site: refuses to build after a failed system run', () => {
  const out = mkdtempSync(join(tmpdir(), 'meaat-site-'));
  try {
    assert.throws(() => buildSite({ out, weeks: 1, run: { ...RUN, ok: false } }), /system run failed/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
