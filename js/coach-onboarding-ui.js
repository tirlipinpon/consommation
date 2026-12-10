/**
 * UI onboarding Coach — panneau sous le hero (direction proto C).
 */
import { createIdbProfileStore, getProfile } from './coach-profile.js';
import { createOnboardingProfile, resolveDeviceTimezone } from './coach-onboarding.js';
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

  /** @type {{ open: boolean, substance: string|null, conso: number, mode: string|null, err: string }} */
  let ui = {
    open: false,
    substance: null,
    conso: 10,
    mode: 'reduction',
    err: '',
  };

  async function refresh() {
    const profile = await getProfile(createIdbProfileStore());
    mount.innerHTML = '';
    if (profile) {
      const done = document.createElement('div');
      done.className = 'coach-onboard-done';
      done.textContent =
        'Coach · ' +
        (profile.substance === 'verre' ? 'verre' : 'cigarette') +
        ' · ' +
        (profile.mode === 'arret' ? 'arrêt' : 'réduction') +
        ' · ' +
        profile.consoHabituelleJour +
        '/jour';
      mount.appendChild(done);
      return;
    }
    if (!ui.open) {
      const wrap = document.createElement('div');
      wrap.className = 'coach-onboard-cta';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn';
      btn.textContent = 'Activer le Coach';
      btn.addEventListener('click', () => {
        ui = { open: true, substance: null, conso: 10, mode: 'reduction', err: '' };
        void refresh();
      });
      const hint = document.createElement('p');
      hint.className = 'coach-onboard-hint';
      hint.textContent = 'Optionnel. Une piste coachée ; l’autre reste carnet seul.';
      wrap.appendChild(btn);
      wrap.appendChild(hint);
      mount.appendChild(wrap);
      return;
    }
    mount.appendChild(buildPanel());
  }

  function buildPanel() {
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
    const hConso = document.createElement('h3');
    hConso.textContent = 'Conso habituelle';
    consoBlock.appendChild(hConso);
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
    n.textContent = String(ui.conso);
    n.setAttribute('aria-live', 'polite');
    const unit = document.createElement('span');
    unit.className = 'coach-onboard-unit';
    unit.textContent = 'par jour';
    mid.appendChild(n);
    mid.appendChild(unit);
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'btn';
    plus.setAttribute('aria-label', 'Augmenter');
    plus.textContent = '+';
    plus.addEventListener('click', () => {
      ui.conso += 1;
      ui.err = '';
      void refresh();
    });
    row.appendChild(minus);
    row.appendChild(mid);
    row.appendChild(plus);
    consoBlock.appendChild(row);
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
      ui.open = false;
      ui.err = '';
      void refresh();
    });
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn-primary';
    save.textContent = 'Activer le Coach';
    save.addEventListener('click', () => void submit());
    actions.appendChild(later);
    actions.appendChild(save);
    panel.appendChild(actions);
    return panel;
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

  async function submit() {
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
      toast('Coach activé');
      ui.open = false;
      await refresh();
      onActivated?.();
    } catch (err) {
      ui.err = err?.message === 'conso_invalid' ? 'La conso doit être > 0.' : 'Activation impossible.';
      await refresh();
    }
  }

  await refresh();
  document.addEventListener('conso:synced', () => {
    void refresh();
  });
}
