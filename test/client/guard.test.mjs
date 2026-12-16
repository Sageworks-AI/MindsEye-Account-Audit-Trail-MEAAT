import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, checkPackageJson } from '../../scripts/client/guard.mjs';
import { checkClientFile } from '../../scripts/client/check-client-boundaries.mjs';

test('guard: a diff touching core/ fails', () => {
  const r = evaluate([{ status: 'M', path: 'core/ledger.mjs' }, { status: 'A', path: 'client/x.mjs' }]);
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /core\/ledger\.mjs: protected/);
});

test('guard: a diff touching only client/ passes', () => {
  const r = evaluate([
    { status: 'A', path: 'client/import/csv.mjs' },
    { status: 'M', path: 'client/sdk/index.mjs' },
    { status: 'A', path: 'test/client/x.test.mjs' },
    { status: 'A', path: 'docs/client/SDK.md' },
    { status: 'A', path: '.github/workflows/client.yml' },
  ]);
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok.length, 5);
});

test('guard: protected engine areas, workflows and existing scripts/tests fail', () => {
  for (const path of ['store/journalFile.mjs', 'view/svg/slip.mjs', 'demo/report.mjs', 'sim/taxi/run.mjs',
    '.github/workflows/main.yml', '.github/workflows/deploy.yml', 'scripts/engine.mjs', 'test/ledger.test.mjs',
    'server/routes/entries.mjs', 'app/src/App.jsx', 'sourcing/x.mjs']) {
    assert.equal(evaluate([{ status: 'M', path }]).problems.length, 1, path);
  }
  // A rename out of a protected area touches it too.
  assert.equal(evaluate([{ status: 'R', from: 'core/money.mjs', path: 'client/money.mjs' }]).problems.length, 1);
});

test('guard: new server routes allowed; router/index/README only add lines', () => {
  assert.deepEqual(evaluate([{ status: 'A', path: 'server/routes/import.mjs' }, { status: 'A', path: 'server/routes/lib/csv.mjs' }]).problems, []);
  const add = { 'server/router.mjs': { added: 2, removed: 0 }, 'server/index.mjs': { added: 2, removed: 0 }, 'README.md': { added: 9, removed: 0 } };
  assert.deepEqual(evaluate(['server/router.mjs', 'server/index.mjs', 'README.md'].map((path) => ({ status: 'M', path })), { numstat: add }).problems, []);
  const rem = { 'server/index.mjs': { added: 2, removed: 1 } };
  assert.match(evaluate([{ status: 'M', path: 'server/index.mjs' }], { numstat: rem }).problems[0], /1 line\(s\) removed/);
  assert.equal(evaluate([{ status: 'D', path: 'server/router.mjs' }]).problems.length, 1);
});

test('guard: package.json may only gain client:* scripts and dependencies', () => {
  const before = { name: 'm', scripts: { test: 't' }, dependencies: { react: '1' } };
  assert.deepEqual(checkPackageJson({ before, after: { ...before, scripts: { test: 't', 'client:x': 'y' } } }), []);
  assert.equal(checkPackageJson({ before, after: { ...before, scripts: { test: 'changed' } } }).length, 1);
  assert.equal(checkPackageJson({ before, after: { ...before, scripts: { test: 't', build2: 'x' } } }).length, 1);
  assert.equal(checkPackageJson({ before, after: { ...before, name: 'other' } }).length, 1);
  assert.deepEqual(checkPackageJson({ before, after: { ...before, devDependencies: { x: '1.0.0' } } }), []);
});

test('client boundaries: public surface ok, deep engine files and stray packages fail', () => {
  assert.deepEqual(checkClientFile('client/a.mjs', "import { formatMinor } from '../core/money.mjs';\nimport 'node:crypto';\nimport '../server/routes/lib/csv.mjs';"), []);
  assert.equal(checkClientFile('client/a.mjs', "import { x } from '../core/ledger/internal.mjs';").length, 1);
  assert.equal(checkClientFile('client/sdk/a.mjs', "import '../../store/journalFile/deep.mjs';").length, 1);
  assert.equal(checkClientFile('client/a.mjs', "import 'left-pad';").length, 1);
  assert.deepEqual(checkClientFile('app/src/client/E.jsx', "import React from 'react';\nimport { api } from '../api.js';"), []);
  assert.equal(checkClientFile('app/src/client/E.jsx', "import { Ledger } from '../../../core/ledger.mjs';").length, 1);
  // Comments are ignored.
  assert.deepEqual(checkClientFile('client/a.mjs', "// import '../core/ledger/x.mjs'\n"), []);
});
