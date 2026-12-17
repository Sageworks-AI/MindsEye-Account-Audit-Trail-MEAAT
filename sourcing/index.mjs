// Account sourcing: read an accounting file, write down every amount with
// its time label and tag, sort the lines into user-set slots. Pure
// functions except writeStage; nothing here touches the journal.
import { readerFor } from './readers/index.mjs';
import { sourceLines } from './lines.mjs';
import { buildStage } from './staging.mjs';

export { parseAmount, parseDate } from './parse.mjs';
export { TAGS, sourceLines, sha256, validateMapping, validateChart } from './lines.mjs';
export { validateSlots, placeLines, bucketKey, isoWeek, MAX_SLOTS } from './slots.mjs';
export { buildStage, addManualLine, writeStage, stableStringify } from './staging.mjs';
export { reportJson, reportMarkdown } from './report.mjs';

// bytes: Buffer or string of the file as read from disk.
export function sourceFile({ fileName, bytes, mapping, chart = null, slots }) {
  const reader = readerFor(fileName);
  const raw = reader.read(typeof bytes === 'string' ? bytes : bytes.toString('utf8'), {});
  const sourced = sourceLines({ fileName, bytes, raw, mapping, chart });
  return buildStage({ fileName, sourced, slots });
}
