// Leave with your own data: a bundle (ledger.json + ledger.csv + a manifest
// of sha256 hashes and the ledger head). `verify`, when given (the in-browser
// demo passes the offline verifier), checks the bundle right here; otherwise
// the page shows the command that verifies it on any machine.
import React, { useState } from 'react';
import { clientApi } from './clientApi.js';

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ExportView({ verify }) {
  const [bundle, setBundle] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  async function make() {
    setError(''); setReport(null);
    try { setBundle(await clientApi.exportBundle()); } catch (e) { setError(e.message); }
  }
  function check(doc, label) {
    const r = verify(doc);
    setReport({ ...r, label });
  }
  function tamperAndCheck() {
    const forged = JSON.parse(JSON.stringify(bundle));
    const ledger = JSON.parse(forged.files['ledger.json']);
    const e = ledger.entries[ledger.entries.length - 1];
    e.lines[0].debit = (e.lines[0].debit || 0) + 100;
    forged.files['ledger.json'] = `${JSON.stringify(ledger, null, 2)}\n`;
    check(forged, `the same export with entry #${e.seq} changed by P1.00`);
  }

  return (
    <section className="cl-card cl-wide">
      <h2 className="cl-h">Export and verify</h2>
      <p className="cl-muted">Your books as a bundle: every entry with its hash, a spreadsheet, and a manifest with the sha256 of each file and the ledger head.</p>
      <div className="cl-actions" style={{ justifyContent: 'flex-start' }}>
        <button type="button" onClick={make}>Make the export</button>
        {bundle && <button type="button" className="cl-quiet" onClick={() => download(`meaat-export-${bundle.manifest.head.seq}.json`, JSON.stringify(bundle), 'application/json')}>Download bundle</button>}
        {bundle && <button type="button" className="cl-quiet" onClick={() => download('ledger.csv', bundle.files['ledger.csv'], 'text/csv')}>Download CSV</button>}
      </div>
      {error && <p className="cl-error" role="alert">{error}</p>}
      {bundle && (
        <div>
          <p>Head <b>#{bundle.manifest.head.seq}</b>, hash <code>{bundle.manifest.head.hash.slice(0, 16)}…</code>, {bundle.manifest.entries} entries.</p>
          {verify ? (
            <div className="cl-actions" style={{ justifyContent: 'flex-start' }}>
              <button type="button" onClick={() => check(bundle, 'this export')}>Verify it</button>
              <button type="button" className="cl-quiet" onClick={tamperAndCheck}>Change one amount, then verify</button>
            </div>
          ) : (
            <p className="cl-muted">Verify the downloaded file on any machine: <code>npm run client:verify-export meaat-export.json</code></p>
          )}
        </div>
      )}
      {report && (
        <div aria-live="polite">
          <p className={report.ok ? 'cl-pass' : 'cl-fail'}>{report.ok ? 'VERIFIED' : 'NOT VERIFIED'}: {report.label}</p>
          <ul className="cl-checks">
            {report.facts.map((f, i) => <li key={`f${i}`} className="cl-pass">{f}</li>)}
            {report.problems.map((p, i) => <li key={`p${i}`} className="cl-fail">{p}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
