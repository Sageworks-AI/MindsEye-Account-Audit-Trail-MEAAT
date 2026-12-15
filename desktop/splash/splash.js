// MEAAT boot sequence. Order and timing (ms):
//   1. black 400
//   2. SAGEWORKS AI logo: fade in 600, hold 1800, fade out 500
//   3. credits card: fade in 600, hold 2200, fade out 500
//   4. MEAAT logo: fade in 600, hold 2000, then the main window takes over
// Any key or click skips. With reduced motion each card shows for 1200 ms
// without fades. A missing image shows its file name as text on black.
// Test hook: splash.html?fast=1 divides every wait by 100 and records the
// cards shown in window.__splashLog.
(function () {
  'use strict';

  var CREDITS = ['PEACE THABIWA AND GIFT THABIWA', 'SAGEWORKS AI MINDSEYE DIVISION PRESENTS'];
  var SEQUENCE = [
    { card: 'black', hold: 400 },
    { card: 'sageworks', fadeIn: 600, hold: 1800, fadeOut: 500 },
    { card: 'credits', fadeIn: 600, hold: 2200, fadeOut: 500 },
    { card: 'meaat', fadeIn: 600, hold: 2000, fadeOut: 0 },
  ];
  var REDUCED_HOLD = 1200;

  var params = new URLSearchParams(location.search);
  var scale = params.get('fast') === '1' ? 0.01 : 1;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var log = [];
  window.__splashLog = log;
  window.__splashSequence = SEQUENCE;
  window.__splashCredits = CREDITS;

  var finished = false;
  var failed = false;
  var timer = null;

  function bridge() { return window.meaat && typeof window.meaat.skipSplash === 'function' ? window.meaat : null; }
  function wait(ms) { return new Promise(function (r) { timer = setTimeout(r, Math.round(ms * scale)); }); }
  function el(name) { return document.querySelector('[data-card="' + name + '"]'); }

  // Missing logo: show its file name as text instead; never fail.
  Array.prototype.forEach.call(document.querySelectorAll('img[data-fallback]'), function (img) {
    function fallback() {
      if (img.dataset.failed) return;
      img.dataset.failed = '1';
      var span = document.createElement('div');
      span.className = 'fallback';
      span.textContent = img.dataset.fallback;
      img.replaceWith(span);
    }
    img.addEventListener('error', fallback);
    if (img.complete && img.naturalWidth === 0) fallback();
  });

  function show(card, fadeMs) {
    var node = el(card);
    if (!node) return;
    node.style.transitionDuration = (reduced ? 0 : Math.round(fadeMs * scale)) + 'ms';
    node.classList.add('shown');
    void node.offsetWidth; // start the transition from opacity 0
    node.classList.add('visible');
    log.push({ card: card, text: node.textContent.replace(/\s+/g, ' ').trim() });
  }
  function hide(card, fadeMs) {
    var node = el(card);
    if (!node) return Promise.resolve();
    node.style.transitionDuration = (reduced ? 0 : Math.round(fadeMs * scale)) + 'ms';
    node.classList.remove('visible');
    return wait(reduced ? 0 : fadeMs).then(function () { node.classList.remove('shown'); });
  }

  function finish() {
    if (finished || failed) return;
    finished = true;
    clearTimeout(timer);
    log.push({ card: 'done' });
    var b = bridge();
    if (b) b.skipSplash();
  }

  function run() {
    var p = Promise.resolve();
    SEQUENCE.forEach(function (step) {
      p = p.then(function () {
        if (finished || failed) return;
        if (step.card === 'black') return wait(step.hold);
        show(step.card, step.fadeIn);
        return wait(reduced ? REDUCED_HOLD : step.fadeIn + step.hold).then(function () {
          if (finished || failed || !step.fadeOut) return;
          return hide(step.card, step.fadeOut);
        });
      });
    });
    return p.then(finish);
  }

  // Called by the main process if the embedded server fails to start.
  window.showError = function (message) {
    failed = true;
    clearTimeout(timer);
    Array.prototype.forEach.call(document.querySelectorAll('.card'), function (c) { c.classList.remove('shown', 'visible'); });
    document.getElementById('error-text').textContent = String(message);
    var node = el('error');
    node.style.transitionDuration = '0ms';
    node.classList.add('shown', 'visible');
    log.push({ card: 'error', text: String(message) });
  };

  window.addEventListener('keydown', finish);
  window.addEventListener('mousedown', function (e) {
    if (failed) return; // let the error card's buttons work
    if (e.target && e.target.closest && e.target.closest('a')) return;
    finish();
  });

  run();
})();
