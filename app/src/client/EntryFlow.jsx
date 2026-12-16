// Three-phase entry: 1 when, 2 how much, 3 what it is. Shows the debit and
// credit lines before posting, posts through POST /api/entries (the engine
// validates), then checks the receipt and the trial balance.
import React, { useEffect, useMemo, useState } from 'react';
import { clientApi } from './clientApi.js';
import { toMinor, formatMinor } from './money.js';
import { availableTypes, draftFor } from './transactionTypes.js';

const today = () => new Date().toISOString().slice(0, 10);
const monthOf = (date) => {
  const [y, m] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${date.slice(0, 7)}-01`, to: `${date.slice(0, 7)}-${String(last).padStart(2, '0')}` };
};

export default function EntryFlow() {
  const [chart, setChart] = useState([]);
  const [phase, setPhase] = useState(1);
  const [date, setDate] = useState(today());
  const [amountText, setAmountText] = useState('');
  const [typeId, setTypeId] = useState(null);
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    clientApi.accounts().then((r) => setChart(r.accounts)).catch((e) => setError(`Could not load the accounts: ${e.message}`));
  }, []);

  const types = useMemo(() => availableTypes(chart), [chart]);
  const type = types.find((t) => t.id === typeId) || null;
  const amountMinor = toMinor(amountText);
  const name = (code) => (chart.find((a) => a.code === code) || {}).name || code;
  const draft = type && amountMinor > 0 ? draftFor(type, { date, amountMinor, memo }) : null;

  async function post() {
    setBusy(true); setError('');
    try {
      const { entry } = await clientApi.postEntry(draft);
      const [receipt, tb] = await Promise.all([
        clientApi.cards({ types: 'receipt', entryId: entry.seq }),
        clientApi.cards({ types: 'trial_balance', ...monthOf(entry.date) }),
      ]);
      const ok = (r) => r.cards[0].card.checks.every((c) => c.pass);
      setResult({ entry, receiptOk: ok(receipt), trialOk: ok(tb) });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function again() {
    setPhase(1); setAmountText(''); setTypeId(null); setMemo(''); setResult(null); setError('');
  }

  if (result) {
    return (
      <section className="cl-card" aria-live="polite">
        <h2>Recorded</h2>
        <p>Entry <b>#{result.entry.seq}</b> on {result.entry.date}: {result.entry.memo}</p>
        <Lines lines={result.entry.lines} name={name} />
        <ul className="cl-checks">
          <li className={result.receiptOk ? 'cl-pass' : 'cl-fail'}>Receipt checks: {result.receiptOk ? 'pass' : 'FAIL'}</li>
          <li className={result.trialOk ? 'cl-pass' : 'cl-fail'}>Trial balance for the month: {result.trialOk ? 'balanced' : 'NOT balanced'}</li>
        </ul>
        <div className="cl-actions">
          <button type="button" onClick={again}>Record another</button>
          <a className="cl-link" href={`#trace/${result.entry.seq}`}>Trace this amount</a>
        </div>
      </section>
    );
  }

  return (
    <section className="cl-card">
      <ol className="cl-phases" aria-label="Steps">
        {['When', 'How much', 'What is it'].map((label, i) => (
          <li key={label} className={phase === i + 1 ? 'cl-on' : phase > i + 1 ? 'cl-done' : ''} aria-current={phase === i + 1 ? 'step' : undefined}>
            <span className="cl-num">{i + 1}</span> {label}
          </li>
        ))}
      </ol>

      {phase === 1 && (
        <form onSubmit={(e) => { e.preventDefault(); if (date) setPhase(2); }}>
          <label htmlFor="cl-date">When did it happen?</label>
          <input id="cl-date" type="date" value={date} required onChange={(e) => setDate(e.target.value)} />
          <div className="cl-actions"><button type="submit" disabled={!date}>Next</button></div>
        </form>
      )}

      {phase === 2 && (
        <form onSubmit={(e) => { e.preventDefault(); if (amountMinor > 0) setPhase(3); }}>
          <label htmlFor="cl-amount">How much? (pula)</label>
          <input id="cl-amount" inputMode="decimal" autoComplete="off" placeholder="e.g. 250.00" value={amountText}
            onChange={(e) => setAmountText(e.target.value)} aria-invalid={amountText !== '' && !(amountMinor > 0)} />
          {amountText !== '' && !(amountMinor > 0) && <p className="cl-error" role="alert">Type an amount like 250 or 1,250.50.</p>}
          {amountMinor > 0 && <p className="cl-muted">{formatMinor(amountMinor)}</p>}
          <div className="cl-actions">
            <button type="button" className="cl-quiet" onClick={() => setPhase(1)}>Back</button>
            <button type="submit" disabled={!(amountMinor > 0)}>Next</button>
          </div>
        </form>
      )}

      {phase === 3 && (
        <div>
          <fieldset>
            <legend>What is it?</legend>
            <div className="cl-types">
              {types.map((t) => (
                <label key={t.id} className={`cl-type ${t.id === typeId ? 'cl-picked' : ''}`}>
                  <input type="radio" name="cl-type" value={t.id} checked={t.id === typeId} onChange={() => setTypeId(t.id)} />
                  <span className="cl-type-label">{t.label}</span>
                  <span className="cl-muted">{t.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor="cl-memo">Note (optional)</label>
          <input id="cl-memo" value={memo} placeholder={type ? type.label : 'What was it for?'} onChange={(e) => setMemo(e.target.value)} />
          {draft && (
            <div className="cl-preview">
              <h3>This will be recorded as</h3>
              <p className="cl-muted">{date} · {draft.memo}</p>
              <Lines lines={draft.lines} name={name} />
            </div>
          )}
          {error && <p className="cl-error" role="alert">{error}</p>}
          <div className="cl-actions">
            <button type="button" className="cl-quiet" onClick={() => setPhase(2)}>Back</button>
            <button type="button" onClick={post} disabled={!draft || busy}>{busy ? 'Recording…' : 'Record it'}</button>
          </div>
        </div>
      )}
      {phase !== 3 && error && <p className="cl-error" role="alert">{error}</p>}
    </section>
  );
}

function Lines({ lines, name }) {
  return (
    <table className="cl-lines">
      <thead><tr><th scope="col">Account</th><th scope="col" className="cl-num-col">Debit</th><th scope="col" className="cl-num-col">Credit</th></tr></thead>
      <tbody>
        {lines.map((l, i) => (
          <tr key={i}>
            <td>{l.account} {name(l.account)}</td>
            <td className="cl-num-col">{l.debit ? formatMinor(l.debit) : ''}</td>
            <td className="cl-num-col">{l.credit ? formatMinor(l.credit) : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
