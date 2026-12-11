// Runs exactly the files named *.test.mjs under test/. A bare `node --test`
// also picks up scripts/test-*.mjs and helpers inside test/ (fixtures, the
// attention state encoder) and reports them as failing tests. Listing the
// files ourselves keeps the suite the same on every Node version.
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');

function walk(dir, out) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.test.mjs')) out.push(relative(root, p));
  }
  return out;
}

const files = walk(join(root, 'test'), []);
const extra = process.argv.slice(2);
const r = spawnSync(process.execPath, ['--test', ...extra, ...files], { cwd: root, stdio: 'inherit' });
process.exit(r.status ?? 1);
