// The papers: trial balance, balance sheet, income statement and cash flow
// for a period, each with its own self-checks, straight from the engine.
import React, { useEffect, useState } from 'react';
import { clientApi } from './clientApi.js';
import { formatMinor } from './money.js';

const TYPES = ['trial_balance', 'balance_sheet', 'income_statement', 'cash_flow'];

export default function CardsView({ defaultFrom = '', defaultTo = '' }) {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [cards, setCards] = useState(null);
  const [error, setError] = useState('');

  async function load(e) {
    if (e) e.preventDefault();
    setError('');
    try { setCards((await clientApi.cards({ types: TYPES.join(','), from, to })).cards); }
    catch (err) { setCards(null); setError(err.message); }
  }
  useEffect(() => { if (from && to) load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="cl-card cl-wide">
      <h2 className="cl-h">Your papers</h2>
      <form className="cl-trace-form" onSubmit={load}>
        <div><label htmlFor="cd-from">From</label><input id="cd-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><label htmlFor="cd-to">To</label><input id="cd-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div className="cl-actions"><button type="submit" disabled={!from || !to}>Show</button></div>
      </form>
      {error && <p className="cl-error" role="alert">{error}</p>}
      {cards && <div className="cl-cards">{cards.map((c) => <Card key={c.type} card={c.card} />)}</div>}
    </section>
  );
}

// Laid out from the card's own columns: text columns are joined into the
// first cell, each money column gets its own right-aligned cell.
function Card({ card }) {
  const cur = { symbol: card.currency && card.currency.symbol ? card.currency.symbol : 'P', exponent: card.currency ? card.currency.exponent : 2 };
  const amt = (v) => (typeof v === 'number' ? formatMinor(v, cur) : '');
  const cols = card.columns || [];
  const money = cols.filter((c) => c.format === 'money');
  const moneyCols = money.length ? money : [{ key: 'amount', label: '' }];
  const showHead = moneyCols.length > 1;
  const totalOf = (t, key) => (t && typeof t === 'object' ? t[key] : (moneyCols.length === 1 ? t : undefined));
  const allPass = card.checks.every((c) => c.pass);
  return (
    <article className="cl-paper" aria-label={card.title}>
      <h3 className="cl-h3">{card.title}</h3>
      <table className="cl-lines">
        {showHead && (
          <thead><tr><th scope="col">Account</th>{moneyCols.map((c) => <th key={c.key} scope="col" className="cl-num-col">{c.label}</th>)}</tr></thead>
        )}
        <tbody>
          {card.sections.map((s) => (
            <React.Fragment key={s.id}>
              <tr><th scope="rowgroup" colSpan={moneyCols.length + 1}>{s.label}</th></tr>
              {s.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.code ? `${r.code} ` : ''}{r.label}</td>
                  {moneyCols.map((c) => <td key={c.key} className="cl-num-col">{amt(r[c.key])}</td>)}
                </tr>
              ))}
              {s.total !== undefined && s.total !== null && (
                <tr className="cl-total">
                  <td>Total{showHead ? '' : ` ${s.label.toLowerCase()}`}</td>
                  {moneyCols.map((c) => <td key={c.key} className="cl-num-col">{amt(totalOf(s.total, c.key))}</td>)}
                </tr>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      <details>
        <summary className={allPass ? 'cl-pass' : 'cl-fail'}>{card.checks.filter((c) => c.pass).length} of {card.checks.length} checks pass</summary>
        <ul className="cl-checks">{card.checks.map((c, i) => <li key={i} className={c.pass ? 'cl-pass' : 'cl-fail'}>{c.name}</li>)}</ul>
      </details>
    </article>
  );
}
