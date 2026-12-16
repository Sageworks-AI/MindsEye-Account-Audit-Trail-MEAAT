// The demo page. Everything runs in this tab: the engine posts and hashes
// entries in memory (see browserApi.mjs), and reloading starts over.
import React from 'react';
import { createRoot } from 'react-dom/client';
import ClientApp from '../../app/src/client/ClientApp.jsx';
import '../../app/src/client/client.css';
import './demo.css';
import { createDemoApi } from './browserApi.mjs';
import { SEED, BUSINESS } from './seed.mjs';
import { verifyExport } from '../export/verify.mjs';
import sampleCsv from './maun-tuck-shop-april-2026.csv?raw';

const api = createDemoApi({ seed: SEED });
window.fetch = api.makeFetch(window.fetch.bind(window));

const STEPS = [
  ['#import', 'Import the bank statement'],
  ['#papers', 'See the papers'],
  ['#trace/4', `Trace P${BUSINESS.traceAmount}`],
  ['#export', 'Export and verify'],
];

function Tour() {
  return (
    <aside className="dm-tour" aria-label="Guided tour">
      <p className="dm-who"><b>{BUSINESS.name}</b>, {BUSINESS.place}. April 2026. Runs entirely in your browser; reload to start over. <a href="../">About MEAAT</a></p>
      <ol>
        {STEPS.map(([href, label]) => <li key={href}><a href={href}>{label}</a></li>)}
      </ol>
    </aside>
  );
}

createRoot(document.getElementById('client-root')).render(
  <>
    <Tour />
    <ClientApp
      brand="MEAAT demo"
      startTab="import"
      workspaceHref={null}
      options={{
        sampleCsv,
        sampleName: BUSINESS.csvName,
        defaultCounter: BUSINESS.counterAccount,
        from: BUSINESS.period.from,
        to: BUSINESS.period.to,
        verify: verifyExport,
      }}
    />
  </>,
);
