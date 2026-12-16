// The user door: pages for people who are not accountants. Mounted at
// /client/ as its own page, next to the existing workspace at /.
import React, { useEffect, useState } from 'react';
import EntryFlow from './EntryFlow.jsx';
import TraceView from './TraceView.jsx';

const TABS = [
  { id: 'record', label: 'Record', render: () => <EntryFlow /> },
  { id: 'trace', label: 'Trace', render: (hash) => <TraceView key={hash} /> },
];

function tabFromHash() {
  const h = (window.location.hash || '').replace(/^#/, '').split('/')[0];
  return TABS.some((t) => t.id === h) ? h : 'record';
}

export default function ClientApp() {
  const [tab, setTab] = useState(tabFromHash());
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => { setTab(tabFromHash()); setHash(window.location.hash); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const current = TABS.find((t) => t.id === tab) || TABS[0];
  return (
    <div className="cl-app">
      <header className="cl-top">
        <span className="cl-brand">MEAAT</span>
        <nav aria-label="Client pages">
          {TABS.map((t) => (
            <a key={t.id} href={`#${t.id}`} className={t.id === current.id ? 'cl-on' : ''} aria-current={t.id === current.id ? 'page' : undefined}>{t.label}</a>
          ))}
          <a href="/">Workspace</a>
        </nav>
      </header>
      <main>{current.render(hash)}</main>
    </div>
  );
}
