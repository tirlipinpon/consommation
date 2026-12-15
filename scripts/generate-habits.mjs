/**
 * Six mois de cigarettes et de verres, rythme hebdo avec creux, congés et imprévus.
 * Graine fixe : le même calendrier à chaque exécution.
 *
 *   node scripts/generate-habits.mjs
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SEED = 0x5eed6a15;
const HOLIDAYS = new Set(['2026-07-14', '2026-08-15', '2026-11-01', '2026-11-11']);
const FROM = new Date(2026, 5, 6);
const TO = new Date(2026, 11, 6);
const MORNING_CUTOFF = new Date(2026, 11, 6, 11, 0, 0, 0).getTime();

/**
 * @param {number} seed
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {Date} day
 */
export function dayKey(day) {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/**
 * @param {string} key
 */
function dayRng(key) {
  let h = SEED;
  for (let i = 0; i < key.length; i += 1) {
    h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  }
  return mulberry32(h);
}

/**
 * @param {Date} day
 * @param {() => number} rng
 */
function classify(day, rng) {
  const dow = day.getDay();
  const key = dayKey(day);
  const holiday = HOLIDAYS.has(key);
  const vacation = key >= '2026-08-01' && key <= '2026-08-16';
  const quiet = !holiday && !vacation && rng() < 0.06;
  const surprise = !quiet && !holiday && !vacation && dow >= 1 && dow <= 5 && rng() < 0.07;
  const sundaySocial = dow === 0 && !quiet && rng() < 0.3;
  const vacationLight = vacation && !holiday && rng() < 0.35;

  let smoke = 'heavy';
  if (quiet) smoke = 'quiet';
  else if ((dow === 1 || dow === 4) && !holiday && !vacation && !surprise) smoke = 'light';
  else if (holiday || dow === 6 || (vacation && !vacationLight)) smoke = 'dayoff';

  let drink = 'none';
  if (!quiet && (holiday || dow === 6 || (vacation && !vacationLight))) drink = 'saturday';
  else if (!quiet && dow === 5) drink = 'friday';
  else if (!quiet && (dow === 4 || vacationLight)) drink = 'thursday';
  else if (!quiet && surprise) drink = rng() < 0.5 ? 'early' : 'late';
  else if (!quiet && sundaySocial) drink = 'social';

  return { dow, holiday, vacation, vacationLight, quiet, surprise, sundaySocial, smoke, drink };
}

/**
 * @param {Date} day
 * @param {number} minutes
 * @param {() => number} rng
 */
function at(day, minutes, rng) {
  const jitter = Math.round((rng() - 0.5) * 36);
  let total = minutes + jitter;
  if (total < 6 * 60) total = 6 * 60;
  if (total > 23 * 60 + 50) total = 23 * 60 + 50;
  const h = Math.floor(total / 60);
  const m = total % 60;
  const s = Math.floor(rng() * 40);
  const ms = Math.floor(rng() * 900);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, s, ms).getTime();
}

/**
 * @param {Date} day
 * @param {number} capMs
 */
export function buildDay(day, capMs) {
  const rng = dayRng(dayKey(day));
  const kind = classify(day, rng);
  /** @type {{ ts: number, type: 'cigarette' | 'verre', origin: 'demo', iso: string }[]} */
  const events = [];
  /** @type {Set<string>} */
  const seen = new Set();

  /**
   * @param {'cigarette' | 'verre'} type
   * @param {number} minutes
   */
  function push(type, minutes) {
    let ts = at(day, minutes, rng);
    if (ts > capMs) return;
    let key = `${type}|${ts}`;
    while (seen.has(key)) {
      ts += 60_000;
      if (ts > capMs) return;
      key = `${type}|${ts}`;
    }
    seen.add(key);
    events.push({
      ts,
      type,
      origin: 'demo',
      iso: new Date(ts).toISOString(),
    });
  }

  if (kind.smoke === 'quiet') {
    const slots = [8 * 60, 12 * 60 + 30, 20 * 60];
    const n = rng() < 0.55 ? 2 : 1;
    for (let i = 0; i < n; i += 1) {
      const idx = Math.floor(rng() * slots.length);
      push('cigarette', slots.splice(idx, 1)[0]);
    }
  } else if (kind.smoke === 'light') {
    const slots = [8 * 60, 12 * 60 + 30, 20 * 60];
    if (rng() < 0.22) slots.splice(Math.floor(rng() * slots.length), 1);
    if (rng() < 0.18) slots.push(slots[Math.floor(rng() * slots.length)] + 28);
    for (const slot of slots) push('cigarette', slot);
  } else {
    const morning = kind.smoke === 'dayoff' ? 4 : rng() < 0.45 ? 4 : 3;
    let t = 7 * 60 + 20 + Math.floor(rng() * 30);
    for (let i = 0; i < morning; i += 1) {
      push('cigarette', t);
      t += 35 + Math.floor(rng() * (kind.smoke === 'dayoff' ? 20 : 28));
    }
    const end =
      kind.smoke === 'dayoff'
        ? 22 * 60 + 10 + Math.floor(rng() * 40)
        : 21 * 60 + 15 + Math.floor(rng() * 75);
    const gapMin = kind.smoke === 'dayoff' ? 55 : 70;
    const gapSpan = kind.smoke === 'dayoff' ? 20 : 40;
    while (t + gapMin < end) {
      t += gapMin + Math.floor(rng() * gapSpan);
      if (t < end) push('cigarette', t);
    }
  }

  if (kind.surprise) {
    push('cigarette', 18 * 60 + 15);
    if (rng() < 0.7) push('cigarette', 21 * 60 + 5);
  }

  if (kind.drink === 'saturday') {
    let t = 12 * 60 + Math.floor(rng() * 20);
    const afternoonEnd = 19 * 60 + Math.floor(rng() * 30);
    while (t < afternoonEnd) {
      push('verre', t);
      t += 50 + Math.floor(rng() * 25);
    }
    const cluster = 3 + Math.floor(rng() * 3);
    let evening = 20 * 60 + Math.floor(rng() * 25);
    for (let i = 0; i < cluster; i += 1) {
      push('verre', evening);
      evening += 25 + Math.floor(rng() * 20);
    }
  } else if (kind.drink === 'friday') {
    let t = 16 * 60 + Math.floor(rng() * 12);
    const end = 23 * 60 + Math.floor(rng() * 35);
    while (t < end) {
      push('verre', t);
      t += 40 + Math.floor(rng() * 18);
    }
    if (kind.surprise) push('verre', 22 * 60 + 40);
  } else if (kind.drink === 'thursday' || kind.drink === 'social' || kind.drink === 'early') {
    const start = kind.drink === 'early' ? 16 * 60 + 10 : 16 * 60 + Math.floor(rng() * 18);
    let t = start;
    const end =
      kind.drink === 'social'
        ? 22 * 60 + Math.floor(rng() * 40)
        : 22 * 60 + 25 + Math.floor(rng() * 70);
    const step = kind.drink === 'early' ? 55 : 50;
    while (t < end) {
      push('verre', t);
      t += step + Math.floor(rng() * 30);
    }
    if (kind.surprise && kind.drink === 'thursday') {
      push('verre', 21 * 60 + 20);
      push('verre', 22 * 60 + 15);
    }
  } else if (kind.drink === 'late') {
    let t = 18 * 60 + Math.floor(rng() * 20);
    const end = 23 * 60 + Math.floor(rng() * 20);
    while (t < end) {
      push('verre', t);
      t += 45 + Math.floor(rng() * 20);
    }
  }

  events.sort((a, b) => a.ts - b.ts);
  return { kind, events };
}

/**
 * @param {{ now?: number }} [opts]
 */
export function buildHabits(opts = {}) {
  const now = opts.now ?? Date.now();
  const capMs = Math.min(MORNING_CUTOFF, now);
  /** @type {ReturnType<typeof buildDay>['events']} */
  const smokes = [];
  const cursor = new Date(FROM.getFullYear(), FROM.getMonth(), FROM.getDate());
  const end = new Date(TO.getFullYear(), TO.getMonth(), TO.getDate());
  while (cursor <= end) {
    smokes.push(...buildDay(cursor, capMs).events);
    cursor.setDate(cursor.getDate() + 1);
  }
  return {
    exportedAt: new Date(now).toISOString(),
    count: smokes.length,
    smokes,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const payload = buildHabits();
  const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'demo-6mois.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(payload));
  const cigs = payload.smokes.filter((e) => e.type === 'cigarette').length;
  const verres = payload.smokes.length - cigs;
  console.log(`${file} · ${payload.count} événements · ${cigs} cigarettes · ${verres} verres`);
}
