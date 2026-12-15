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
 *   score?: number,
 * }} JustificationFacts
 *
 * @typedef {{
 *   actionId?: string | null,
 *   verdict?: string | null,
 *   essaiLocalDate?: string | null,
 *   envieLocalDate?: string | null,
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
  if (datePart) return `${datePart}, ${label} ${retour}.`;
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
    justifications.push({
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
    });
  }
  return { similarStatus, justifications };
}
