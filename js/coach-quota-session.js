/**
 * Mémoire session : Quota IA déjà épuisé pour Jour local + Substance coachée.
 * Évite de rappeler Edge après un 429 connu (ADR 0009).
 */

/** @type {Set<string>} */
const exhausted = new Set();

/** @param {{ substance: string, localDate: string }} k */
function key(k) {
  return `${k.substance}|${k.localDate}`;
}

/**
 * @param {{ substance: string, localDate: string }} k
 */
export function isQuotaExhaustedKnown(k) {
  return exhausted.has(key(k));
}

/**
 * @param {{ substance: string, localDate: string }} k
 */
export function markQuotaExhausted(k) {
  exhausted.add(key(k));
}

/** @visibleForTesting */
export function clearQuotaExhaustedForTests() {
  exhausted.clear();
}
