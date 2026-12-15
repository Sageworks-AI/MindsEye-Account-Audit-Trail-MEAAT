// Static checks for the Windows desktop shell (desktop/). No Electron is
// needed: these read the sources and the build config.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkOffline, scanText } from '../desktop/scripts/check-offline.mjs';
import { decodePng, encodePng, makeIcon, SIZES } from '../desktop/scripts/make-icon.mjs';
import { DEMO_ENTRIES } from '../desktop/seed.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const D = (...p) => join(ROOT, 'desktop', ...p);
const read = (p) => readFileSync(p, 'utf8');
const pkg = JSON.parse(read(D('package.json')));

test('desktop: package.json pins electron and electron-builder exactly, no runtime deps', () => {
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), ['electron', 'electron-builder']);
  for (const v of Object.values(pkg.devDependencies)) assert.match(v, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.main, 'main.mjs');
  assert.equal(pkg.build.appId, 'ai.sageworks.meaat');
  assert.equal(pkg.build.productName, 'MEAAT');
  assert.equal(pkg.build.nsis.oneClick, false);
  assert.equal(pkg.build.nsis.perMachine, false);
  assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, true);
  assert.deepEqual(pkg.build.win.target.map((t) => t.target).sort(), ['nsis', 'portable']);
  assert.ok(existsSync(D('package-lock.json')), 'desktop/package-lock.json for npm ci');
});

test('desktop: extraResources ships every engine folder the server imports', () => {
  const froms = pkg.build.extraResources.map((r) => r.from);
  for (const dir of ['server', 'core', 'space', 'attention', 'bridge', 'resolve', 'store', 'sequencer', 'view', 'demo']) {
    assert.ok(froms.includes(`../${dir}`), dir);
    assert.ok(existsSync(join(ROOT, dir)), `${dir} exists`);
  }
  assert.ok(froms.includes('../app/dist'), 'built client');
  assert.ok(froms.includes('build/cpp-report.json'), 'C++ report');
  for (const r of pkg.build.extraResources) if (r.from.startsWith('../') && r.from !== '../app/dist') assert.ok(existsSync(join(ROOT, r.from.slice(3))), r.from);
});

test('desktop: the boot sequence order, timings and texts match the spec', () => {
  const js = read(D('splash', 'splash.js'));
  const html = read(D('splash', 'splash.html'));
  assert.match(js, /\{ card: 'black', hold: 400 \}/);
  assert.match(js, /\{ card: 'sageworks', fadeIn: 600, hold: 1800, fadeOut: 500 \}/);
  assert.match(js, /\{ card: 'credits', fadeIn: 600, hold: 2200, fadeOut: 500 \}/);
  assert.match(js, /\{ card: 'meaat', fadeIn: 600, hold: 2000, fadeOut: 0 \}/);
  assert.match(js, /REDUCED_HOLD = 1200/);
  assert.match(js, /prefers-reduced-motion: reduce/);
  const order = ['sageworks', 'credits', 'meaat'].map((c) => js.indexOf(`card: '${c}'`));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(html.includes('PEACE THABIWA AND GIFT THABIWA'));
  assert.ok(html.includes('SAGEWORKS AI MINDSEYE DIVISION PRESENTS'));
  assert.ok(html.indexOf('sageworks-ai.png') < html.indexOf('PEACE THABIWA') && html.indexOf('PEACE THABIWA') < html.indexOf('meaat.png'));
  assert.match(html, /data-fallback="sageworks-ai.png"/);
  assert.match(html, /data-fallback="meaat.png"/);
});

test('desktop: check-offline passes and catches a remote URL', () => {
  assert.deepEqual(checkOffline(), []);
  assert.equal(scanText('fetch("https://example.com/x")').length, 1);
  assert.equal(scanText('<script src="//cdn.example.com/a.js"></script>').length, 1);
  assert.equal(scanText('http://127.0.0.1:4000/ and http://localhost:4000/').length, 0);
});

test('desktop: main.mjs filters every request to the loopback embedded server', () => {
  const main = read(D('main.mjs'));
  assert.match(main, /webRequest\.onBeforeRequest\(/);
  assert.match(main, /callback\(\{ cancel: !ok \}\)/);
  assert.match(main, /u\.hostname !== '127\.0\.0\.1' && u\.hostname !== 'localhost'/);
  assert.match(main, /Number\(u\.port\) === Number\(port\)/);
  assert.match(main, /requestSingleInstanceLock\(\)/);
  assert.match(main, /minWidth: 1280, minHeight: 760/);
  assert.match(main, /join\(app\.getPath\('userData'\), 'data'\)/);
  assert.match(main, /server\.listen\(port, HOST\)/);
  assert.match(main, /const HOST = '127\.0\.0\.1'/);
  const pre = read(D('preload.cjs'));
  assert.match(pre, /exposeInMainWorld\('meaat'/);
  assert.deepEqual([...pre.matchAll(/^\s+(\w+): \(\)/gm)].map((m) => m[1]), ['skipSplash', 'getCppReport']);
  assert.match(main, /contextIsolation: true/);
  assert.match(main, /nodeIntegration: false/);
});

test('desktop: demo seed matches npm run engine:seed', () => {
  const src = read(join(ROOT, 'scripts', 'engine.mjs'));
  const m = /const DEMO_ENTRIES = (\[[\s\S]*?\n\]);/.exec(src);
  assert.ok(m, 'DEMO_ENTRIES in scripts/engine.mjs');
  // eslint-disable-next-line no-new-func
  const engineEntries = new Function(`return ${m[1]};`)();
  assert.deepEqual(DEMO_ENTRIES, engineEntries);
  assert.match(src, /reverse`, \{ date: '2026-03-21', memo: 'Loan drawn in error' \}/);
});

test('desktop: make-icon writes a valid multi-size ICO', () => {
  const img = { w: 3, h: 2, rgba: Buffer.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 9, 9, 9, 255, 8, 8, 8, 255, 7, 7, 7, 128]) };
  const back = decodePng(encodePng(img));
  assert.deepEqual(back, img);
  const ico = makeIcon(encodePng(img));
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), SIZES.length);
  assert.equal(ico[6], 0, '256 px is stored as 0');
  const firstOffset = ico.readUInt32LE(6 + 12);
  assert.equal(ico.subarray(firstOffset, firstOffset + 8).toString('hex'), '89504e470d0a1a0a');
});
