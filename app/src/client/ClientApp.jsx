// The user door: pages for people who are not accountants. Mounted at
// /client/ as its own page, next to the existing workspace at /.
import React, { useEffect, useState } from 'react';
import EntryFlow from './EntryFlow.jsx';
import TraceView from './TraceView.jsx';
import ImportView from './ImportView.jsx';
import CardsView from './CardsView.jsx';
import ExportView from './ExportView.jsx';

// `options` lets a host (the in-browser demo) preload a sample file and
// period, and pass the offline verifier to the export page.
const TABS = [
  { id: 'import', label: 'Import', render: (hash, o) => <ImportView sampleCsv={o.sampleCsv} sampleName={o.sampleName} defaultCounter={o.defaultCounter} /> },
  { id: 'record', label: 'Record', render: () => <EntryFlow /> },
  { id: 'papers', label: 'Papers', render: (hash, o) => <CardsView defaultFrom={o.from} defaultTo={o.to} /> },
  { id: 'trace', label: 'Trace', render: (hash) => <TraceView key={hash} /> },
  { id: 'export', label: 'Export', render: (hash, o) => <ExportView verify={o.verify} /> },
];

function tabFromHash() {
  const h = (window.location.hash || '').replace(/^#/, '').split('/')[0];
  return TABS.some((t) => t.id === h) ? h : null;
}

export default function ClientApp({ options = {}, startTab = 'record', workspaceHref = '/', brand = 'MEAAT' }) {
  const [tab, setTab] = useState(tabFromHash() || startTab);
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => { setTab(tabFromHash() || startTab); setHash(window.location.hash); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const current = TABS.find((t) => t.id === tab) || TABS[0];
  return (
    <div className="cl-app">
      <header className="cl-top">
        <span className="cl-brand">{brand}</span>
        <nav aria-label="Client pages">
          {TABS.map((t) => (
            <a key={t.id} href={`#${t.id}`} className={t.id === current.id ? 'cl-on' : ''} aria-current={t.id === current.id ? 'page' : undefined}>{t.label}</a>
          ))}
          {workspaceHref && <a href={workspaceHref}>Workspace</a>}
        </nav>
      </header>
      <main>{current.render(hash, options)}</main>
    </div>
  );
}
