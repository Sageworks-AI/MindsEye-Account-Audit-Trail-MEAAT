// GET /api/trace?seq=N[&line=I] | ?amount=1250.50|amountMinor=125050
//                [&from=YYYY-MM-DD&to=YYYY-MM-DD][&follow=links|account]
// Follow an amount through the ledger: both sides of every entry it touches,
// its reversals and its business references, with the engine's trail checks.
// Read-only (see server/routes/lib/trace.mjs).
import { jsonResponse, jsonError } from '../errors.mjs';
import { isValidDate } from '../../core/time.mjs';
import { parseAmount } from './lib/csv.mjs';
import { trace } from './lib/trace.mjs';

export function getTrace(req, res, ctx) {
  const q = new URL(req.url, 'http://localhost').searchParams;
  const opts = {};
  if (q.has('seq')) {
    opts.seq = Number(q.get('seq'));
    if (!Number.isSafeInteger(opts.seq) || opts.seq < 1) return jsonError(res, 400, 'BAD_TRACE', 'seq must be a positive integer');
  }
  if (q.has('line')) {
    opts.line = Number(q.get('line'));
    if (!Number.isSafeInteger(opts.line) || opts.line < 0) return jsonError(res, 400, 'BAD_TRACE', 'line must be 0 or more');
  }
  if (q.has('amountMinor')) {
    if (!/^\d+$/.test(q.get('amountMinor'))) return jsonError(res, 400, 'BAD_TRACE', 'amountMinor must be a whole number of minor units');
    opts.amountMinor = Number(q.get('amountMinor'));
  } else if (q.has('amount')) {
    const v = parseAmount(q.get('amount'), ctx.ledger.currency.exponent);
    if (v === null || v <= 0) return jsonError(res, 400, 'BAD_TRACE', 'amount must be a positive amount such as 1250.50');
    opts.amountMinor = v;
  }
  for (const k of ['from', 'to']) {
    if (q.has(k)) {
      if (!isValidDate(q.get(k))) return jsonError(res, 400, 'BAD_TRACE', `${k} must be YYYY-MM-DD`);
      opts[k] = q.get(k);
    }
  }
  const follow = q.get('follow') || 'links';
  if (follow !== 'links' && follow !== 'account') return jsonError(res, 400, 'BAD_TRACE', 'follow must be links or account');
  opts.follow = follow === 'account' ? 'account' : undefined;
  try {
    return jsonResponse(res, 200, trace(ctx.ledger, opts));
  } catch (e) {
    return jsonError(res, 400, 'BAD_TRACE', e.message);
  }
}
