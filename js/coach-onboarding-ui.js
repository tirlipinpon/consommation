/**
 * UI onboarding + réglages Coach (21/22 + 23 feuille bas).
 */
import { createIdbProfileStore, getProfile } from './coach-profile.js';
import {
  completeOnboardingProfile,
  createOnboardingProfile,
  isCoachComplete,
  resolveDeviceTimezone,
} from './coach-onboarding.js';
import {
  applyPendingIfDue,
  cancelPending,
  getEffectiveProfile,
  schedulePending,
} from './coach-settings.js';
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
   *   phase: null|'activate'|'complete'|'edit'|'confirm',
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

  async function maybeSync() {
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      fullSync().catch((err) => console.error('sync after coach ui', err));
    }
  }

  async function refresh() {
    const store = createIdbProfileStore();
    await applyPendingIfDue(store);
    const profile = await getProfile(store);
    mount.innerHTML = '';
    clearSheet();

    if (profile && isCoachComplete(profile)) {
      if (ui.phase === 'edit' || ui.phase === 'confirm') {
        mount.appendChild(doneSummary(profile, false));
        openSettingsSheet(profile);
      } else {
        mount.appendChild(doneSummary(profile, true));
      }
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

  /**
   * @param {import('./coach-profile.js').CoachProfile} profile
   * @param {boolean} showActions
   */
  function doneSummary(profile, showActions) {
    const eff = getEffectiveProfile(profile) || profile;
    const wrap = document.createElement('div');
    wrap.className = 'coach-settings-summary';

    const line = document.createElement('p');
    line.className = 'coach-settings-line';
    line.textContent =
      (eff.substance === 'verre' ? 'Verre' : 'Cigarette') +
      ' · ' +
      (eff.mode === 'arret' ? 'Arrêt' : 'Réduction') +
      ' · ' +
      eff.consoHabituelleJour +
      '/j · ' +
      Number(eff.prixUnitaire || 0).toFixed(2) +
      ' €';

    const why = String(eff.pourquoi || '').trim();
    const whyEl = document.createElement('p');
    whyEl.className = 'coach-settings-why';
    whyEl.textContent = why ? '« ' + why + ' »' : '';

    wrap.append(line, whyEl);

    if (profile.pending) {
      const prow = document.createElement('div');
      prow.className = 'coach-settings-pending-row';
      const badge = document.createElement('span');
      badge.className = 'coach-settings-pending-badge';
      badge.textContent = 'Modifications demain';
      prow.appendChild(badge);
      if (showActions) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'btn';
        cancel.textContent = 'Annuler';
        cancel.addEventListener('click', () => void onCancelPending());
        prow.appendChild(cancel);
      }
      wrap.appendChild(prow);
    }

    if (showActions) {
      const toolbar = document.createElement('div');
      toolbar.className = 'coach-settings-toolbar';
      const mod = document.createElement('button');
      mod.type = 'button';
      mod.className = 'btn btn-primary';
      mod.textContent = 'Modifier';
      mod.addEventListener('click', () => {
        const src = profile.pending || eff;
        ui = {
          ...ui,
          phase: 'edit',
          substance: src.substance,
          mode: src.mode,
          conso: Number(src.consoHabituelleJour) || 1,
          pourquoi: String(src.pourquoi || ''),
          prix: Number(src.prixUnitaire) || 0,
          err: '',
        };
        void refresh();
      });
      toolbar.appendChild(mod);
      if (profile.pending) {
        const revoir = document.createElement('button');
        revoir.type = 'button';
        revoir.className = 'btn';
        revoir.textContent = 'Revoir';
        revoir.addEventListener('click', () => {
          const src = profile.pending;
          ui = {
            ...ui,
            phase: 'edit',
            substance: src.substance,
            mode: src.mode,
            conso: Number(src.consoHabituelleJour) || 1,
            pourquoi: String(src.pourquoi || ''),
            prix: Number(src.prixUnitaire) || 0,
            err: '',
          };
          void refresh();
        });
        toolbar.appendChild(revoir);
      }
      wrap.appendChild(toolbar);
    }

    return wrap;
  }

  function clearSheet() {
    document.getElementById('coach-settings-sheet-host')?.remove();
  }

  /** @param {import('./coach-profile.js').CoachProfile} profile */
  function openSettingsSheet(profile) {
    clearSheet();
    const host = document.createElement('div');
    host.id = 'coach-settings-sheet-host';

    const backdrop = document.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'coach-settings-backdrop';
    backdrop.setAttribute('aria-label', 'Fermer');
    backdrop.addEventListener('click', closeSettings);

    const sheet = document.createElement('div');
    sheet.className = 'coach-settings-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'coach-settings-title');

    const grab = document.createElement('div');
    grab.className = 'coach-settings-grab';
    grab.setAttribute('aria-hidden', 'true');

    const title = document.createElement('h2');
    title.id = 'coach-settings-title';
    title.className = 'coach-onboard-title';
    title.textContent =
      ui.phase === 'confirm' ? 'Confirmer les réglages' : 'Modifier le Coach';

    const lede = document.createElement('p');
    lede.className = 'coach-onboard-lede';
    lede.textContent = 'Effet demain. Le cadre d’aujourd’hui ne change pas.';

    sheet.append(grab, title, lede);

    if (ui.phase === 'confirm') {
      const box = document.createElement('div');
      box.className = 'coach-settings-confirm';
      box.setAttribute('role', 'alertdialog');
      const p = document.createElement('p');
      p.innerHTML =
        '<strong>Appliquer demain</strong> — aujourd’hui garde le cadre actuel.';
      const diff = document.createElement('p');
      diff.className = 'coach-settings-diff';
      diff.textContent =
        'Nouveau cadre : ' +
        (ui.substance === 'verre' ? 'Verre' : 'Cigarette') +
        ' · ' +
        (ui.mode === 'arret' ? 'Arrêt' : 'Réduction') +
        ' · ' +
        ui.conso +
        '/j · ' +
        Number(ui.prix).toFixed(2) +
        ' €';
      const actions = document.createElement('div');
      actions.className = 'coach-onboard-actions';
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn';
      back.textContent = 'Revenir';
      back.addEventListener('click', () => {
        ui.phase = 'edit';
        void refresh();
      });
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.className = 'btn btn-primary';
      yes.textContent = 'Confirmer pour demain';
      yes.addEventListener('click', () => void submitSettings());
      actions.append(back, yes);
      box.append(p, diff, actions);
      sheet.appendChild(box);
    } else {
      appendSettingsFields(sheet);
      const actions = document.createElement('div');
      actions.className = 'coach-onboard-actions';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn';
      cancel.textContent = 'Fermer';
      cancel.addEventListener('click', closeSettings);
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'btn btn-primary';
      save.textContent = 'Enregistrer';
      save.addEventListener('click', () => {
        if (!ui.substance || !ui.mode || !(ui.conso > 0)) {
          ui.err = 'Choisis une substance, une conso > 0 et un mode.';
          void refresh();
          return;
        }
        if (!String(ui.pourquoi || '').trim()) {
          ui.err = 'Écris pourquoi tu veux le Coach.';
          void refresh();
          return;
        }
        if (!(Number.isFinite(ui.prix) && ui.prix >= 0)) {
          ui.err = 'Prix invalide (≥ 0).';
          void refresh();
          return;
        }
        ui.err = '';
        ui.phase = 'confirm';
        void refresh();
      });
      actions.append(cancel, save);
      sheet.appendChild(actions);
    }

    host.append(backdrop, sheet);
    document.body.appendChild(host);

    queueMicrotask(() => {
      const focusable = sheet.querySelector(
        'button.is-cig, button.is-mode, button, textarea, input',
      );
      if (focusable instanceof HTMLElement) focusable.focus();
    });

    void profile;
  }

  function closeSettings() {
    ui.phase = null;
    ui.err = '';
    void refresh();
  }

  /** @param {HTMLElement} parent */
  function appendSettingsFields(parent) {
    parent.appendChild(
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

    parent.appendChild(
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
    parent.appendChild(consoBlock);

    const b1 = document.createElement('div');
    b1.className = 'coach-onboard-block';
    const h1 = document.createElement('h3');
    h1.textContent = 'Pourquoi';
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
    const priceRow = document.createElement('div');
    priceRow.className = 'coach-onboard-price-row';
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
    const euro = document.createElement('span');
    euro.className = 'coach-onboard-price-unit';
    euro.textContent = '€';
    priceRow.append(inp, euro);
    b2.append(h2, priceRow);

    parent.append(b1, b2);

    if (ui.err) {
      const err = document.createElement('p');
      err.className = 'coach-onboard-err';
      err.setAttribute('role', 'alert');
      err.textContent = ui.err;
      parent.appendChild(err);
    }
  }

  async function submitSettings() {
    try {
      const store = createIdbProfileStore();
      await schedulePending(
        store,
        {
          substance: ui.substance,
          mode: ui.mode,
          consoHabituelleJour: ui.conso,
          prixUnitaire: ui.prix,
          pourquoi: ui.pourquoi,
        },
        Date.now(),
      );
      await maybeSync();
      toast('Modifications pour demain');
      ui.phase = null;
      ui.err = '';
      await refresh();
      document.dispatchEvent(new Event('conso:coach-changed'));
      onActivated?.();
    } catch (err) {
      const msg = err?.message;
      ui.err =
        msg === 'pourquoi_invalid'
          ? 'Écris pourquoi tu veux le Coach.'
          : msg === 'conso_invalid'
            ? 'La conso doit être > 0.'
            : msg === 'prix_invalid'
              ? 'Prix invalide (≥ 0).'
              : 'Enregistrement impossible.';
      ui.phase = 'edit';
      await refresh();
    }
  }

  async function onCancelPending() {
    try {
      const store = createIdbProfileStore();
      await cancelPending(store, Date.now());
      await maybeSync();
      toast('Changements annulés');
      await refresh();
      document.dispatchEvent(new Event('conso:coach-changed'));
    } catch (err) {
      console.error(err);
      toast('Annulation impossible');
    }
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
      await maybeSync();
      toast('Coach démarré — continue avec le pourquoi');
      ui.phase = 'complete';
      ui.pourquoi = '';
      ui.prix = 0;
      ui.err = '';
      await refresh();
      document.dispatchEvent(new Event('conso:coach-changed'));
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
      await maybeSync();
      toast('Coach complet');
      ui.phase = null;
      ui.err = '';
      await refresh();
      document.dispatchEvent(new Event('conso:coach-changed'));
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

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (ui.phase === 'edit' || ui.phase === 'confirm')) {
      closeSettings();
    }
  });

  await refresh();
  document.addEventListener('conso:synced', () => {
    void refresh();
  });
}
