// Loads documents.json and metrics.json from disk and validates them with
// ./schema.mjs. Node only (reads files); the browser imports the JSON
// directly and calls validateDocuments from ./schema.mjs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateDocuments, validateMetrics } from './schema.mjs';

export { validateDocuments, validateMetrics, PAPER_DIMS, SHAPE_CLASSES } from './schema.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

export function loadDocuments() {
  const raw = JSON.parse(readFileSync(join(HERE, 'documents.json'), 'utf8'));
  return validateDocuments(raw);
}

export function loadMetrics() {
  const raw = JSON.parse(readFileSync(join(HERE, 'metrics.json'), 'utf8'));
  return validateMetrics(raw);
}
