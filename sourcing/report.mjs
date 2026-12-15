// Report: per-slot tables with a subtotal per bucket, then the Unplaced
// group. Every line shows where it came from: file, row and pick.
import { formatMinor } from '../core/money.mjs';

const money = (minor, code, exponent) => (minor === null ? 'unknown' : `${code} ${formatMinor(minor, { code, exponent })}`);
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|');

export function reportJson(stage) {
  const byId = new Map(stage.lines.map((l) => [l.lineId, l]));
  const row = (l) => ({
    lineId: l.lineId, file: l.file.name, row: l.row, pick: l.timeLabel.pick, date: l.date,
    amountMinor: l.amountMinor, currency: l.currency, tag: l.tag, accountCode: l.accountCode,
    description: l.description, source: l.source, unknown: l.unknown,
  });
  return {
    file: stage.file,
    currency: stage.currency,
    exponent: stage.exponent,
    counts: {
      lines: stage.lines.length,
      placed: stage.lines.length - stage.placement.unplaced.length - stage.placement.outsideSlots.length,
      unplaced: stage.placement.unplaced.length,
      outsideSlots: stage.placement.outsideSlots.length,
    },
    slots: stage.placement.slots.map((s) => ({
      id: s.id, name: s.name, grain: s.grain, tags: s.tags, from: s.from, to: s.to,
      buckets: s.buckets.map((b) => ({ key: b.key, subtotalMinor: b.subtotalMinor, lines: b.lineIds.map((id) => row(byId.get(id))) })),
    })),
    unplaced: stage.placement.unplaced.map((id) => row(byId.get(id))),
    outsideSlots: stage.placement.outsideSlots.map((id) => row(byId.get(id))),
  };
}

export function reportMarkdown(stage) {
  const r = reportJson(stage);
  const cur = r.currency; const exp = r.exponent;
  const out = [];
  out.push(`# Sourcing report: ${r.file.name}`, '');
  out.push(`File sha256 \`${r.file.sha256}\`. ${r.counts.lines} lines, ${r.counts.unplaced} unplaced, ${r.counts.outsideSlots} outside every slot.`, '');
  const head = ['| Where | Date | Description | Tag | Amount |', '|---|---|---|---|---:|'];
  const line = (l) => `| ${cell(`${l.file}:${l.row ?? 'manual'}#${l.pick}`)} | ${l.date ?? 'unknown'} | ${cell(l.description)} | ${l.tag} | ${money(l.amountMinor, cur, exp)} |`;
  for (const s of r.slots) {
    out.push(`## ${s.name} (${s.grain}, ${s.tags.join('+')}, ${s.from} to ${s.to})`, '');
    if (s.buckets.length === 0) { out.push('No lines.', ''); continue; }
    for (const b of s.buckets) {
      out.push(`### ${b.key}`, '', ...head, ...b.lines.map(line), `| | | **Subtotal ${b.key}** | | **${money(b.subtotalMinor, cur, exp)}** |`, '');
    }
  }
  out.push(`## Unplaced (${r.unplaced.length})`, '');
  out.push('Lines with a field the code could not identify. Tag them by hand.', '');
  if (r.unplaced.length) {
    out.push('| Where | Date | Description | Tag | Amount | Unknown |', '|---|---|---|---|---:|---|');
    for (const l of r.unplaced) out.push(`${line(l)} ${l.unknown.join(', ')} |`);
  } else out.push('None.');
  out.push('');
  if (r.outsideSlots.length) {
    out.push(`## Outside every slot (${r.outsideSlots.length})`, '', ...head, ...r.outsideSlots.map(line), '');
  }
  return `${out.join('\n')}\n`;
}
