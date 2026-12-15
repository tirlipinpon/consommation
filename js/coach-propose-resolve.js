/**
 * Résolution des IDs à afficher après Envie validée (Edge, catalogue, ou rejeu quota).
 * ADR 0008 / 0009 : jamais d’IDs inventés hors catalogue ∪ perso.
 * ADR 0025 : Justifications + similarStatus.
 */
import { CATALOGUE_IDS, filterProposeIds } from './coach-catalogue.js';
import { parseProposeJustificationsPayload } from './coach-propose-justifications.js';

/**
 * Corps HTTP snake_case pour coach-propose.
 * @param {{
 *   substance: string,
 *   timezone: string,
 *   localDate: string,
 *   texteEnvieValide: string,
 *   idsCatalogueAutorises?: string[],
 *   idsListePerso?: string[],
 *   mode?: string,
 *   consoHabituelleJour?: number,
 *   objectifSemaine?: number,
 *   debutAbstinence?: number,
 *   conso7jConfirmes?: number,
 *   excludeSourceId?: string,
 * }} s
 */
export function buildProposeRequestBody(s) {
  /** @type {Record<string, unknown>} */
  const body = {
    substance: s.substance,
    timezone: s.timezone,
    local_date: s.localDate,
    texte_envie_valide: s.texteEnvieValide,
    ids_catalogue_autorises: s.idsCatalogueAutorises || CATALOGUE_IDS,
    ids_liste_perso: s.idsListePerso || [],
  };
  if (s.mode != null) body.mode = s.mode;
  if (s.consoHabituelleJour != null) body.conso_habituelle_jour = s.consoHabituelleJour;
  if (s.objectifSemaine != null) body.objectif_semaine = s.objectifSemaine;
  if (s.debutAbstinence != null) body.debut_abstinence = s.debutAbstinence;
  if (s.conso7jConfirmes != null) body.conso_7j_confirmes = s.conso7jConfirmes;
  if (s.excludeSourceId) body.exclude_source_id = String(s.excludeSourceId);
  return body;
}

/**
 * @param {{
 *   candidates?: string[],
 *   allowedCatalogueIds?: string[],
 *   persoIds?: string[],
 *   max?: number,
 * }} opts
 */
function filterReplayIds(opts) {
  return filterProposeIds({
    candidates: opts.candidates || [],
    allowedCatalogueIds: opts.allowedCatalogueIds || CATALOGUE_IDS,
    persoIds: opts.persoIds || [],
    max: opts.max ?? 3,
  });
}

/**
 * @param {{
 *   hasAuth: boolean,
 *   requestPropose?: (body: Record<string, unknown>, key: string) => Promise<{ status: number, body: any }>,
 *   summary: Parameters<typeof buildProposeRequestBody>[0],
 *   idempotencyKey: string,
 *   max?: number,
 *   quotaKnownExhausted?: boolean,
 *   lastEdgeIds?: string[],
 *   lastEdgeJustifications?: import('./coach-propose-justifications.js').JustificationFacts[],
 *   onQuotaExhausted?: () => void,
 * }} opts
 * @returns {Promise<{
 *   source: 'edge'|'catalogue'|'quota_replay',
 *   ids: string[],
 *   error: string|null,
 *   justifications: import('./coach-propose-justifications.js').JustificationFacts[],
 *   similarStatus: 'ok'|'empty'|'opt_in_off'|'skipped',
 *   askLieu: boolean,
 *   lieuSituations: import('./coach-propose-justifications.js').SituationLike[],
 * }>}
 */
export async function resolveDisplayProposeIds(opts) {
  const max = opts.max ?? 3;
  const allowed = opts.summary.idsCatalogueAutorises || CATALOGUE_IDS;
  const perso = opts.summary.idsListePerso || [];
  const localIds = filterProposeIds({
    candidates: allowed,
    allowedCatalogueIds: allowed,
    persoIds: perso,
    max,
  });

  if (!opts.hasAuth || typeof opts.requestPropose !== 'function') {
    return {
      source: 'catalogue',
      ids: localIds,
      error: null,
      justifications: [],
      similarStatus: 'skipped',
      askLieu: false,
      lieuSituations: [],
    };
  }

  if (opts.quotaKnownExhausted) {
    return {
      source: 'quota_replay',
      ids: filterReplayIds({
        candidates: opts.lastEdgeIds || [],
        allowedCatalogueIds: allowed,
        persoIds: perso,
        max,
      }),
      error: 'quota_exhausted',
      justifications: [...(opts.lastEdgeJustifications || [])],
      similarStatus: 'skipped',
      askLieu: false,
      lieuSituations: [],
    };
  }

  try {
    const body = buildProposeRequestBody(opts.summary);
    const res = await opts.requestPropose(body, opts.idempotencyKey);
    if (res.status === 200 && Array.isArray(res.body?.ids)) {
      const ids = filterProposeIds({
        candidates: res.body.ids,
        allowedCatalogueIds: allowed,
        persoIds: perso,
        max,
      });
      const parsed = parseProposeJustificationsPayload(res.body);
      const justifications = parsed.justifications.filter((j) =>
        ids.includes(j.actionId),
      );
      return {
        source: 'edge',
        ids,
        error: null,
        justifications,
        similarStatus: parsed.similarStatus,
        askLieu: res.body.ask_lieu === true,
        lieuSituations: mapLieuSituations(res.body.lieu_situations),
      };
    }
    const err =
      (res.body && (res.body.error || res.body.message)) ||
      `http_${res.status}`;
    if (res.status === 429 || String(err) === 'quota_exhausted') {
      if (typeof opts.onQuotaExhausted === 'function') opts.onQuotaExhausted();
      return {
        source: 'quota_replay',
        ids: filterReplayIds({
          candidates: opts.lastEdgeIds || [],
          allowedCatalogueIds: allowed,
          persoIds: perso,
          max,
        }),
        error: 'quota_exhausted',
        justifications: [...(opts.lastEdgeJustifications || [])],
        similarStatus: 'skipped',
        askLieu: false,
        lieuSituations: [],
      };
    }
    return {
      source: 'catalogue',
      ids: localIds,
      error: String(err),
      justifications: [],
      similarStatus: 'skipped',
      askLieu: false,
      lieuSituations: [],
    };
  } catch {
    return {
      source: 'catalogue',
      ids: localIds,
      error: 'network',
      justifications: [],
      similarStatus: 'skipped',
      askLieu: false,
      lieuSituations: [],
    };
  }
}

/**
 * @param {unknown} raw
 * @returns {import('./coach-propose-justifications.js').SituationLike[]}
 */
export function mapLieuSituations(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((row) => {
    const s = row && typeof row === 'object' ? row : {};
    const hour = Number(s.envie_hour ?? s.envieHour);
    return {
      actionId: s.action_id != null ? String(s.action_id) : s.actionId != null ? String(s.actionId) : null,
      verdict: s.verdict != null ? String(s.verdict) : null,
      verdicts: Array.isArray(s.verdicts) ? s.verdicts.map(String) : null,
      score: Number(s.score) || 0,
      essaiLocalDate: s.essai_local_date != null ? String(s.essai_local_date) : s.essaiLocalDate || null,
      envieLocalDate: s.envie_local_date != null ? String(s.envie_local_date) : s.envieLocalDate || null,
      envieHour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null,
    };
  });
}

/**
 * Dernière Proposition IA edge du Jour local (ou heuristique ≤3 IDs).
 * @param {Array<{ source?: string, localDate?: string, substance?: string, catalogueIds?: string[], persoIds?: string[], justifications?: unknown[], similarStatus?: string, updatedAt?: number }>} propositions
 * @param {{ localDate: string, substance?: string }} opts
 * @returns {{ ids: string[], justifications: import('./coach-propose-justifications.js').JustificationFacts[], similarStatus: 'ok'|'empty'|'opt_in_off'|'skipped', proposition: object }|null}
 */
export function findLatestEdgeProposition(propositions, opts) {
  if (!Array.isArray(propositions) || !propositions.length) return null;
  const day = opts.localDate;
  const substance = opts.substance;
  const ranked = [...propositions]
    .filter((p) => {
      if (substance && p.substance && p.substance !== substance) return false;
      if (p.source === 'edge') {
        return !p.localDate || p.localDate === day;
      }
      if (p.source && p.source !== 'edge') return false;
      // Heuristique pré-CONSO-31 : courte liste ≠ catalogue complet
      const ids = [...(p.catalogueIds || []), ...(p.persoIds || [])];
      return ids.length >= 1 && ids.length <= 3;
    })
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const hit = ranked[0];
  if (!hit) return null;
  const ids = [...(hit.catalogueIds || []), ...(hit.persoIds || [])];
  const parsed = parseProposeJustificationsPayload({
    justifications: hit.justifications || [],
    similar_status: hit.similarStatus || 'skipped',
  });
  return {
    ids,
    justifications: parsed.justifications,
    similarStatus: parsed.similarStatus,
    proposition: hit,
  };
}
