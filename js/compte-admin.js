/** Email allowlist for **Outils admin** (client gate). Server role = later tickets. */
export const DEMO_ADMIN_EMAIL = 'tonyski3d@gmail.com';

/**
 * @param {string | null | undefined} email
 * @returns {boolean}
 */
export function isCompteAdmin(email) {
  if (typeof email !== 'string') return false;
  return email.trim().toLowerCase() === DEMO_ADMIN_EMAIL;
}
