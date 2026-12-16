// Pure layout for the trace view (no React): lanes across, one row per
// entry down, both sides of every entry on the same row. Used by
// TraceView.jsx and tested in Node.
export const LANES = Object.freeze(['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses']);

// Seven trace colours chosen to read on both light and dark backgrounds.
// Colour is never the only cue: every trace also has a letter, and every
// node says Dr or Cr and its account.
export const TRACE_COLOURS = Object.freeze(['#1f77d0', '#d1561b', '#2a9d50', '#b03aa8', '#c49a00', '#0f9aa8', '#d23a5a']);
export const traceLetter = (i) => String.fromCharCode(65 + i);

export const LINK_STYLES = Object.freeze({
  same_entry: { dash: '', label: 'Same entry (debit and credit)' },
  reversal: { dash: '8 5', label: 'Reversal (same colour, dashed)' },
  same_ref: { dash: '2 4', label: 'Shared reference (e.g. invoice)' },
  same_account: { dash: '2 4', label: 'Same account, later entry' },
  manual: { dash: '1 3', label: 'Drawn by hand' },
});

export const GEOM = Object.freeze({ laneW: 180, nodeW: 156, nodeH: 46, rowH: 78, top: 44, left: 10, gapY: 16 });

export function layoutTrace(trace) {
  const seqs = [];
  for (const n of trace.nodes) if (!seqs.includes(n.seq)) seqs.push(n.seq);
  const pos = new Map();
  const rows = seqs.map((seq, r) => {
    const nodes = trace.nodes.filter((n) => n.seq === seq);
    const perLane = new Map();
    for (const n of nodes) {
      const lane = Math.max(0, LANES.indexOf(n.lane));
      const k = perLane.get(lane) || 0;
      perLane.set(lane, k + 1);
      pos.set(n.id, {
        x: GEOM.left + lane * GEOM.laneW + (GEOM.laneW - GEOM.nodeW) / 2,
        y: GEOM.top + r * GEOM.rowH + k * (GEOM.nodeH + 4),
        lane,
      });
    }
    const extra = Math.max(...[...perLane.values()]) - 1;
    return { seq, date: nodes[0].date, memo: nodes[0].memo, reverses: nodes[0].reverses, extra, nodes };
  });
  // Rows grow when one entry has two lines in the same lane.
  let shift = 0;
  rows.forEach((row) => {
    for (const n of row.nodes) pos.get(n.id).y += shift;
    row.y = GEOM.top + rows.indexOf(row) * GEOM.rowH + shift;
    shift += row.extra * (GEOM.nodeH + 4);
  });
  const links = trace.links.map((l) => {
    const a = pos.get(l.from); const b = pos.get(l.to);
    return { ...l, x1: a.x + GEOM.nodeW / 2, y1: a.y + GEOM.nodeH / 2, x2: b.x + GEOM.nodeW / 2, y2: b.y + GEOM.nodeH / 2, dash: (LINK_STYLES[l.basis] || LINK_STYLES.manual).dash };
  });
  const width = GEOM.left * 2 + LANES.length * GEOM.laneW;
  const height = GEOM.top + rows.length * GEOM.rowH + shift + GEOM.gapY;
  return { rows, pos, links, width, height };
}

// Both sides together: every entry in the trace has a debit and a credit.
export function bothSidesShown(trace) {
  const bySeq = new Map();
  for (const n of trace.nodes) (bySeq.get(n.seq) || bySeq.set(n.seq, new Set()).get(n.seq)).add(n.side);
  return [...bySeq.values()].every((s) => s.has('debit') && s.has('credit'));
}
