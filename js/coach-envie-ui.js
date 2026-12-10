/**
 * UI « J’ai envie » — CTA + bottom sheet (CONSO-29 / CONSO-64, variante A).
 * +1 reste dans le hero ; brouillon non persisté (ADR 0006).
 */
import {
  abandonEnvie,
  abandonOpenEnvies,
  createIdbEnvieStore,
  openEnvie,
  validateEnvie,
} from './coach-flow.js';

/**
 * @param {{
 *   toast?: (msg: string) => void,
 * }} [opts]
 */
export function createEnvieSheetController(opts = {}) {
  const toast = typeof opts.toast === 'function' ? opts.toast : () => {};
  /** @type {HTMLElement | null} */
  let host = null;
  /** @type {string | null} */
  let activeId = null;
  /** @type {Promise<void> | null} */
  let openLock = null;

  function clearDom() {
    host?.remove();
    host = null;
  }

  /**
   * Ferme la feuille et abandonne l’Envie active si besoin (refresh / dismiss).
   * @param {{ silent?: boolean }} [opts]
   */
  async function abandonActive(opts = {}) {
    const id = activeId;
    activeId = null;
    clearDom();
    if (!id) return;
    await abandonEnvie(createIdbEnvieStore(), id);
    if (!opts.silent) toast('Envie abandonnée');
  }

  /**
   * Ouvre le parcours : abandonne les ouvertes, crée une Envie, feuille de saisie.
   * Sérialisé : un seul open à la fois (double-tap partage la même promesse).
   */
  function open() {
    if (openLock) return openLock;
    openLock = (async () => {
      await abandonActive({ silent: true });
      const store = createIdbEnvieStore();
      await abandonOpenEnvies(store);
      const row = await openEnvie(store);
      activeId = row.id;

      host = document.createElement('div');
      host.id = 'coach-envie-sheet-host';

      const backdrop = document.createElement('button');
      backdrop.type = 'button';
      backdrop.className = 'coach-settings-backdrop';
      backdrop.setAttribute('aria-label', 'Abandonner l’envie');
      backdrop.addEventListener('click', () => {
        void abandonActive();
      });

      const sheet = document.createElement('div');
      sheet.className = 'coach-settings-sheet coach-envie-sheet';
      sheet.setAttribute('role', 'dialog');
      sheet.setAttribute('aria-modal', 'true');
      sheet.setAttribute('aria-labelledby', 'coach-envie-title');

      const grab = document.createElement('div');
      grab.className = 'coach-settings-grab';
      grab.setAttribute('aria-hidden', 'true');

      const title = document.createElement('h2');
      title.id = 'coach-envie-title';
      title.className = 'coach-onboard-title';
      title.textContent = 'J’ai envie';

      const lede = document.createElement('p');
      lede.className = 'coach-onboard-lede';
      lede.textContent =
        'Décris l’envie. Rien n’est enregistré tant que tu ne valides pas.';

      const ta = document.createElement('textarea');
      ta.className = 'coach-envie-draft';
      ta.setAttribute('aria-label', 'Texte de l’envie');
      ta.placeholder = 'Ex. pause café, stress…';
      ta.rows = 5;

      const actions = document.createElement('div');
      actions.className = 'coach-onboard-actions';

      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn';
      cancel.textContent = 'Annuler';
      cancel.addEventListener('click', () => {
        void abandonActive();
      });

      const submit = document.createElement('button');
      submit.type = 'button';
      submit.className = 'btn btn-primary';
      submit.textContent = 'Valider';
      submit.disabled = true;

      const syncDisabled = () => {
        submit.disabled = !ta.value.trim();
      };
      ta.addEventListener('input', syncDisabled);

      submit.addEventListener('click', () => {
        void (async () => {
          const id = activeId;
          if (!id) return;
          const saved = await validateEnvie(store, id, ta.value);
          if (!saved) {
            syncDisabled();
            return;
          }
          activeId = null;
          clearDom();
          toast('Envie enregistrée');
        })();
      });

      actions.append(cancel, submit);
      sheet.append(grab, title, lede, ta, actions);
      host.append(backdrop, sheet);
      document.body.appendChild(host);
      ta.focus();
    })().finally(() => {
      openLock = null;
    });
    return openLock;
  }

  return { open, abandonActive };
}

/**
 * CTA pleine largeur sous le pourquoi (variante A).
 * @param {{ onOpen: () => void }} opts
 */
export function buildEnvieCta(opts) {
  const wrap = document.createElement('div');
  wrap.className = 'coach-envie-cta-wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-accent coach-envie-cta';
  btn.textContent = 'J’ai envie';
  btn.addEventListener('click', () => {
    opts.onOpen();
  });

  wrap.appendChild(btn);
  return wrap;
}
