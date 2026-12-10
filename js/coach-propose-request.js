/**
 * Validation du résumé whitelist pour coach-propose.
 */

const SUBSTANCES = new Set(['cigarette', 'verre']);

/**
 * @param {unknown} raw
 * @returns {{
 *   ok: true,
 *   value: {
 *     substance: 'cigarette'|'verre',
 *     mode?: string,
 *     consoHabituelleJour?: number,
 *     objectifSemaine?: number,
 *     debutAbstinence?: number,
 *     conso7jConfirmes?: number,
 *     texteEnvieValide: string,
 *     idsCatalogueAutorises: string[],
 *     idsListePerso: string[],
 *     timezone: string,
 *     localDate: string,
 *   }
 * } | { ok: false, error: string }}
 */
export function parseProposeSummary(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'body_required' };
  }
  const b = /** @type {Record<string, unknown>} */ (raw);

  const substance = String(b.substance || '');
  if (!SUBSTANCES.has(substance)) {
    return { ok: false, error: 'substance_invalid' };
  }

  const timezone = String(b.timezone || '').trim();
  if (!timezone) return { ok: false, error: 'timezone_required' };

  const localDate = String(b.local_date || b.localDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    return { ok: false, error: 'local_date_invalid' };
  }

  const texte = String(b.texte_envie_valide || b.texteEnvieValide || '').trim();
  if (!texte) return { ok: false, error: 'texte_envie_valide_required' };

  const idsCatalogueAutorises = asStringArray(
    b.ids_catalogue_autorises ?? b.idsCatalogueAutorises,
  );
  if (!idsCatalogueAutorises.length) {
    return { ok: false, error: 'ids_catalogue_autorises_required' };
  }

  /** @type {any} */
  const value = {
    substance,
    texteEnvieValide: texte,
    idsCatalogueAutorises,
    idsListePerso: asStringArray(b.ids_liste_perso ?? b.idsListePerso),
    timezone,
    localDate,
  };

  if (b.mode != null) value.mode = String(b.mode);
  if (b.conso_habituelle_jour != null || b.consoHabituelleJour != null) {
    value.consoHabituelleJour = Number(b.conso_habituelle_jour ?? b.consoHabituelleJour);
  }
  if (b.objectif_semaine != null || b.objectifSemaine != null) {
    value.objectifSemaine = Number(b.objectif_semaine ?? b.objectifSemaine);
  }
  if (b.debut_abstinence != null || b.debutAbstinence != null) {
    value.debutAbstinence = Number(b.debut_abstinence ?? b.debutAbstinence);
  }
  if (b.conso_7j_confirmes != null || b.conso7jConfirmes != null) {
    value.conso7jConfirmes = Number(b.conso_7j_confirmes ?? b.conso7jConfirmes);
  }

  return { ok: true, value };
}

/** @param {unknown} v */
function asStringArray(v) {
  if (!Array.isArray(v)) return [];
  return v.map(String).filter(Boolean);
}
