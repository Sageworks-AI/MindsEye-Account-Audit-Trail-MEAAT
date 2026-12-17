// Strict cell parsers. Anything that does not match exactly returns null,
// and the caller marks that field unknown. Nothing is guessed.
import { isValidDate } from '../core/time.mjs';

const DATE_FORMATS = Object.freeze({
  'YYYY-MM-DD': /^(\d{4})-(\d{2})-(\d{2})$/,
  'DD/MM/YYYY': /^(\d{2})\/(\d{2})\/(\d{4})$/,
  'MM/DD/YYYY': /^(\d{2})\/(\d{2})\/(\d{4})$/,
});

export function parseDate(cell, format = 'YYYY-MM-DD') {
  const re = DATE_FORMATS[format];
  if (!re) throw new Error(`unknown date format "${format}" (use ${Object.keys(DATE_FORMATS).join(', ')})`);
  const m = re.exec(String(cell ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = format === 'YYYY-MM-DD' ? [m[1], m[2], m[3]]
    : format === 'DD/MM/YYYY' ? [m[3], m[2], m[1]] : [m[3], m[1], m[2]];
  const iso = `${y}-${mo}-${d}`;
  return isValidDate(iso) ? iso : null;
}

// Money: optional minus, digits with optional comma thousands groups, an
// optional decimal part of at most `exponent` digits; or the same wrapped in
// parentheses for a negative. '1,234.50' -> 123450, '(80.00)' -> -8000.
// Currency symbols, spaces inside the number, or a trailing minus are not
// recognised: they return null.
export function parseAmount(cell, exponent = 2) {
  let s = String(cell ?? '').trim();
  if (s === '') return null;
  let negative = false;
  const paren = /^\((.*)\)$/.exec(s);
  if (paren) { negative = true; s = paren[1]; }
  if (s.startsWith('-')) {
    if (negative) return null;
    negative = true; s = s.slice(1);
  }
  const fracPart = exponent > 0 ? `(?:\\.(\\d{1,${exponent}}))?` : '';
  const m = new RegExp(`^(\\d{1,3}(?:,\\d{3})+|\\d+)${fracPart}$`).exec(s);
  if (!m) return null;
  const whole = m[1].replace(/,/g, '');
  const frac = (m[2] || '').padEnd(exponent, '0');
  const value = Number(`${whole}${frac}`);
  if (!Number.isSafeInteger(value)) return null;
  return negative ? -value : value;
}
