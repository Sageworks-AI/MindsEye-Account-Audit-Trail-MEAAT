// Browser stand-ins for node:fs and node:url, which client/export/verify.mjs
// imports for its command-line mode only. In the demo that mode never runs
// (process.argv is empty), so these only need to exist.
export function readFileSync() { throw new Error('no file system in the browser demo'); }
export function fileURLToPath(u) { return String(u); }
export default { readFileSync, fileURLToPath };
