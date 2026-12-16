// Renders desktop/build/cpp-report.json (written by desktop/build.ps1 and
// copied into the app at package time). One row per native target.
(function () {
  'use strict';

  function statusOf(t) {
    if (!t || t.attempted === false) return { text: 'Not attempted', cls: 'na' };
    if (!t.built) return { text: 'Did not build', cls: 'bad' };
    if (t.parity === 'ok') return { text: 'Built and parity OK', cls: 'ok' };
    if (t.parity === 'n/a') return { text: 'Built', cls: 'ok' };
    return { text: 'Built, parity failed', cls: 'bad' };
  }
  window.__cppStatusOf = statusOf;

  function cell(tag, text, cls) {
    var n = document.createElement(tag);
    n.textContent = text == null ? '' : String(text);
    if (cls) n.className = cls;
    return n;
  }

  function render(report) {
    var out = document.getElementById('out');
    out.textContent = '';
    if (!report || report.missing) {
      out.appendChild(cell('p', (report && report.error) || 'No C++ report was found. Run desktop\\build.ps1 to build the app; it tries the C++ build and writes the report.'));
      if (report && report.path) out.appendChild(cell('p', 'Looked for: ' + report.path, 'muted'));
      return;
    }
    var meta = cell('p', 'Compiler: ' + (report.compiler || 'unknown') + '    Generated: ' + (report.generatedAt || 'unknown') + (report.note ? '    ' + report.note : ''), 'muted');
    out.appendChild(meta);
    var table = document.createElement('table');
    var head = document.createElement('tr');
    ['Target', 'Status', 'Configured', 'Built', 'Tests passed', 'Tests failed', 'Parity'].forEach(function (h) { head.appendChild(cell('th', h)); });
    table.appendChild(head);
    var errors = [];
    (report.targets || []).forEach(function (t) {
      var s = statusOf(t);
      var tr = document.createElement('tr');
      tr.appendChild(cell('td', t.name));
      tr.appendChild(cell('td', s.text, s.cls));
      tr.appendChild(cell('td', t.configured ? 'yes' : 'no'));
      tr.appendChild(cell('td', t.built ? 'yes' : 'no'));
      tr.appendChild(cell('td', t.testsPassed == null ? '-' : t.testsPassed));
      tr.appendChild(cell('td', t.testsFailed == null ? '-' : t.testsFailed));
      tr.appendChild(cell('td', t.parity || '-'));
      table.appendChild(tr);
      if (t.error) errors.push(t);
    });
    out.appendChild(table);
    errors.forEach(function (t) {
      out.appendChild(cell('div', t.name + ' error (first 40 lines):', 'muted'));
      out.appendChild(cell('pre', t.error));
    });
  }

  if (window.meaat && typeof window.meaat.getCppReport === 'function') {
    window.meaat.getCppReport().then(render, function (e) { render({ missing: true, error: String(e) }); });
  } else {
    render({ missing: true, error: 'This page runs inside the MEAAT app.' });
  }
  window.__renderCppReport = render;
})();
