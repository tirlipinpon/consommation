/** Phrases du bilan 7 jours et petits pas. Aucun accès au DOM. */

const TRACK = {
  cigarette: { one: 'cigarette', many: 'cigarettes', none: 'Aucune cigarette' },
  verre: { one: 'verre', many: 'verres', none: 'Aucun verre' },
};

const DAY_WORDS = ['', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept'];

/** @param {Date} d */
export function startOfLocalDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** @param {Date} d @param {number} n */
export function addLocalDays(d, n) {
  const next = startOfLocalDay(d);
  next.setDate(next.getDate() + n);
  return next;
}

/** @param {Date} day */
export function dayKey(day) {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/** @param {string} key */
export function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Fenêtres locales autour d’aujourd’hui.
 * current : aujourd’hui et les 6 jours d’avant.
 * previous : les 7 jours encore avant.
 * complete : les 7 jours finis, sans aujourd’hui.
 * @param {Date} now
 */
export function rollingWindows(now) {
  const today = startOfLocalDay(now);
  return {
    current: { start: addLocalDays(today, -6), end: today },
    previous: { start: addLocalDays(today, -13), end: addLocalDays(today, -7) },
    complete: { start: addLocalDays(today, -7), end: addLocalDays(today, -1) },
  };
}

/**
 * @param {Date} fromDate
 */
export function goalSpan(fromDate) {
  const start = startOfLocalDay(fromDate);
  const end = addLocalDays(start, 6);
  return { startDay: dayKey(start), endDay: dayKey(end) };
}

/**
 * @param {{ endDay: string }} goal
 * @param {Date} now
 */
export function isGoalOpen(goal, now) {
  return dayKey(startOfLocalDay(now)) <= goal.endDay;
}

/**
 * @param {{ ts: number, type: string }[]} events
 * @param {'cigarette'|'verre'} track
 * @param {Date} start
 * @param {Date} end inclusive
 */
export function eventsIn(events, track, start, end) {
  const from = startOfLocalDay(start).getTime();
  const to = addLocalDays(end, 1).getTime();
  return events.filter((e) => e.type === track && e.ts >= from && e.ts < to);
}

/**
 * @param {number} current
 * @param {number} previous
 * @returns {number|null}
 */
export function percentChange(current, previous) {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** @param {number} pct */
function formatSignedPercent(pct) {
  const sign = pct > 0 ? '+' : pct < 0 ? '−' : '';
  return `${sign}${Math.abs(pct)} %`;
}

/**
 * @param {number} current
 * @param {number} previous
 * @param {'cigarette'|'verre'} track
 */
export function trendSentence(current, previous, track) {
  const head = current === 0 ? TRACK[track].none : unitCount(current, track);
  const pct = percentChange(current, previous);
  const pctPart = pct == null ? '' : ` (${formatSignedPercent(pct)})`;
  return `${head} ces 7 derniers jours, contre ${previous} les 7 jours précédents${pctPart}.`;
}

/**
 * @param {{ ts: number }[]} events already limited to one piste and one fenêtre
 * @param {{ minCount?: number, minDays?: number, minShare?: number }} [opts]
 */
export function densestWindow(events, opts = {}) {
  const minCount = opts.minCount ?? 3;
  const minDays = opts.minDays ?? 2;
  const minShare = opts.minShare ?? 0.25;
  const total = events.length;
  if (total < minCount) return null;

  /** @type {{ from: number, to: number, count: number, days: number, total: number }|null} */
  let best = null;
  for (let from = 0; from <= 21; from++) {
    const to = from + 3;
    const hits = events.filter((e) => {
      const h = new Date(e.ts).getHours();
      return h >= from && h < to;
    });
    const hours = hits.map((e) => new Date(e.ts).getHours());
    const days = new Set(hits.map((e) => dayKey(new Date(e.ts)))).size;
    const span = hours.length ? Math.max(...hours) - Math.min(...hours) : 99;
    const candidate = { from, to, count: hits.length, days, total, span };
    if (preferWindow(candidate, best)) best = candidate;
  }

  if (!best || best.count < minCount || best.days < minDays) return null;
  if (best.count / total < minShare) return null;
  const { span: _span, ...peak } = best;
  return peak;
}

/**
 * Plus de prises, puis plus de jours, puis le bloc le plus serré,
 * puis le début le plus tardif pour ne pas compter des heures vides devant.
 * @param {{ count: number, days: number, span: number, from: number }} candidate
 * @param {{ count: number, days: number, span: number, from: number }|null} best
 */
function preferWindow(candidate, best) {
  if (!best) return true;
  if (candidate.count !== best.count) return candidate.count > best.count;
  if (candidate.days !== best.days) return candidate.days > best.days;
  if (candidate.span !== best.span) return candidate.span < best.span;
  return candidate.from > best.from;
}

/** @param {number} hour */
export function hourLabel(hour) {
  return `${hour} h`;
}

/**
 * @param {{ count: number, total: number, from: number, to: number }} peak
 * @param {'cigarette'|'verre'} track
 */
export function momentSentence(peak, track) {
  const noun = peak.count > 1 ? TRACK[track].many : TRACK[track].one;
  const verb =
    track === 'verre'
      ? peak.count > 1
        ? 'ont été enregistrés'
        : 'a été enregistré'
      : peak.count > 1
        ? 'ont été enregistrées'
        : 'a été enregistrée';
  return `${peak.count} de tes ${peak.total} ${noun} ${verb} entre ${hourLabel(peak.from)} et ${hourLabel(peak.to)}.`;
}

/**
 * Assez de passé pour proposer un pas : la première saisie tombe
 * au plus tard le premier des 7 jours complets.
 * @param {{ ts: number, type: string }[]} events
 * @param {'cigarette'|'verre'} track
 * @param {Date} now
 */
export function historyReady(events, track, now) {
  const rows = events.filter((e) => e.type === track);
  if (!rows.length) return false;
  const first = startOfLocalDay(new Date(Math.min(...rows.map((e) => e.ts))));
  return first.getTime() <= rollingWindows(now).complete.start.getTime();
}

/** @param {number} n @param {'cigarette'|'verre'} track */
export function unitCount(n, track) {
  const noun = n > 1 ? TRACK[track].many : TRACK[track].one;
  return `${n} ${noun}`;
}

/** @param {number} days */
export function dayWord(days) {
  return DAY_WORDS[days] || String(days);
}

/** @param {number} minute */
export function formatMinute(minute) {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

/**
 * @param {'cigarette'|'verre'} track
 * @param {number} days
 * @param {number} minutes
 */
export function delaySentence(track, days, minutes) {
  const word = dayWord(days);
  const jour = days > 1 ? 'jours' : 'jour';
  const first = track === 'verre' ? 'mon premier verre' : 'ma première cigarette';
  const minWord = minutes > 1 ? 'minutes' : 'minute';
  return `${word} ${jour} cette semaine, je décale ${first} de ${minutes} ${minWord}.`;
}

/** @param {'cigarette'|'verre'} track @param {number} max */
export function capSentence(track, max) {
  return `Cette semaine, je vise ${unitCount(max, track)} maximum.`;
}

/**
 * @param {'cigarette'|'verre'} track
 * @param {number} max
 * @param {number} from
 * @param {number} to
 */
export function momentGoalSentence(track, max, from, to) {
  return `Cette semaine, je vise au plus ${unitCount(max, track)} entre ${hourLabel(from)} et ${hourLabel(to)}.`;
}

/** @param {'cigarette'|'verre'} track @param {number} total */
export function baselineSentence(track, total) {
  if (total <= 0) return 'Rien sur les 7 jours complets.';
  const avg = (total / 7).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  return `Sur les 7 jours complets : ${unitCount(total, track)}, soit ${avg} par jour.`;
}

/** @param {string} startDay @param {string} endDay */
export function formatDaySpan(startDay, endDay) {
  const a = keyToDate(startDay);
  const b = keyToDate(endDay);
  const month = { month: 'long' };
  const full = { day: 'numeric', month: 'long' };
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return `Du ${a.getDate()} au ${b.getDate()} ${b.toLocaleDateString('fr-FR', month)}.`;
  }
  return `Du ${a.toLocaleDateString('fr-FR', full)} au ${b.toLocaleDateString('fr-FR', full)}.`;
}

/**
 * @param {{ ts: number }[]} events
 * @returns {Map<string, number>}
 */
function firstMinuteByDay(events) {
  /** @type {Map<string, number>} */
  const map = new Map();
  for (const event of events) {
    const date = new Date(event.ts);
    const key = dayKey(date);
    const minute = date.getHours() * 60 + date.getMinutes();
    const prev = map.get(key);
    if (prev == null || minute < prev) map.set(key, minute);
  }
  return map;
}

/** @param {number[]} values */
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * @param {{ ts: number, type: string }[]} events
 * @param {'cigarette'|'verre'} track
 * @param {Date} now
 */
export function proposeGoals(events, track, now) {
  if (!historyReady(events, track, now)) {
    return { ready: false, baselineTotal: 0, proposals: [] };
  }

  const { complete } = rollingWindows(now);
  const rows = eventsIn(events, track, complete.start, complete.end);
  const total = rows.length;
  /** @type {object[]} */
  const proposals = [];

  if (total >= 1) {
    const step = Math.max(1, Math.round(total * 0.1));
    const max = total - step;
    if (max < total) {
      proposals.push({ kind: 'cap', max, baselineTotal: total });
    }
  }

  const firsts = firstMinuteByDay(rows);
  if (firsts.size >= 3) {
    proposals.push({
      kind: 'delay-first',
      days: 3,
      minutes: 30,
      baselineFirstMinute: median([...firsts.values()]),
    });
  }

  const peak = densestWindow(rows, { minCount: 3, minDays: 3, minShare: 0.3 });
  if (peak) {
    const step = Math.max(1, Math.round(peak.count * 0.2));
    const max = peak.count - step;
    if (max < peak.count) {
      proposals.push({
        kind: 'moment-cap',
        max,
        fromHour: peak.from,
        toHour: peak.to,
        baselineCount: peak.count,
      });
    }
  }

  return { ready: true, baselineTotal: total, proposals };
}

/**
 * @param {object} goal
 * @param {{ ts: number, type: string }[]} events
 * @param {Date} now
 */
export function progressLine(goal, events, now) {
  const today = startOfLocalDay(now);
  const start = keyToDate(goal.startDay);
  const end = keyToDate(goal.endDay);
  const closed = dayKey(today) > goal.endDay;
  const until = closed ? end : today;
  const rows = eventsIn(events, goal.track, start, until);
  const lead = closed ? 'Semaine close' : 'Cette semaine';
  const counted = unitCount(rows.length, goal.track);

  if (goal.kind === 'observe') {
    const label = closed ? 'Semaine d’observation close' : 'Semaine d’observation';
    return `${label} : ${counted}.`;
  }

  if (goal.kind === 'custom') {
    return `${lead} : ${counted}. Objectif : ${String(goal.text || '').trim()}`;
  }

  if (goal.kind === 'cap') {
    return `${lead} : ${counted}, objectif ${goal.max}.`;
  }

  if (goal.kind === 'moment-cap') {
    const inSlot = rows.filter((event) => {
      const hour = new Date(event.ts).getHours();
      return hour >= goal.fromHour && hour < goal.toHour;
    });
    return `${lead} : ${unitCount(inSlot.length, goal.track)} entre ${hourLabel(goal.fromHour)} et ${hourLabel(goal.toHour)}, objectif ${goal.max}.`;
  }

  if (goal.kind === 'delay-first') {
    const firsts = firstMinuteByDay(rows);
    let hit = 0;
    if (goal.baselineFirstMinute != null) {
      const threshold = goal.baselineFirstMinute + goal.minutes;
      for (const minute of firsts.values()) {
        if (minute >= threshold) hit += 1;
      }
    }
    const jour = hit > 1 ? 'jours' : 'jour';
    const first = goal.track === 'verre' ? 'le premier verre' : 'la première cigarette';
    const minWord = goal.minutes > 1 ? 'minutes' : 'minute';
    const when =
      goal.baselineFirstMinute == null ? '' : ` que ${formatMinute(goal.baselineFirstMinute)}`;
    return `${lead} : ${hit} ${jour} sur ${goal.days}, ${first} est au moins ${goal.minutes} ${minWord} plus tard${when}.`;
  }

  return '';
}
