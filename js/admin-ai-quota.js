/**
 * Lecture / réglage des plafonds IA (page admin). Pas de chiffre inventé :
 * l’échec réseau reste une erreur, pas un zéro.
 */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';
import { supabase } from './supabase-client.js';

/**
 * @param {'read'|'set'} action
 * @param {{ featureKey?: string, quotaMax?: number }} [extra]
 */
export async function requestAdminQuotas(action, extra = {}) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { status: 401, body: { error: 'unauthorized' } };

  const localDate = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const resp = await fetch(`${SUPABASE_URL}/functions/v1/admin-ai-quota`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      action,
      localDate,
      timeZone,
      ...extra,
    }),
  });
  let body = null;
  try {
    body = await resp.json();
  } catch {
    body = { error: 'invalid_json' };
  }
  return { status: resp.status, body };
}
