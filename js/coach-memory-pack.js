/**
 * Pack mémoire factuelle — builder pur (ADR 0019 / CONSO-87).
 * Seam testé ici ; l’Edge charge les lignes puis appelle la même logique (miroir Deno).
 */
import { countCoachConsoOnLocalDay } from './coach-days.js';
import { addCalendarDays, formatLocalDate } from './coach-settings.js';

const PRESETS = new Set([7, 30, 90]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SPAN_DAYS = 90;

/**
 * @typedef {'zero_confirme'|'conso'|'sans_saisie'} DayState
 * @typedef {{ localDate: string, count: number, state: DayState }} MemoryDay
 * @typedef {{
 *   substance: 'cigarette'|'verre',
 *   timezone: string,
 *   from: string,
 *   to: string,
 *   total: number,
 *   days: MemoryDay[],
 *   cadre: {
 *     mode: 'reduction'|'arret',
 *     objectifPlafondSemaine?: number,
 *     pendingObjectifPlafond?: number,
 *     debutAbstinence?: number,
 *   },
 * }} MemoryPack
 */

/**
 * @param {string} from
 * @param {string} to
 * @returns {number} inclusive day count
 */
function inclusiveDayCount(from, to) {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((b - a) / 86_400_000) + 1;
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {string[]}
 */
export function enumerateLocalDates(from, to) {
  /** @type {string[]} */
  const out = [];
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    cur = addCalendarDays(cur, 1);
  }
  return out;
}

/**
 * @param {unknown} raw
 * @returns {{ ok: true, value: { period?: 7|30|90, from?: string, to?: string } } | { ok: false, error: string }}
 */
export function parseMemoryRequest(raw) {
  if (raw == null || typeof raw !== 'object') {
    return { ok: false, error: 'body_required' };
  }
  const b = /** @type {Record<string, unknown>} */ (raw);
  const hasFrom = b.from != null || b.fromDate != null;
  const hasTo = b.to != null || b.toDate != null;
  if (hasFrom || hasTo) {
    const from = String(b.from ?? b.fromDate ?? '').trim();
    const to = String(b.to ?? b.toDate ?? '').trim();
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return { ok: false, error: 'period_invalid' };
    }
    return { ok: true, value: { from, to } };
  }
  const periodRaw = b.period ?? b.days;
  const period = Number(periodRaw);
  if (!PRESETS.has(period)) {
    return { ok: false, error: 'period_invalid' };
  }
  return { ok: true, value: { period: /** @type {7|30|90} */ (period) } };
}

/**
 * @param {{ period?: 7|30|90, from?: string, to?: string }} request
 * @param {string} timeZone
 * @param {number} [now]
 * @returns {{ ok: true, value: { from: string, to: string, dayCount: number } } | { ok: false, error: string }}
 */
export function resolveMemoryPeriod(request, timeZone, now = Date.now()) {
  const tz = timeZone && String(timeZone).trim() ? String(timeZone) : 'UTC';
  let from;
  let to;
  if (request.from && request.to) {
    from = request.from;
    to = request.to;
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return { ok: false, error: 'period_invalid' };
    }
    if (from > to) return { ok: false, error: 'period_invalid' };
  } else if (request.period && PRESETS.has(request.period)) {
    to = formatLocalDate(now, tz);
    from = addCalendarDays(to, -(request.period - 1));
  } else {
    return { ok: false, error: 'period_invalid' };
  }
  const dayCount = inclusiveDayCount(from, to);
  if (dayCount < 1) return { ok: false, error: 'period_invalid' };
  if (dayCount > MAX_SPAN_DAYS) return { ok: false, error: 'period_too_long' };
  return { ok: true, value: { from, to, dayCount } };
}

/**
 * @param {object} input
 * @param {import('./coach-profile.js').CoachProfile | null | undefined} input.profile
 * @param {{ type?: string, ts: number }[]} input.events
 * @param {{ substance?: string, localDate: string }[]} input.zeroDays
 * @param {{ period?: 7|30|90, from?: string, to?: string } | unknown} input.request
 * @param {number} [input.now]
 * @returns {{ ok: true, pack: MemoryPack } | { ok: false, error: string }}
 */
export function buildMemoryPack(input) {
  const profile = input.profile;
  if (!profile) return { ok: false, error: 'profile_required' };

  const parsed =
    input.request &&
    typeof input.request === 'object' &&
    ('period' in /** @type {object} */ (input.request) ||
      'from' in /** @type {object} */ (input.request) ||
      'to' in /** @type {object} */ (input.request))
      ? { ok: true, value: /** @type {{ period?: 7|30|90, from?: string, to?: string }} */ (input.request) }
      : parseMemoryRequest(input.request);
  if (!parsed.ok) return parsed;

  const tz = profile.timezone && String(profile.timezone).trim()
    ? String(profile.timezone)
    : 'UTC';
  const substance = profile.substance === 'verre' ? 'verre' : 'cigarette';
  const period = resolveMemoryPeriod(parsed.value, tz, input.now);
  if (!period.ok) return period;

  const { from, to } = period.value;
  const dates = enumerateLocalDates(from, to);
  const zeroSet = new Set(
    (input.zeroDays || [])
      .filter((z) => (z.substance === 'verre' ? 'verre' : 'cigarette') === substance)
      .map((z) => z.localDate),
  );

  /** @type {MemoryDay[]} */
  const days = [];
  let total = 0;
  for (const localDate of dates) {
    const count = countCoachConsoOnLocalDay(
      input.events || [],
      substance,
      tz,
      localDate,
    );
    total += count;
    /** @type {DayState} */
    let state = 'sans_saisie';
    if (count > 0) state = 'conso';
    else if (zeroSet.has(localDate)) state = 'zero_confirme';
    days.push({ localDate, count, state });
  }

  const mode = profile.mode === 'arret' ? 'arret' : 'reduction';
  /** @type {MemoryPack['cadre']} */
  const cadre = { mode };
  if (mode === 'arret') {
    if (typeof profile.debutAbstinence === 'number') {
      cadre.debutAbstinence = profile.debutAbstinence;
    }
  } else {
    if (typeof profile.objectifPlafondSemaine === 'number') {
      cadre.objectifPlafondSemaine = profile.objectifPlafondSemaine;
    }
    if (typeof profile.pendingObjectifPlafond === 'number') {
      cadre.pendingObjectifPlafond = profile.pendingObjectifPlafond;
    }
  }

  return {
    ok: true,
    pack: {
      substance,
      timezone: tz,
      from,
      to,
      total,
      days,
      cadre,
    },
  };
}
