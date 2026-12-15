#!/usr/bin/env node
// Usage: node scripts/source.mjs <file.csv> --mapping m.json [--chart c.json]
//        --slots s.json [--out data/staging]
// Writes <fileHash>.json (staging), <fileHash>.report.md and .report.json.
// Never touches the journal.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { sourceFile, writeStage, reportJson, reportMarkdown, stableStringify } from '../sourcing/index.mjs';

function args(argv) {
  const out = { file: null, mapping: null, chart: null, slots: null, out: 'data/staging' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (!(k in out) || k === 'file') throw new Error(`unknown option ${a}`);
      if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`);
      out[k] = argv[++i];
    } else if (!out.file) out.file = a;
    else throw new Error(`unexpected argument ${a}`);
  }
  if (!out.file || !out.mapping || !out.slots) throw new Error('usage: source <file.csv> --mapping m.json [--chart c.json] --slots s.json [--out dir]');
  return out;
}

const json = (p) => JSON.parse(readFileSync(p, 'utf8'));

try {
  const o = args(process.argv.slice(2));
  const stage = sourceFile({
    fileName: basename(o.file),
    bytes: readFileSync(o.file),
    mapping: json(o.mapping),
    chart: o.chart ? json(o.chart) : null,
    slots: json(o.slots),
  });
  const path = writeStage(stage, o.out);
  const r = reportJson(stage);
  writeFileSync(join(o.out, `${stage.fileHash}.report.json`), stableStringify(r));
  writeFileSync(join(o.out, `${stage.fileHash}.report.md`), reportMarkdown(stage));
  console.log(`file     ${stage.file.name} sha256 ${stage.fileHash.slice(0, 16)}`);
  console.log(`lines    ${r.counts.lines} read, ${r.counts.placed} placed in a slot`);
  console.log(`unplaced ${r.counts.unplaced} need a hand tag, ${r.counts.outsideSlots} outside every slot`);
  console.log(`slots    ${r.slots.map((s) => `${s.id}:${s.buckets.length}`).join(' ')}`);
  console.log(`staging  ${path}`);
} catch (err) {
  console.error(`source: ${err.message}`);
  process.exit(1);
}
