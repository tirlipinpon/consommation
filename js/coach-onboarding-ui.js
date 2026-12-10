/**
 * UI onboarding Coach — panneau sous le hero (21 activate + 22 complete).
 */
import { createIdbProfileStore, getProfile } from './coach-profile.js';
import {
  completeOnboardingProfile,
  createOnboardingProfile,
  isCoachComplete,
  resolveDeviceTimezone,
} from './coach-onboarding.js';
import { fullSync } from './sync.js';
import { supabase } from './supabase-client.js';

/**
 * @param {{
 *   mount: HTMLElement,
 *   toast: (msg: string) => void,
 *   onActivated?: () => void,
 * }} opts
 */
export async function bindCoachOnboardingUi({ mount, toast, onActivated }) {
  if (!mount) return;

  /** @type {{
   *   phase: null|'activate'|'complete',
   *   substance: string|null,
   *   conso: number,
   *   mode: string|null,
   *   pourquoi: string,
   *   prix: number,
   *   err: string,
   * }} */
  let ui = {
    phase: null,
    substance: null,
    conso: 10,
    mode: 'reduction',
    pourquoi: '',
    prix: 0,
    err: '',
  };

  async function refresh() {
    const profile = await getProfile(createIdbProfileStore());
    mount.innerHTML = '';

    if (profile && isCoachComplete(profile)) {
      mount.appendChild(doneBlock(profile));
      return;
    }

    if (profile && !isCoachComplete(profile)) {
      if (ui.phase === 'complete') {
        mount.appendChild(buildCompletePanel(profile));
      } else {
        mount.appendChild(
          ctaBlock('Continuer le Coach', 'Il reste le pourquoi et le prix unitaire.', () => {
            ui = {
              ...ui,
              phase: 'complete',
              pourquoi: '',
              prix: Number(profile.prixUnitaire) || 0,
              err: '',
            };
            void refresh();
          }),
        );
      }
      return;
    }

    if (ui.phase === 'activate') {
      mount.appendChild(buildActivatePanel());
      return;
    }

    mount.appendChild(
      ctaBlock(
        'Activer le Coach',
        'Optionnel. Une piste coachée ; l’autre reste carnet seul.',
        () => {
          ui = {
            phase: 'activate',
            substance: null,
            conso: 10,
            mode: 'reduction',
            pourquoi: '',
            prix: 0,
            err: '',
          };
          void refresh();
        },
      ),
    );
  }

  /**
   * @param {string} label
   * @param {string} hintText
   * @param {() => void} onClick
   */
  function ctaBlock(label, hintText, onClick) {
    const wrap = document.createElement('div');
    wrap.className = 'coach-onboard-cta';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = label.startsWith('Continuer') ? 'btn btn-primary' : 'btn';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    const hint = document.createElement('p');
    hint.className = 'coach-onboard-hint';
    hint.textContent = hintText;
    wrap.appendChild(btn);
    wrap.appendChild(hint);
    return wrap;
  }

  /** @param {import('./coach-profile.js').CoachProfile} profile */
  function doneBlock(profile) {
    const done = document.createElement('div');
    done.className = 'coach-onboard-done';
    const why = String(profile.pourquoi || '').trim();
    const short = why.length > 40 ? why.slice(0, 40) + '…' : why;
    done.textContent =
      'Coach complet · ' +
      (profile.substance === 'verre' ? 'verre' : 'cigarette') +
      ' · ' +
      (profile.mode === 'arret' ? 'arrêt' : 'réduction') +
      ' · ' +
      profile.consoHabituelleJour +
      '/jour · ' +
      Number(profile.prixUnitaire || 0).toFixed(2) +
      ' €' +
      (short ? ' · « ' + short + ' »' : '');
    return done;
  }

  function buildActivatePanel() {
    const panel = document.createElement('div');
    panel.className = 'coach-onboard-panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Activer le Coach');

    const title = document.createElement('h2');
    title.className = 'coach-onboard-title';
    title.textContent = 'Quelle piste accompagner ?';
    const lede = document.createElement('p');
    lede.className = 'coach-onboard-lede';
    lede.textContent = 'Trois choix. Tu pourras ajuster plus tard.';
    panel.appendChild(title);
    panel.appendChild(lede);

    panel.appendChild(
      block('Substance', () =>
        seg(
          'Substance coachée',
          [
            ['cigarette', 'Cigarette', 'is-cig'],
            ['verre', 'Verre', 'is-verre'],
          ],
          ui.substance,
          (val) => {
            ui.substance = val;
            ui.err = '';
            void refresh();
          },
        ),
      ),
    );

    const consoBlock = document.createElement('div');
    consoBlock.className = 'coach-onboard-block';
    const consoH = document.createElement('h3');
    consoH.textContent = 'Conso habituelle';
    const row = document.createElement('div');
    row.className = 'coach-onboard-conso';
    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'btn';
    minus.setAttribute('aria-label', 'Diminuer');
    minus.textContent = '−';
    minus.addEventListener('click', () => {
      ui.conso = Math.max(1, ui.conso - 1);
      ui.err = '';
      void refresh();
    });
    const mid = document.createElement('div');
    mid.className = 'coach-onboard-conso-mid';
    const n = document.createElement('div');
    n.className = 'coach-onboard-n';
    n.setAttribute('aria-live', 'polite');
    n.textContent = String(ui.conso);
    const unit = document.createElement('span');
    unit.className = 'coach-onboard-unit';
    unit.textContent = 'par jour';
    mid.append(n, unit);
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'btn';
    plus.setAttribute('aria-label', 'Augmenter');
    plus.textContent = '+';
    plus.addEventListener('click', () => {
      ui.conso = ui.conso + 1;
      ui.err = '';
      void refresh();
    });
    row.append(minus, mid, plus);
    consoBlock.append(consoH, row);
    panel.appendChild(consoBlock);

    panel.appendChild(
      block('Mode', () =>
        seg(
          'Mode coach',
          [
            ['reduction', 'Réduction', 'is-mode'],
            ['arret', 'Arrêt', 'is-mode'],
          ],
          ui.mode,
          (val) => {
            ui.mode = val;
            ui.err = '';
            void refresh();
          },
        ),
      ),
    );

    appendErrAndActions(panel, 'Activer le Coach', () => void submitActivate());
    return panel;
  }

  /** @param {import('./coach-profile.js').CoachProfile} profile */
  function buildCompletePanel(profile) {
    const panel = document.createElement('div');
    panel.className = 'coach-onboard-panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Continuer le Coach');

    const title = document.createElement('h2');
    title.className = 'coach-onboard-title';
    title.textContent = 'Continuer le Coach';
    const lede = document.createElement('p');
    lede.className = 'coach-onboard-lede';
    lede.textContent =
      (profile.substance === 'verre' ? 'verre' : 'cigarette') +
      ' · ' +
      (profile.mode === 'arret' ? 'arrêt' : 'réduction') +
      ' · ' +
      profile.consoHabituelleJour +
      '/jour — dis pourquoi, et le prix d’une unité.';
    panel.append(title, lede);

    const b1 = document.createElement('div');
    b1.className = 'coach-onboard-block';
    const h1 = document.createElement('h3');
    h1.textContent = 'Pourquoi je veux…';
    const ta = document.createElement('textarea');
    ta.className = 'coach-onboard-pourquoi';
    ta.setAttribute('aria-label', 'Pourquoi je veux');
    ta.placeholder = 'Pourquoi je veux…';
    ta.value = ui.pourquoi;
    ta.addEventListener('input', () => {
      ui.pourquoi = ta.value;
    });
    b1.append(h1, ta);

    const b2 = document.createElement('div');
    b2.className = 'coach-onboard-block';
    const h2 = document.createElement('h3');
    h2.textContent = 'Prix unitaire';
    const row = document.createElement('div');
    row.className = 'coach-onboard-price-row';
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.min = '0';
    inp.step = '0.1';
    inp.inputMode = 'decimal';
    inp.className = 'coach-onboard-prix';
    inp.setAttribute('aria-label', 'Prix unitaire en euros');
    inp.value = String(ui.prix);
    inp.addEventListener('input', () => {
      ui.prix = Number(inp.value);
    });
    const unit = document.createElement('span');
    unit.className = 'coach-onboard-price-unit';
    unit.textContent = '€';
    row.append(inp, unit);
    b2.append(h2, row);

    panel.append(b1, b2);
    appendErrAndActions(panel, 'Valider', () => void submitComplete());
    return panel;
  }

  /**
   * @param {HTMLElement} panel
   * @param {string} primaryLabel
   * @param {() => void} onPrimary
   */
  function appendErrAndActions(panel, primaryLabel, onPrimary) {
    if (ui.err) {
      const err = document.createElement('p');
      err.className = 'coach-onboard-err';
      err.textContent = ui.err;
      panel.appendChild(err);
    }
    const actions = document.createElement('div');
    actions.className = 'coach-onboard-actions';
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'btn';
    later.textContent = 'Plus tard';
    later.addEventListener('click', () => {
      ui.phase = null;
      ui.err = '';
      void refresh();
    });
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn-primary';
    save.textContent = primaryLabel;
    save.addEventListener('click', onPrimary);
    actions.append(later, save);
    panel.appendChild(actions);
  }

  /**
   * @param {string} title
   * @param {() => HTMLElement} bodyFn
   */
  function block(title, bodyFn) {
    const el = document.createElement('div');
    el.className = 'coach-onboard-block';
    const h = document.createElement('h3');
    h.textContent = title;
    el.appendChild(h);
    el.appendChild(bodyFn());
    return el;
  }

  /**
   * @param {string} aria
   * @param {[string, string, string][]} options
   * @param {string|null} current
   * @param {(v: string) => void} onPick
   */
  function seg(aria, options, current, onPick) {
    const wrap = document.createElement('div');
    wrap.className = 'coach-onboard-seg';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', aria);
    for (const [val, label, activeClass] of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      if (current === val) {
        b.classList.add(activeClass);
        b.setAttribute('aria-pressed', 'true');
      } else {
        b.setAttribute('aria-pressed', 'false');
      }
      b.textContent = label;
      b.addEventListener('click', () => onPick(val));
      wrap.appendChild(b);
    }
    return wrap;
  }

  async function submitActivate() {
    if (!ui.substance || !ui.mode || !(ui.conso > 0)) {
      ui.err = 'Choisis une substance, une conso > 0 et un mode.';
      await refresh();
      return;
    }
    try {
      const store = createIdbProfileStore();
      await createOnboardingProfile(
        store,
        {
          substance: ui.substance,
          mode: ui.mode,
          consoHabituelleJour: ui.conso,
        },
        Date.now(),
        { timezone: resolveDeviceTimezone() },
      );
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        fullSync().catch((err) => console.error('sync after onboarding', err));
      }
      toast('Coach démarré — continue avec le pourquoi');
      ui.phase = 'complete';
      ui.pourquoi = '';
      ui.prix = 0;
      ui.err = '';
      await refresh();
      onActivated?.();
    } catch (err) {
      ui.err = err?.message === 'conso_invalid' ? 'La conso doit être > 0.' : 'Activation impossible.';
      await refresh();
    }
  }

  async function submitComplete() {
    try {
      const store = createIdbProfileStore();
      await completeOnboardingProfile(
        store,
        { pourquoi: ui.pourquoi, prixUnitaire: ui.prix },
        Date.now(),
      );
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        fullSync().catch((err) => console.error('sync after complete', err));
      }
      toast('Coach complet');
      ui.phase = null;
      ui.err = '';
      await refresh();
      onActivated?.();
    } catch (err) {
      const msg = err?.message;
      ui.err =
        msg === 'pourquoi_invalid'
          ? 'Écris pourquoi tu veux le Coach.'
          : msg === 'prix_invalid'
            ? 'Prix invalide (≥ 0).'
            : 'Enregistrement impossible.';
      await refresh();
    }
  }

  await refresh();
  document.addEventListener('conso:synced', () => {
    void refresh();
  });
}
