// Money for the user door: text <-> integer minor units, no floats.
// Accepts 250, 250.5, 250.50, 1,250.50 and an optional leading P.
export function toMinor(text, exponent = 2) {
  const t = String(text ?? '').trim().replace(/^P\s*/i, '');
  const frac = exponent > 0 ? `(?:\\.(\\d{1,${exponent}}))?` : '';
  const m = new RegExp(`^(\\d{1,3}(?:,\\d{3})+|\\d+)${frac}$`).exec(t);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, '') + (m[2] || '').padEnd(exponent, '0'));
  return Number.isSafeInteger(v) ? v : null;
}

export function formatMinor(minor, { symbol = 'P', exponent = 2 } = {}) {
  if (minor === null || minor === undefined) return '';
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const f = 10 ** exponent;
  const whole = String(Math.floor(abs / f)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = exponent ? `.${String(abs % f).padStart(exponent, '0')}` : '';
  return `${neg ? '-' : ''}${symbol}${whole}${cents}`;
}
