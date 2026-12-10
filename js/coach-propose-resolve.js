/**
 * Résolution des IDs à afficher après Envie validée (Edge ou catalogue local).
 * ADR 0008 : sans Compte / erreur → catalogue, jamais d’IDs inventés hors liste.
 */
import { CATALOGUE_IDS, filterProposeIds } from './coach-catalogue.js';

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
  return body;
}

/**
 * @param {{
 *   hasAuth: boolean,
 *   requestPropose?: (body: Record<string, unknown>, key: string) => Promise<{ status: number, body: any }>,
 *   summary: Parameters<typeof buildProposeRequestBody>[0],
 *   idempotencyKey: string,
 *   max?: number,
 * }} opts
 * @returns {Promise<{ source: 'edge'|'catalogue', ids: string[], error: string|null }>}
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
    return { source: 'catalogue', ids: localIds, error: null };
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
      return { source: 'edge', ids, error: null };
    }
    const err =
      (res.body && (res.body.error || res.body.message)) ||
      `http_${res.status}`;
    return {
      source: 'catalogue',
      ids: localIds,
      error: String(err),
    };
  } catch {
    return { source: 'catalogue', ids: localIds, error: 'network' };
  }
}
