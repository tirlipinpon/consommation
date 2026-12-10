/**
 * Client HTTP pour l'Edge coach-propose (callers UI futurs).
 */
import { supabase } from './supabase-client.js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';

/**
 * @param {Record<string, unknown>} summary
 * @param {string} idempotencyKey
 * @returns {Promise<{ status: number, body: any }>}
 */
export async function requestCoachPropose(summary, idempotencyKey) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    return { status: 401, body: { error: 'unauthorized' } };
  }

  const url = `${SUPABASE_URL}/functions/v1/coach-propose`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(summary),
  });
  let body = null;
  try {
    body = await resp.json();
  } catch {
    body = { error: 'invalid_response' };
  }
  return { status: resp.status, body };
}
