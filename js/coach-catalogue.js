/**
 * Catalogue Coach + filtre Proposition IA (IDs only).
 * Source de vérité côté app / Edge (même liste versionnée).
 */

export const CATALOGUE_VERSION = '2026-03-10.v2';

/**
 * @typedef {{ id: string, label: string, dureeMinutes?: number }} CatalogueAction
 */

/** @type {CatalogueAction[]} */
export const CATALOGUE = [
  { id: 'walk_10', label: 'Marcher 10 minutes', dureeMinutes: 10 },
  { id: 'water', label: 'Boire un grand verre d’eau' },
  { id: 'breath_3', label: 'Trois respirations lentes' },
  { id: 'stretch', label: 'Étirer le dos et les épaules' },
  { id: 'fresh_air', label: 'Ouvrir la fenêtre / sortir 2 minutes', dureeMinutes: 2 },
  { id: 'tea', label: 'Préparer une tisane ou un café décaf' },
  { id: 'hands_busy', label: 'Occuper les mains (dessin, pâte, corde)' },
  { id: 'message_friend', label: 'Écrire un message à quelqu’un de confiance' },
  { id: 'delay_10', label: 'Attendre 10 minutes avant de décider', dureeMinutes: 10 },
  { id: 'chew_gum', label: 'Prendre un chewing-gum / bonbon sans sucre' },
  { id: 'cold_water', label: 'Se laver les mains à l’eau froide' },
  { id: 'music_one', label: 'Écouter une seule chanson', dureeMinutes: 4 },
];

export const CATALOGUE_IDS = CATALOGUE.map((x) => x.id);

const CATALOGUE_SET = new Set(CATALOGUE_IDS);

/** @param {string} id */
export function isCatalogueId(id) {
  return CATALOGUE_SET.has(String(id));
}

/**
 * Durée d’Essai (minutes) si l’action est chronométrée ; sinon null.
 * @param {string} id
 * @returns {number|null}
 */
export function catalogueDureeMinutes(id) {
  const hit = CATALOGUE.find((x) => x.id === String(id));
  const n = hit?.dureeMinutes;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * @param {{
 *   candidates: string[],
 *   allowedCatalogueIds?: string[],
 *   persoIds?: string[],
 *   max?: number,
 * }} opts
 * @returns {string[]}
 */
export function filterProposeIds({
  candidates,
  allowedCatalogueIds = CATALOGUE_IDS,
  persoIds = [],
  max = 3,
}) {
  const allowedCat = new Set(
    (allowedCatalogueIds || []).map(String).filter((id) => isCatalogueId(id)),
  );
  const perso = new Set((persoIds || []).map(String).filter(Boolean));
  /** @type {string[]} */
  const out = [];
  const seen = new Set();

  for (const raw of candidates || []) {
    const id = String(raw);
    if (!id || seen.has(id)) continue;
    const ok = (isCatalogueId(id) && allowedCat.has(id)) || perso.has(id);
    if (!ok) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}
