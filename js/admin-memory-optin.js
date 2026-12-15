/**
 * Lecture / réglage Opt-in embeddings (page admin, CONSO-88 / 144).
 */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';
import { supabase } from './supabase-client.js';

/**
 * @param {'get_opt_in'|'set_opt_in'|'reindex_user'|'find_similar'} action
 * @param {Record<string, unknown>} [extra]
 */
export async function requestMemoryIndex(action, extra = {}) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { status: 401, body: { error: 'unauthorized' } };

  const resp = await fetch(`${SUPABASE_URL}/functions/v1/coach-memory-index`, {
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
