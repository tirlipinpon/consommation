/**
 * Tarif modèle — list + refresh admin (CONSO-130). Pas de chiffre inventé.
 */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';
import { supabase } from './supabase-client.js';

/**
 * @param {'list'|'refresh'|'set_default'} action
 * @param {{ model?: string }} [extra]
 */
export async function requestAdminRates(action, extra = {}) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { status: 401, body: { error: 'unauthorized' } };

  const resp = await fetch(`${SUPABASE_URL}/functions/v1/admin-ai-rates`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action, ...extra }),
  });
  let body = null;
  try {
    body = await resp.json();
  } catch {
    body = { error: 'invalid_json' };
  }
  return { status: resp.status, body };
}
