/**
 * Justifications pour Proposition IA (CONSO-90 / ADR 0025).
 * Faits structurés depuis Situations similaires ; phrase assemblée côté client.
 */

const VERDICT_RANK = {
  aide: 3,
  un_peu: 2,
  pas_aujourdhui: 1,
};

const MONTHS_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const SIMILAR_STATUSES = new Set(['ok', 'empty', 'opt_in_off', 'skipped']);

/**
 * @typedef {{
 *   actionId: string,
 *   essaiLocalDate?: string | null,
 *   envieLocalDate?: string | null,
 *   retour?: string | null,
 *   envieHour?: number | null,
 *   score?: number,
 * }} JustificationFacts
 *
 * @typedef {{
 *   actionId?: string | null,
 *   verdict?: string | null,
 *   essaiLocalDate?: string | null,
 *   envieLocalDate?: string | null,
 *   envieHour?: number | null,
 *   hour?: number | null,
 *   verdicts?: string[] | null,
 *   score?: number,
 * }} SituationLike
 */

/**
 * @param {string | null | undefined} iso
 * @returns {string | null}
 */
function formatLocalDateFr(iso) {
  const s = String(iso || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const day = Number(m[3]);
  const monthIdx = Number(m[2]) - 1;
  if (!day || monthIdx < 0 || monthIdx > 11) return null;
  return `Le ${day} ${MONTHS_FR[monthIdx]}`;
}

/**
 * @param {string | null | undefined} verdict
 */
function retourPhrase(verdict) {
  const v = String(verdict || '');
  if (v === 'aide') return 't’a aidé';
  if (v === 'un_peu') return 't’a un peu aidé';
  if (v === 'pas_aujourdhui') return 'ne t’a pas aidé ce jour-là';
  return null;
}

/**
 * Une situation retenue par actionId proposé (meilleur retour, puis score).
 * @param {string[]} proposedIds
 * @param {SituationLike[]} situations
 * @returns {JustificationFacts[]}
 */
export function selectJustificationFacts(proposedIds, situations) {
  const wanted = new Set((proposedIds || []).map(String).filter(Boolean));
  /** @type {Map<string, JustificationFacts & { _rank: number, _score: number }>} */
  const best = new Map();

  for (const s of situations || []) {
    const actionId = s?.actionId != null ? String(s.actionId) : '';
    if (!actionId || !wanted.has(actionId)) continue;
    const retour = s.verdict != null && String(s.verdict) ? String(s.verdict) : null;
    if (!retour || !VERDICT_RANK[retour]) continue;
    const rank = VERDICT_RANK[retour];
    const score = Number(s.score) || 0;
    const prev = best.get(actionId);
    if (
      !prev ||
      rank > prev._rank ||
      (rank === prev._rank && score > prev._score)
    ) {
      best.set(actionId, {
        actionId,
        essaiLocalDate: s.essaiLocalDate || null,
        envieLocalDate: s.envieLocalDate || null,
        retour,
        score,
        _rank: rank,
        _score: score,
      });
    }
  }

  const order = (proposedIds || []).map(String);
  const out = [];
  for (const id of order) {
    const hit = best.get(id);
    if (!hit) continue;
    out.push({
      actionId: hit.actionId,
      essaiLocalDate: hit.essaiLocalDate || null,
      envieLocalDate: hit.envieLocalDate || null,
      retour: hit.retour || null,
    });
  }
  return out;
}

/**
 * Partie du Jour local. Heure locale 0–23.
 * @param {unknown} hour
 * @returns {'matin'|'après-midi'|'soir'|'nuit'|null}
 */
export function creneauOfHour(hour) {
  const h = Number(hour);
  if (!Number.isInteger(h) || h < 0 || h > 23) return null;
  if (h >= 5 && h < 11) return 'matin';
  if (h >= 11 && h < 17) return 'après-midi';
  if (h >= 17 && h < 22) return 'soir';
  return 'nuit';
}

/**
 * @param {SituationLike | null | undefined} situation
 * @returns {number | null}
 */
function situationHour(situation) {
  const raw = situation?.envieHour ?? situation?.hour;
  const h = Number(raw);
  if (!Number.isInteger(h) || h < 0 || h > 23) return null;
  return h;
}

/**
 * @param {SituationLike[]} situations
 */
function situationEvents(situations) {
  /** @type {Array<{ actionId: string, verdict: string, hour: number | null, date: string, score: number, order: number, essaiLocalDate: string | null, envieLocalDate: string | null }>} */
  const events = [];
  for (const s of situations || []) {
    const actionId = s?.actionId != null ? String(s.actionId) : '';
    if (!actionId) continue;
    const verdicts =
      Array.isArray(s.verdicts) && s.verdicts.length
        ? s.verdicts.map((v) => String(v))
        : s.verdict
          ? [String(s.verdict)]
          : [];
    const hour = situationHour(s);
    const date = String(s.essaiLocalDate || s.envieLocalDate || '');
    verdicts.forEach((verdict, order) => {
      if (!VERDICT_RANK[verdict]) return;
      events.push({
        actionId,
        verdict,
        hour,
        date,
        score: Number(s.score) || 0,
        order,
        essaiLocalDate: s.essaiLocalDate || null,
        envieLocalDate: s.envieLocalDate || null,
      });
    });
  }
  events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const ha = a.hour == null ? -1 : a.hour;
    const hb = b.hour == null ? -1 : b.hour;
    if (ha !== hb) return ha - hb;
    return a.order - b.order;
  });
  return events;
}

/**
 * @param {string} actionId
 * @param {ReturnType<typeof situationEvents>} events
 * @param {string | null} nowCreneau
 */
function actionKind(actionId, events, nowCreneau) {
  const mine = events.filter((e) => e.actionId === actionId);
  const same = mine.filter(
    (e) => nowCreneau && creneauOfHour(e.hour) === nowCreneau,
  );
  if (same.length) {
    const last = same[same.length - 1].verdict;
    const hadAide = same.some((e) => e.verdict === 'aide');
    if (hadAide && last === 'un_peu') return 'faiblit';
    if (last === 'aide') return 'claire';
    if (last === 'pas_aujourdhui') return 'pas';
    if (last === 'un_peu') return 'faible';
  }
  if (mine.some((e) => creneauOfHour(e.hour) && creneauOfHour(e.hour) !== nowCreneau)) {
    return 'autre';
  }
  return 'aucun';
}

/**
 * @param {ReturnType<typeof situationEvents>[number]} event
 * @returns {JustificationFacts}
 */
function factFromEvent(event) {
  return {
    actionId: event.actionId,
    essaiLocalDate: event.essaiLocalDate,
    envieLocalDate: event.envieLocalDate,
    retour: event.verdict,
    envieHour: event.hour,
  };
}

/**
 * @param {string} actionId
 * @param {string} kind
 * @param {ReturnType<typeof situationEvents>} events
 * @param {string | null} nowCreneau
 * @returns {JustificationFacts | null}
 */
function displayFact(actionId, kind, events, nowCreneau) {
  const mine = events.filter((e) => e.actionId === actionId);
  const same = mine.filter(
    (e) => nowCreneau && creneauOfHour(e.hour) === nowCreneau,
  );
  if (kind === 'claire') {
    const aides = same
      .filter((e) => e.verdict === 'aide')
      .sort((a, b) => b.score - a.score || (a.date < b.date ? 1 : -1));
    return aides[0] ? factFromEvent(aides[0]) : null;
  }
  if (kind === 'faiblit' || kind === 'faible') {
    const ups = same.filter((e) => e.verdict === 'un_peu');
    return ups.length ? factFromEvent(ups[ups.length - 1]) : null;
  }
  if (kind === 'pas') {
    const bad = same.filter((e) => e.verdict === 'pas_aujourdhui');
    return bad.length ? factFromEvent(bad[bad.length - 1]) : null;
  }
  if (kind === 'autre') {
    const aides = mine
      .filter((e) => e.verdict === 'aide')
      .sort((a, b) => b.score - a.score || (a.date < b.date ? 1 : -1));
    return aides[0] ? factFromEvent(aides[0]) : null;
  }
  return null;
}

/**
 * Remet en tête l’aide claire du même Créneau. Ne change pas les souvenirs.
 * @param {{
 *   nowHour: number | null,
 *   situations?: SituationLike[],
 *   modelIds?: string[],
 *   allowedIds?: string[],
 *   max?: number,
 *   lieu?: 'chez_toi' | 'dehors' | 'passe' | null,
 * }} input
 * @returns {{ ids: string[], justifications: JustificationFacts[], ask: boolean }}
 */
export function orderProposeFromSituations(input) {
  const nowCreneau = creneauOfHour(input?.nowHour);
  const events = situationEvents(input?.situations || []);
  const allowed = new Set((input?.allowedIds || []).map(String).filter(Boolean));
  const max = Number.isInteger(input?.max) && input.max > 0 ? input.max : 3;

  /** @type {Map<string, { score: number, date: string }>} */
  const claire = new Map();
  for (const event of events) {
    if (actionKind(event.actionId, events, nowCreneau) !== 'claire') continue;
    if (event.verdict !== 'aide') continue;
    if (creneauOfHour(event.hour) !== nowCreneau) continue;
    const prev = claire.get(event.actionId);
    if (
      !prev ||
      event.score > prev.score ||
      (event.score === prev.score && event.date > prev.date)
    ) {
      claire.set(event.actionId, { score: event.score, date: event.date });
    }
  }
  const head =
    [...claire.entries()].sort(
      (a, b) => b[1].score - a[1].score || (a[1].date < b[1].date ? 1 : -1),
    )[0]?.[0] || null;

  const homeIds = new Set(['tea', 'cold_water']);
  const outsideIds = new Set(['walk_10', 'fresh_air']);
  const bestExcept = (excluded) => {
    let bestId = null;
    let bestScore = -Infinity;
    let bestDate = '';
    for (const [actionId, meta] of claire) {
      if (excluded.has(actionId)) continue;
      if (
        !bestId ||
        meta.score > bestScore ||
        (meta.score === bestScore && meta.date > bestDate)
      ) {
        bestId = actionId;
        bestScore = meta.score;
        bestDate = meta.date;
      }
    }
    return bestId;
  };
  const homeHead = bestExcept(outsideIds);
  const outsideHead = bestExcept(homeIds);
  const ask = Boolean(homeHead && outsideHead && homeHead !== outsideHead);
  let chosen = head;
  if (ask && input?.lieu === 'chez_toi' && homeHead && allowed.has(homeHead)) {
    chosen = homeHead;
  } else if (ask && input?.lieu === 'dehors' && outsideHead && allowed.has(outsideHead)) {
    chosen = outsideHead;
  }

  /** @type {string[]} */
  const ids = [];
  if (chosen && allowed.has(chosen)) ids.push(chosen);
  for (const raw of input?.modelIds || []) {
    const id = String(raw);
    if (!id || ids.includes(id) || !allowed.has(id)) continue;
    ids.push(id);
  }
  const ineligible = (id) =>
    ['pas', 'faiblit', 'autre', 'faible'].includes(
      actionKind(id, events, nowCreneau),
    );
  if (!chosen) {
    let guard = ids.length;
    while (
      guard-- > 0 &&
      ids.length > 1 &&
      ineligible(ids[0]) &&
      ids.some((id) => !ineligible(id))
    ) {
      const first = ids.shift();
      if (first) ids.push(first);
    }
  }

  const kept = ids.slice(0, max);
  /** @type {JustificationFacts[]} */
  const justifications = [];
  for (const id of kept) {
    const fact = displayFact(id, actionKind(id, events, nowCreneau), events, nowCreneau);
    if (fact) justifications.push(fact);
  }
  return { ids: kept, justifications, ask };
}

/**
 * @param {JustificationFacts} facts
 * @param {(actionId: string) => string} resolveLabel
 * @returns {string | null}
 */
export function formatJustificationPhrase(facts, resolveLabel) {
  if (!facts || typeof resolveLabel !== 'function') return null;
  const retour = retourPhrase(facts.retour);
  if (!retour) return null;
  const label = String(resolveLabel(String(facts.actionId || '')) || '').trim();
  if (!label) return null;
  const datePart =
    formatLocalDateFr(facts.essaiLocalDate) ||
    formatLocalDateFr(facts.envieLocalDate);
  const hour = Number(facts.envieHour);
  const hourOk = Number.isInteger(hour) && hour >= 0 && hour <= 23;
  const when =
    datePart && hourOk ? `${datePart} à ${hour} h` : datePart;
  if (when) return `${when}, ${label} ${retour}.`;
  return `${label} ${retour}.`;
}

/**
 * @param {unknown} raw
 * @returns {{
 *   similarStatus: 'ok' | 'empty' | 'opt_in_off' | 'skipped',
 *   justifications: JustificationFacts[],
 * }}
 */
export function parseProposeJustificationsPayload(raw) {
  if (!raw || typeof raw !== 'object') {
    return { similarStatus: 'skipped', justifications: [] };
  }
  const b = /** @type {Record<string, unknown>} */ (raw);
  const statusRaw = String(b.similar_status ?? b.similarStatus ?? 'skipped');
  const similarStatus = SIMILAR_STATUSES.has(statusRaw)
    ? /** @type {'ok' | 'empty' | 'opt_in_off' | 'skipped'} */ (statusRaw)
    : 'skipped';

  const list = Array.isArray(b.justifications) ? b.justifications : [];
  /** @type {JustificationFacts[]} */
  const justifications = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const row = /** @type {Record<string, unknown>} */ (item);
    const actionId = String(row.action_id ?? row.actionId ?? '').trim();
    if (!actionId) continue;
    const retourRaw = row.retour ?? row.verdict;
    const hourRaw = row.envie_hour ?? row.envieHour;
    const hour = Number(hourRaw);
    /** @type {JustificationFacts} */
    const fact = {
      actionId,
      essaiLocalDate:
        row.essai_local_date != null || row.essaiLocalDate != null
          ? String(row.essai_local_date ?? row.essaiLocalDate ?? '') || null
          : null,
      envieLocalDate:
        row.envie_local_date != null || row.envieLocalDate != null
          ? String(row.envie_local_date ?? row.envieLocalDate ?? '') || null
          : null,
      retour:
        retourRaw != null && String(retourRaw)
          ? String(retourRaw)
          : null,
    };
    if (Number.isInteger(hour) && hour >= 0 && hour <= 23) fact.envieHour = hour;
    justifications.push(fact);
  }
  return { similarStatus, justifications };
}
