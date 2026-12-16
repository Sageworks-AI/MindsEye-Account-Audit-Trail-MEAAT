// Bring your own data: a bank-statement CSV. Preview shows every draft (two
// balanced lines) and every row the parser could not read; Import posts
// through the engine and lists any row the engine rejected.
import React, { useEffect, useState } from 'react';
import { clientApi } from './clientApi.js';
import { formatMinor } from './money.js';

export default function ImportView({ sampleCsv = '', sampleName = '', defaultCounter = '' }) {
  const [chart, setChart] = useState([]);
  const [csv, setCsv] = useState(sampleCsv);
  const [fileName, setFileName] = useState(sampleName);
  const [dateFormat, setDateFormat] = useState('DD/MM/YYYY');
  const [counter, setCounter] = useState(defaultCounter);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { clientApi.accounts().then((r) => setChart(r.accounts)).catch((e) => setError(e.message)); }, []);
  const name = (code) => (chart.find((a) => a.code === code) || {}).name || code;
  const body = () => ({ csv, dateFormat, counterAccount: counter });

  async function act(mode) {
    setBusy(true); setError('');
    try {
      const r = await clientApi.importCsv({ ...body(), mode });
      if (mode === 'preview') { setPreview(r); setResult(null); } else { setResult(r); }
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  function onFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setFileName(f.name);
    f.text().then((t) => { setCsv(t); setPreview(null); setResult(null); });
  }

  return (
    <section className="cl-card cl-wide">
      <h2 className="cl-h">Import a bank statement</h2>
      <p className="cl-muted">A CSV with a date, a description and an amount (or debit and credit columns). Money in is debited to Cash; pick the account the other side goes to.</p>
      <div className="cl-trace-form">
        <div><label htmlFor="im-file">CSV file</label><input id="im-file" type="file" accept=".csv,text/csv" onChange={onFile} /></div>
        <div>
          <label htmlFor="im-date">Date format</label>
          <select id="im-date" value={dateFormat} onChange={(e) => setDateFormat(e.target.value)}>
            {['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD-MM-YYYY'].map((f) => <option key={f}>{f}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="im-counter">Other side goes to</label>
          <select id="im-counter" value={counter} onChange={(e) => setCounter(e.target.value)}>
            <option value="">Choose an account…</option>
            {chart.filter((a) => !a.cash).map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}
          </select>
        </div>
        <div className="cl-actions">
          <button type="button" className="cl-quiet" disabled={!csv || !counter || busy} onClick={() => act('preview')}>Preview</button>
          <button type="button" disabled={!preview || !counter || busy || preview.alreadyImported} onClick={() => act('commit')}>Import</button>
        </div>
      </div>
      {fileName && <p className="cl-muted">File: {fileName}</p>}
      {error && <p className="cl-error" role="alert">{error}</p>}
      {preview && !result && (
        <div>
          <p>{preview.drafts.length} entr{preview.drafts.length === 1 ? 'y' : 'ies'} ready, {preview.problems.length} row{preview.problems.length === 1 ? '' : 's'} with a problem.{preview.alreadyImported ? ' This file was already imported.' : ''}</p>
          <table className="cl-lines">
            <thead><tr><th scope="col">Row</th><th scope="col">Date</th><th scope="col">Memo</th><th scope="col">Debit</th><th scope="col">Credit</th><th scope="col" className="cl-num-col">Amount</th></tr></thead>
            <tbody>
              {preview.drafts.map((d) => (
                <tr key={d.refs.csvRow}>
                  <td>{d.refs.csvRow}</td><td>{d.date}</td><td>{d.memo}</td>
                  <td>{d.lines[0].account} {name(d.lines[0].account)}</td><td>{d.lines[1].account} {name(d.lines[1].account)}</td>
                  <td className="cl-num-col">{formatMinor(d.lines[0].debit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Problems list={preview.problems} />
        </div>
      )}
      {result && (
        <div aria-live="polite">
          <p className="cl-pass">Imported {result.posted.length} entr{result.posted.length === 1 ? 'y' : 'ies'} (head is now #{result.head.seq}).</p>
          {result.rejected.length > 0 && <Problems title="Rejected by the engine" list={result.rejected.map((r) => ({ row: r.row, field: 'entry', message: r.message }))} />}
          <Problems list={result.problems} />
        </div>
      )}
    </section>
  );
}

function Problems({ list, title = 'Rows that could not be read' }) {
  if (!list || !list.length) return null;
  return (
    <div>
      <h3 className="cl-h3">{title}</h3>
      <ul className="cl-checks">{list.map((p, i) => <li key={i} className="cl-fail">Row {p.row} ({p.field}): {p.message}</li>)}</ul>
    </div>
  );
}
