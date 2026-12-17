// User-set slots. A slot picks lines by tag and date range and groups them
// into buckets of one grain. A line goes into every slot it matches. Lines
// with anything unknown go to the Unplaced group and never into a slot.
import { isValidDate } from '../core/time.mjs';
import { TAGS } from './lines.mjs';

export const MAX_SLOTS = 7;
export const GRAINS = Object.freeze(['day', 'week', 'month', 'quarter', 'year']);

export function validateSlots(input) {
  const list = Array.isArray(input) ? input : input && input.slots;
  if (!Array.isArray(list)) throw new Error('slots must be an array or { slots: [...] }');
  if (list.length > MAX_SLOTS) throw new Error(`at most ${MAX_SLOTS} slots (got ${list.length})`);
  const ids = new Set();
  return Object.freeze(list.map((s, i) => {
    const where = `slots[${i}]`;
    if (!s || typeof s.id !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(s.id)) throw new Error(`${where}.id must be a lowercase slug`);
    if (ids.has(s.id)) throw new Error(`${where}.id "${s.id}" is used twice`);
    ids.add(s.id);
    if (!Array.isArray(s.tags) || s.tags.length === 0) throw new Error(`${where}.tags must list at least one tag`);
    for (const t of s.tags) if (!TAGS.includes(t)) throw new Error(`${where}.tags: "${t}" is not one of ${TAGS.join(', ')}`);
    if (!GRAINS.includes(s.grain)) throw new Error(`${where}.grain must be one of ${GRAINS.join(', ')}`);
    for (const k of ['from', 'to']) if (!isValidDate(s[k])) throw new Error(`${where}.${k} must be YYYY-MM-DD`);
    if (s.from > s.to) throw new Error(`${where}: from is after to`);
    return Object.freeze({ id: s.id, name: String(s.name || s.id), tags: Object.freeze([...s.tags]), grain: s.grain, from: s.from, to: s.to });
  }));
}

// ISO 8601 week: weeks start Monday; week 1 holds the year's first Thursday.
export function isoWeek(date) {
  const [y, m, d] = date.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Monday = 0
  const thursday = new Date(t + (3 - dow) * 86400000);
  const wy = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(wy, 0, 1)) / (7 * 86400000));
  return `${wy}-W${String(week).padStart(2, '0')}`;
}

export function bucketKey(date, grain) {
  switch (grain) {
    case 'day': return date;
    case 'week': return isoWeek(date);
    case 'month': return date.slice(0, 7);
    case 'quarter': return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
    case 'year': return date.slice(0, 4);
    default: throw new Error(`unknown grain ${grain}`);
  }
}

export function compareLines(a, b) {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? -1 : 1;
  }
  if (a.timeLabel.pick !== b.timeLabel.pick) return a.timeLabel.pick - b.timeLabel.pick;
  return a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0;
}

export function placeLines(lines, slotsInput) {
  const slots = validateSlots(slotsInput);
  const sorted = [...lines].sort(compareLines);
  const unplaced = sorted.filter((l) => l.unknown.length > 0);
  const known = sorted.filter((l) => l.unknown.length === 0);
  const placedIds = new Set();
  const outSlots = slots.map((s) => {
    const buckets = new Map();
    for (const l of known) {
      if (!s.tags.includes(l.tag) || l.date < s.from || l.date > s.to) continue;
      placedIds.add(l.lineId);
      const key = bucketKey(l.date, s.grain);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(l.lineId);
    }
    const byId = new Map(known.map((l) => [l.lineId, l]));
    return {
      id: s.id, name: s.name, tags: s.tags, grain: s.grain, from: s.from, to: s.to,
      buckets: [...buckets.keys()].sort().map((key) => {
        const ids = buckets.get(key);
        return { key, lineIds: ids, subtotalMinor: ids.reduce((acc, id) => acc + byId.get(id).amountMinor, 0) };
      }),
    };
  });
  return {
    slots: outSlots,
    unplaced: unplaced.map((l) => l.lineId),
    outsideSlots: known.filter((l) => !placedIds.has(l.lineId)).map((l) => l.lineId),
  };
}
