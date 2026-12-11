import { supabase } from './supabase-client.js';
import { fullSync } from './sync.js';
import { registerPushSubscription, requestPushSendTest, vapidPublicKeyBytes } from './push-api.js';

/**
 * Bind login UI (magic link + OAuth).
 * @param {{ toast: (msg: string) => void }} opts
 */
export function bindAuthUi({ toast }) {
  const signedOutEl = document.getElementById('auth-signed-out');
  const signedInEl = document.getElementById('auth-signed-in');
  const authSection = signedInEl?.closest('section');
  const topAnchor = document.querySelector('.hero');
  const homeAnchor = document.getElementById('share-title')?.closest('section');
  const authTitle = document.getElementById('auth-title');
  const authBlurb = document.getElementById('auth-blurb');
  const emailInput = /** @type {HTMLInputElement | null} */ (
    document.getElementById('auth-email')
  );
  const sendBtn = /** @type {HTMLButtonElement | null} */ (
    document.getElementById('auth-send')
  );
  const googleBtn = /** @type {HTMLButtonElement | null} */ (
    document.getElementById('auth-google')
  );
  const facebookBtn = /** @type {HTMLButtonElement | null} */ (
    document.getElementById('auth-facebook')
  );
  const signOutBtn = /** @type {HTMLButtonElement | null} */ (
    document.getElementById('auth-sign-out')
  );
  const userEmailEl = document.getElementById('auth-user-email');

  if (
    !signedOutEl ||
    !signedInEl ||
    !emailInput ||
    !sendBtn ||
    !googleBtn ||
    !facebookBtn ||
    !signOutBtn ||
    !userEmailEl
  ) {
    return;
  }

  const redirectTo = () => `${window.location.origin}/`;

  /** Signed out: under the title. Signed in: after Historique, before the QR block. */
  function placeAccount(signedIn) {
    if (!authSection) return;
    if (signedIn) {
      if (homeAnchor && authSection.nextElementSibling !== homeAnchor) {
        homeAnchor.before(authSection);
      }
      return;
    }
    if (topAnchor && authSection.nextElementSibling !== topAnchor) {
      topAnchor.before(authSection);
    }
  }

  /** @param {{ user?: { email?: string, user_metadata?: Record<string, unknown> } } | null} session */
  function renderSession(session) {
    const user = session?.user;
    const signedIn = Boolean(user);
    signedOutEl.hidden = signedIn;
    signedInEl.hidden = !signedIn;
    if (authTitle) authTitle.hidden = signedIn;
    if (authBlurb) authBlurb.hidden = signedIn;
    authSection?.classList.toggle('is-signed-in', signedIn);
    placeAccount(signedIn);
    const meta = user?.user_metadata || {};
    const label =
      user?.email ||
      (typeof meta.full_name === 'string' && meta.full_name) ||
      (typeof meta.name === 'string' && meta.name) ||
      '';
    userEmailEl.textContent = label;
    window.dispatchEvent(
      new CustomEvent('conso:session', {
        detail: { email: typeof user?.email === 'string' ? user.email : '' },
      }),
    );
  }

  supabase.auth.onAuthStateChange((event, session) => {
    renderSession(session);
    if (event !== 'SIGNED_IN' && event !== 'INITIAL_SESSION') return;
    if (!session) return;
    // Don't block UI on network sync.
    fullSync()
      .then(({ pushed, pulled }) => {
        if (event === 'SIGNED_IN' && (pushed > 0 || pulled > 0)) {
          toast(`Sync OK · ${pushed} envoyés · ${pulled} reçus`);
        }
        document.dispatchEvent(new CustomEvent('conso:synced'));
      })
      .catch((err) => {
        console.error(err);
        if (event === 'SIGNED_IN') toast('Sync impossible pour le moment');
      });
  });

  /**
   * @param {'google' | 'facebook'} provider
   * @param {HTMLButtonElement} btn
   */
  async function signInWithProvider(provider, btn) {
    btn.disabled = true;
    /** @type {{ redirectTo: string, scopes?: string }} */
    const options = { redirectTo: redirectTo() };
    // Facebook rejects `email` until that permission is approved for the app.
    if (provider === 'facebook') {
      options.scopes = 'public_profile';
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options,
    });
    btn.disabled = false;
    if (error) {
      toast(error.message || `Connexion ${provider} impossible`);
    }
  }

  googleBtn.addEventListener('click', () => signInWithProvider('google', googleBtn));
  facebookBtn.addEventListener('click', () => signInWithProvider('facebook', facebookBtn));

  sendBtn.addEventListener('click', async () => {
    const email = emailInput.value.trim();
    if (!email || !email.includes('@')) {
      toast('Indique un email valide');
      return;
    }
    sendBtn.disabled = true;
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: redirectTo(),
      },
    });
    sendBtn.disabled = false;
    if (error) {
      toast(error.message || 'Envoi impossible');
      return;
    }
    toast('Lien envoyé — regarde ta boîte mail');
  });

  signOutBtn.addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast(error.message || 'Déconnexion impossible');
      return;
    }
    toast('Déconnecté');
  });

  const pushEnableBtn = /** @type {HTMLButtonElement | null} */ (
    document.getElementById('push-enable')
  );
  const pushSendBtn = /** @type {HTMLButtonElement | null} */ (
    document.getElementById('push-send-test')
  );
  const pushStatus = document.getElementById('push-spike-status');

  /** @param {string} msg */
  function setPushStatus(msg) {
    if (pushStatus) pushStatus.textContent = msg;
  }

  pushEnableBtn?.addEventListener('click', async () => {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus('Push non supporté sur ce navigateur.');
      toast('Push non supporté');
      return;
    }
    pushEnableBtn.disabled = true;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushStatus('Permission refusée — pas de push app fermée.');
        toast('Permission notifications refusée');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidPublicKeyBytes(),
      });
      const result = await registerPushSubscription(sub);
      if (!result.ok) {
        setPushStatus(
          result.error === 'compte_required'
            ? 'Compte requis pour le push serveur.'
            : `Échec abonnement : ${result.error}`,
        );
        toast('Abonnement push impossible');
        return;
      }
      setPushStatus('Abonnement enregistré. Tu peux envoyer un push test.');
      toast('Notifs test activées');
    } catch (err) {
      console.error(err);
      setPushStatus(err?.message || 'Échec activation push');
      toast('Activation push impossible');
    } finally {
      pushEnableBtn.disabled = false;
    }
  });

  pushSendBtn?.addEventListener('click', async () => {
    pushSendBtn.disabled = true;
    try {
      const { status, body } = await requestPushSendTest();
      if (status === 401) {
        setPushStatus('Compte requis.');
        toast('Connecte-toi d’abord');
        return;
      }
      if (status === 400 && body?.error === 'no_subscriptions') {
        setPushStatus('Aucun abonnement — active les notifs d’abord.');
        toast('Active les notifs d’abord');
        return;
      }
      if (status >= 200 && status < 300 && body?.ok) {
        setPushStatus(`Push envoyé (${body.sent}). Tue l’app Android pour vérifier.`);
        toast('Push test envoyé');
        return;
      }
      setPushStatus(`Échec envoi (${status}) : ${body?.error || 'inconnu'}`);
      toast('Envoi push impossible');
    } catch (err) {
      console.error(err);
      setPushStatus(err?.message || 'Échec envoi');
      toast('Envoi push impossible');
    } finally {
      pushSendBtn.disabled = false;
    }
  });
}
