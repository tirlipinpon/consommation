/**
 * Client : enregistrer un abonnement + demander un envoi test (Edge).
 */
import { supabase } from './supabase-client.js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, VAPID_PUBLIC_KEY } from './supabase-config.js';
import { normalizePushSubscription, requireCompteForPush } from './push-subscription.js';

/** @returns {Uint8Array} */
export function vapidPublicKeyBytes() {
  const padding = '='.repeat((4 - (VAPID_PUBLIC_KEY.length % 4)) % 4);
  const base64 = (VAPID_PUBLIC_KEY + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * @param {PushSubscriptionJSON | PushSubscription} subscription
 * @returns {Promise<{ ok: true } | { ok: false, error: string }>}
 */
export async function registerPushSubscription(subscription) {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!requireCompteForPush(userId)) {
    return { ok: false, error: 'compte_required' };
  }

  let json;
  try {
    json =
      typeof subscription.toJSON === 'function'
        ? subscription.toJSON()
        : subscription;
    const norm = normalizePushSubscription(json);
    const now = Date.now();
    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: userId,
        endpoint: norm.endpoint,
        p256dh: norm.p256dh,
        auth: norm.auth,
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
        updated_at: now,
      },
      { onConflict: 'user_id,endpoint' },
    );
    if (error) {
      console.error('push register', error);
      return { ok: false, error: error.message || 'register_failed' };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'invalid_subscription' };
  }
}

/**
 * Demande un envoi test manuel aux abonnements du Compte.
 * @returns {Promise<{ status: number, body: any }>}
 */
export async function requestPushSendTest() {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    return { status: 401, body: { error: 'unauthorized' } };
  }

  const url = `${SUPABASE_URL}/functions/v1/push-send-test`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  let body = null;
  try {
    body = await resp.json();
  } catch {
    body = { error: 'invalid_response' };
  }
  return { status: resp.status, body };
}

/**
 * Flush best-effort des Rappel fin d’essai dus (push) pour le Compte courant.
 * @returns {Promise<{ status: number, body: any }>}
 */
export async function requestFlushEssaiFinPush() {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    return { status: 401, body: { error: 'unauthorized' } };
  }

  const url = `${SUPABASE_URL}/functions/v1/push-essai-fin`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  let body = null;
  try {
    body = await resp.json();
  } catch {
    body = { error: 'invalid_response' };
  }
  return { status: resp.status, body };
}
