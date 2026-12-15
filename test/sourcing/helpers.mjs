import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIX = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', 'sourcing', 'fixtures');
export const fixture = (name) => readFileSync(join(FIX, name));
export const fixtureJson = (name) => JSON.parse(readFileSync(join(FIX, name), 'utf8'));
export function loadFixtureStage(sourceFile) {
  return sourceFile({
    fileName: 'bank-statement.csv',
    bytes: fixture('bank-statement.csv'),
    mapping: fixtureJson('mapping.bank.json'),
    chart: fixtureJson('chart.json'),
    slots: fixtureJson('slots.json'),
  });
}
