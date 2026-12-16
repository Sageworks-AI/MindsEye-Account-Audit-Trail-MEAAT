// Follow an amount in colour. Pick an entry or an amount and a period; the
// engine's /api/trace returns each trace with both sides of every entry,
// its reversals and shared references, and the trail checks. Each trace is
// drawn across the Assets / Liabilities / Equity / Income / Expenses lanes
// in its own colour (reversals in the same colour, dashed), with a side
// panel of steps and the reconciliation result.
import React, { useEffect, useState } from 'react';
import { clientApi } from './clientApi.js';
import { formatMinor, toMinor } from './money.js';
import { LANES, TRACE_COLOURS, LINK_STYLES, GEOM, layoutTrace, traceLetter } from './traceLayout.js';

function seqFromHash() {
  const m = /^#trace\/(\d+)/.exec(window.location.hash || '');
  return m ? m[1] : '';
}

export default function TraceView() {
  const [by, setBy] = useState(seqFromHash() ? 'entry' : 'amount');
  const [seq, setSeq] = useState(seqFromHash());
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [follow, setFollow] = useState('links');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(e) {
    if (e) e.preventDefault();
    setError(''); setBusy(true);
    try {
      const params = { from, to, follow };
      if (by === 'entry') params.seq = seq;
      else {
        const minor = toMinor(amount);
        if (!(minor > 0)) throw new Error('Type an amount like 820 or 1,250.50.');
        params.amountMinor = minor;
      }
      setData(await clientApi.trace(params));
    } catch (err) {
      setData(null); setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { if (seqFromHash()) run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="cl-card cl-wide">
      <h2 className="cl-h">Follow an amount</h2>
      <form className="cl-trace-form" onSubmit={run}>
        <div>
          <label htmlFor="tr-by">Start from</label>
          <select id="tr-by" value={by} onChange={(e) => setBy(e.target.value)}>
            <option value="amount">an amount</option>
            <option value="entry">an entry number</option>
          </select>
        </div>
        {by === 'amount' ? (
          <div><label htmlFor="tr-amount">Amount (pula)</label><input id="tr-amount" inputMode="decimal" value={amount} placeholder="e.g. 820.00" onChange={(e) => setAmount(e.target.value)} /></div>
        ) : (
          <div><label htmlFor="tr-seq">Entry #</label><input id="tr-seq" inputMode="numeric" value={seq} onChange={(e) => setSeq(e.target.value)} /></div>
        )}
        <div><label htmlFor="tr-from">From</label><input id="tr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><label htmlFor="tr-to">To</label><input id="tr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div>
          <label htmlFor="tr-follow">Follow</label>
          <select id="tr-follow" value={follow} onChange={(e) => setFollow(e.target.value)}>
            <option value="links">reversals and references</option>
            <option value="account">also later entries on the same accounts</option>
          </select>
        </div>
        <div className="cl-actions"><button type="submit" disabled={busy}>{busy ? 'Tracing…' : 'Trace'}</button></div>
      </form>
      {error && <p className="cl-error" role="alert">{error}</p>}
      {data && <Results data={data} />}
    </section>
  );
}

function Results({ data }) {
  if (!data.traces.length) return <p className="cl-muted">Nothing in that period matches. Try a wider period or another amount.</p>;
  const cur = { symbol: data.currency && data.currency.symbol ? data.currency.symbol : 'P', exponent: data.currency ? data.currency.exponent : 2 };
  return (
    <div>
      <p className="cl-muted">{data.found} match{data.found === 1 ? '' : 'es'}{data.found > data.shown ? `, showing the first ${data.shown}` : ''}.</p>
      <Legend traces={data.traces} />
      {data.traces.map((t) => <OneTrace key={t.id} trace={t} cur={cur} />)}
    </div>
  );
}

function Legend({ traces }) {
  return (
    <div className="cl-legend" aria-label="Legend">
      {traces.map((t) => (
        <span key={t.id} className="cl-legend-item">
          <svg width="28" height="12" aria-hidden="true"><rect width="28" height="12" rx="3" fill={TRACE_COLOURS[t.index % TRACE_COLOURS.length]} /></svg>
          Trace {traceLetter(t.index)} (entry #{t.seed.seq})
        </span>
      ))}
      {['same_entry', 'reversal', 'same_ref'].map((b) => (
        <span key={b} className="cl-legend-item">
          <svg width="34" height="12" aria-hidden="true"><line x1="1" y1="6" x2="33" y2="6" stroke="currentColor" strokeWidth="2.5" strokeDasharray={LINK_STYLES[b].dash} /></svg>
          {LINK_STYLES[b].label}
        </span>
      ))}
    </div>
  );
}

function OneTrace({ trace, cur }) {
  const colour = TRACE_COLOURS[trace.index % TRACE_COLOURS.length];
  const letter = traceLetter(trace.index);
  const L = layoutTrace(trace);
  const fmt = (m) => formatMinor(m, cur);
  return (
    <article className="cl-trace" style={{ borderLeftColor: colour }} aria-labelledby={`${trace.id}-h`}>
      <h3 id={`${trace.id}-h`}>
        <span className="cl-badge" style={{ background: colour }}>{letter}</span>
        Trace {letter}: entry #{trace.seed.seq} · {trace.entries.length} entr{trace.entries.length === 1 ? 'y' : 'ies'}
      </h3>
      <div className="cl-trace-body">
        <div className="cl-graph">
          <svg viewBox={`0 0 ${L.width} ${L.height}`} role="img" aria-label={`Flow of trace ${letter} across the account lanes`}>
            {LANES.map((lane, i) => (
              <g key={lane}>
                <rect x={GEOM.left + i * GEOM.laneW + 2} y="4" width={GEOM.laneW - 4} height={L.height - 8} rx="8" className="cl-lane" />
                <text x={GEOM.left + i * GEOM.laneW + GEOM.laneW / 2} y="26" textAnchor="middle" className="cl-lane-title">{lane}</text>
              </g>
            ))}
            {L.links.map((l) => (
              <line key={`${l.from}-${l.to}`} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={colour} strokeWidth={l.basis === 'same_entry' ? 3 : 2.5}
                strokeDasharray={l.dash} markerEnd={`url(#arrow-${trace.id})`}><title>{LINK_STYLES[l.basis] ? LINK_STYLES[l.basis].label : l.basis}</title></line>
            ))}
            <defs>
              <marker id={`arrow-${trace.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill={colour} />
              </marker>
            </defs>
            {trace.nodes.map((n) => {
              const p = L.pos.get(n.id);
              return (
                <g key={n.id}>
                  <rect x={p.x} y={p.y} width={GEOM.nodeW} height={GEOM.nodeH} rx="6" className="cl-node" stroke={colour} strokeWidth={n.seed ? 3 : 2}
                    strokeDasharray={n.reverses ? '6 4' : ''} />
                  <text x={p.x + 8} y={p.y + 18} className="cl-node-t">{n.side === 'debit' ? 'Dr' : 'Cr'} {fmt(n.amount)}</text>
                  <text x={p.x + 8} y={p.y + 36} className="cl-node-s">#{n.seq} {n.account} {n.accountName}</text>
                </g>
              );
            })}
          </svg>
        </div>
        <aside className="cl-steps" aria-label={`Steps of trace ${letter}`}>
          <p className={trace.status === 'balanced' ? 'cl-pass' : 'cl-fail'} role="status">Reconciliation: {trace.status}</p>
          <table className="cl-lines">
            <thead><tr><th scope="col">Date</th><th scope="col">Entry</th><th scope="col">Account</th><th scope="col">Side</th><th scope="col" className="cl-num-col">Amount</th></tr></thead>
            <tbody>
              {trace.steps.map((s, i) => (
                <tr key={i}>
                  <td>{s.date}</td><td>#{s.seq} {s.memo}</td><td>{s.account} {s.accountName}</td>
                  <td>{s.side === 'debit' ? 'Debit' : 'Credit'}</td><td className="cl-num-col">{fmt(s.amountMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details>
            <summary>{trace.checks.filter((c) => c.pass).length} of {trace.checks.length} checks pass</summary>
            <ul className="cl-checks">
              {trace.checks.map((c, i) => <li key={i} className={c.pass ? 'cl-pass' : 'cl-fail'}>{c.name}{c.detail ? ` (${c.detail})` : ''}</li>)}
            </ul>
          </details>
        </aside>
      </div>
    </article>
  );
}
