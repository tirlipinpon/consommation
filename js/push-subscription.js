/**
 * Normalisation d’un abonnement Push API pour stockage / envoi.
 * Pas de dépendance navigateur : testable au seam.
 */

/**
 * @param {unknown} raw
 * @returns {{ endpoint: string, p256dh: string, auth: string }}
 */
export function normalizePushSubscription(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('subscription_required');
  }
  const s = /** @type {Record<string, unknown>} */ (raw);
  const endpoint = String(s.endpoint || '').trim();
  if (!endpoint) {
    throw new Error('endpoint_required');
  }
  const keys = s.keys && typeof s.keys === 'object' ? /** @type {Record<string, unknown>} */ (s.keys) : null;
  const p256dh = keys ? String(keys.p256dh || '').trim() : '';
  const auth = keys ? String(keys.auth || '').trim() : '';
  if (!p256dh || !auth) {
    throw new Error('keys_required');
  }
  return { endpoint, p256dh, auth };
}

/** @param {string | null | undefined} userId */
export function requireCompteForPush(userId) {
  return Boolean(userId && String(userId).trim());
}
