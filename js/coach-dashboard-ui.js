/**
 * UI tableau de bord mince Coach — Objectif, Compteur, Check-in, Zéro, Économies, Envie.
 */
import { createIdbProfileStore, getProfile } from './coach-profile.js';
import { isCoachComplete } from './coach-onboarding.js';
import {
  applyPendingIfDue,
  formatLocalDate,
  getEffectiveProfile,
  localMinuteOfDay,
} from './coach-settings.js';
import {
  canConfirmZeroDay,
  coachConsoUnitLabel,
  countCoachConso7d,
  effectiveZeroDay,
} from './coach-dashboard.js';
import {
  applyPendingObjectifIfDue,
  cancelPendingObjectif,
  ensureObjectif,
  getEffectiveObjectif,
  schedulePendingObjectif,
} from './coach-objectif.js';
import {
  ensureDebutAbstinence,
  formatElapsed,
  labelElapsed,
  nudgeElapsedUnit,
} from './coach-compteur.js';
import {
  checkinLevelLabel,
  clearZeroDayForLocalDate,
  confirmZeroDay,
  createIdbCheckinStore,
  createIdbZeroStore,
  getCheckinForDay,
  getZeroForDay,
  reconcileZeroDaysWithEvents,
  upsertCheckin,
} from './coach-days.js';
import { getEconomiesView } from './coach-economies.js';
import { getAllSmokes } from './db.js';
import {
  buildEnvieCta,
  createEnvieSheetController,
} from './coach-envie-ui.js';
import { CATALOGUE } from './coach-catalogue.js';
import {
  acknowledgeRappel,
  createIdbEssaiFinStore,
  createIdbRappelStore,
  createIdbRetourStore,
  idsListePersoFromRetours,
  listDueFinEssai,
  listDueRappels,
} from './coach-followup.js';
import {
  buildDueFinEssaiBanner,
  buildDueRappelsBanner,
  buildRappelsManageButton,
  createRappelsSheetController,
} from './coach-rappels-ui.js';
import { requestFlushEssaiFinPush } from './push-api.js';

/** @typedef {import('./coach-days.js').CheckinLevel} CheckinLevel */
/** @typedef {import('./coach-days.js').CoachCheckin} CoachCheckin */
/** @typedef {import('./coach-days.js').CoachZeroDay} CoachZeroDay */

const CHECKIN_LEVELS = /** @type {Array<{ id: CheckinLevel, label: string }>} */ ([
  { id: 'difficile', label: 'Difficile' },
  { id: 'moyen', label: 'Moyen' },
  { id: 'bien', label: 'Bien' },
  { id: 'tres_bien', label: 'Très bien' },
]);

/**
 * @param {{
 *   mount: HTMLElement,
 *   toast?: (msg: string) => void,
 * }} opts
 */
export async function bindCoachDashboardUi({ mount, toast }) {
  if (!mount) return;

  /** @type {HTMLElement | null} */
  let sheetRoot = null;
  const envieSheet = createEnvieSheetController({
    toast,
    getProposeContext: async () => {
      const store = createIdbProfileStore();
      const profile = await getProfile(store);
      if (!profile || !isCoachComplete(profile)) return null;
      const eff = getEffectiveProfile(profile) || profile;
      const now = Date.now();
      const events = await getAllSmokes();
      const conso7 = countCoachConso7d(
        events,
        eff.substance,
        eff.timezone || 'UTC',
        now,
      );
      return {
        substance: eff.substance,
        timezone: eff.timezone || 'UTC',
        mode: eff.mode,
        consoHabituelleJour: eff.consoHabituelleJour,
        objectifSemaine: getEffectiveObjectif(profile) ?? undefined,
        debutAbstinence:
          typeof eff.debutAbstinence === 'number' ? eff.debutAbstinence : undefined,
        conso7jConfirmes: conso7,
        idsListePerso: idsListePersoFromRetours(
          await createIdbRetourStore().list(),
        ),
      };
    },
  });

  const rappelsSheet = createRappelsSheetController({
    toast,
    onChanged: () => {
      document.dispatchEvent(new Event('conso:coach-changed'));
    },
  });

  async function refresh() {
    closeSheet();
    await envieSheet.abandonActive({ silent: true });
    const store = createIdbProfileStore();
    let profile = await getProfile(store);
    mount.innerHTML = '';
    if (!profile || !isCoachComplete(profile)) return;

    // Un seul store : réglages → objectif → compteur (évite écrasement LWW)
    await applyPendingIfDue(store);
    await applyPendingObjectifIfDue(store);
    profile = (await ensureObjectif(store)) || (await getProfile(store));
    if (!profile) return;
    profile = (await ensureDebutAbstinence(store)) || profile;

    const eff = getEffectiveProfile(profile) || profile;
    const now = Date.now();
    const events = await getAllSmokes();
    const conso7 = countCoachConso7d(
      events,
      eff.substance,
      eff.timezone || 'UTC',
      now,
    );
    const tz = eff.timezone || 'UTC';
    const today = formatLocalDate(now, tz);
    const checkinStore = createIdbCheckinStore();
    const zeroStore = createIdbZeroStore();
    const checkin = await getCheckinForDay(checkinStore, eff.substance, today);
    const canZero = canConfirmZeroDay(events, eff.substance, tz, today);
    // Heal sync/LWW : Jour zéro incompatible avec conso → retire (ADR 0005)
    await reconcileZeroDaysWithEvents(zeroStore, events, eff.substance, tz);
    const zeroRaw = await getZeroForDay(zeroStore, eff.substance, today);
    const zero = effectiveZeroDay(zeroRaw, canZero);
    const allZeros = await zeroStore.list();
    const economies = getEconomiesView({
      zeros: allZeros,
      events,
      substance: eff.substance,
      timeZone: tz,
      consoHabituelleJour: eff.consoHabituelleJour,
      prixUnitaire: eff.prixUnitaire,
      now,
    });
    const rappels = await createIdbRappelStore().list();
    const due = listDueRappels(rappels, {
      minuteOfDay: localMinuteOfDay(now, tz),
      localDate: today,
    });
    const essaiFinDue = listDueFinEssai(
      await createIdbEssaiFinStore().list(),
      now,
    );
    if (essaiFinDue.some((r) => r.pushRequested)) {
      void requestFlushEssaiFinPush().catch(() => {});
    }
    mount.appendChild(
      buildDashboard(
        profile,
        eff,
        conso7,
        store,
        checkin,
        checkinStore,
        today,
        zero,
        zeroStore,
        canZero,
        events,
        tz,
        due,
        rappels.length,
        essaiFinDue,
        economies,
      ),
    );
  }

  /**
   * @param {import('./coach-profile.js').CoachProfile} profile
   * @param {import('./coach-profile.js').CoachProfile} eff
   * @param {number} conso7
   * @param {import('./coach-profile.js').ProfileStore} store
   * @param {CoachCheckin|null} checkin
   * @param {ReturnType<typeof createIdbCheckinStore>} checkinStore
   * @param {string} today
   * @param {CoachZeroDay|null} zero
   * @param {ReturnType<typeof createIdbZeroStore>} zeroStore
   * @param {boolean} canZero
   * @param {{ type?: string, ts: number }[]} events
   * @param {string} tz
   * @param {import('./coach-followup.js').CoachRappel[]} due
   * @param {number} rappelCount
   * @param {import('./coach-followup.js').CoachEssaiFinRappel[]} essaiFinDue
   * @param {import('./coach-economies.js').EconomiesView} [economies]
   */
  function buildDashboard(
    profile,
    eff,
    conso7,
    store,
    checkin,
    checkinStore,
    today,
    zero,
    zeroStore,
    canZero,
    events,
    tz,
    due,
    rappelCount,
    essaiFinDue = [],
    economies = {
      confirmedCount: 0,
      eligible: false,
      euros: null,
      emptyLabel: 'Dès 7/7 confirmés',
    },
  ) {
    const grid = document.createElement('div');
    grid.className = 'coach-dash';
    grid.setAttribute('role', 'region');
    grid.setAttribute('aria-label', 'Tableau de bord Coach');

    const openRappels = () => {
      closeSheet();
      rappelsSheet.close();
      void rappelsSheet.open();
    };

    if (essaiFinDue.length > 0) {
      grid.appendChild(
        buildDueFinEssaiBanner({
          due: essaiFinDue,
          actionLabel: (id) => {
            const hit = CATALOGUE.find((x) => x.id === id);
            return hit ? hit.label : id;
          },
          onResume: (row) => {
            void envieSheet.resumeRetourFromFinEssai({
              actionId: row.actionId,
              envieId: row.envieId,
              essaiId: row.essaiId,
              finRappelId: row.id,
            });
          },
        }),
      );
    }

    if (due.length > 0) {
      grid.appendChild(
        buildDueRappelsBanner({
          due,
          onManage: openRappels,
          onAck: (id) => {
            void (async () => {
              try {
                await acknowledgeRappel(createIdbRappelStore(), id, today);
                document.dispatchEvent(new Event('conso:coach-changed'));
              } catch {
                toast?.('Acquittement impossible');
              }
            })();
          },
        }),
      );
    } else {
      grid.appendChild(
        buildRappelsManageButton({ onManage: openRappels, count: rappelCount }),
      );
    }

    const whyPanel = document.createElement('div');
    whyPanel.className = 'coach-dash-why';
    const why = document.createElement('p');
    const text = String(eff.pourquoi || '').trim();
    why.textContent = text ? '« ' + text + ' »' : '';
    whyPanel.appendChild(why);
    whyPanel.appendChild(
      buildEnvieCta({
        onOpen: () => {
          closeSheet();
          void envieSheet.open();
        },
      }),
    );

    const slots = document.createElement('div');
    slots.className = 'coach-dash-slots';

    slots.appendChild(
      slot(
        '7 jours',
        `${conso7} ${coachConsoUnitLabel(eff.substance, conso7)}`,
        false,
        true,
      ),
    );

    slots.appendChild(
      buildCheckinSlot(eff.substance, today, checkin, checkinStore),
    );

    if (eff.mode === 'arret') {
      slots.appendChild(buildCompteurSlot(profile, store));
    } else {
      slots.appendChild(buildObjectifSlot(profile, conso7, store));
    }
    slots.appendChild(
      buildZeroSlot(eff.substance, today, zero, zeroStore, canZero, events, tz),
    );
    slots.appendChild(buildEconomiesSlot(economies));

    grid.append(whyPanel, slots);
    return grid;
  }

  /**
   * Slot Économies — ticks 7/7 (variante B, CONSO-35 / CONSO-76).
   * @param {import('./coach-economies.js').EconomiesView} view
   */
  function buildEconomiesSlot(view) {
    const el = document.createElement('div');
    el.className =
      'coach-dash-slot coach-eco-slot' + (view.eligible ? ' is-ready' : '');

    const top = document.createElement('div');
    top.className = 'coach-eco-top';
    const name = document.createElement('span');
    name.className = 'coach-dash-name';
    name.textContent = 'Économies';
    const right = document.createElement('span');
    if (view.eligible) {
      right.className = 'coach-eco-amount';
      right.append(document.createTextNode(String(view.euros ?? 0)));
      const unit = document.createElement('span');
      unit.className = 'unit';
      unit.textContent = '€';
      right.appendChild(unit);
    } else {
      right.className = 'coach-eco-count';
      right.textContent = view.confirmedCount + '/7';
    }
    top.append(name, right);

    const ticks = document.createElement('div');
    ticks.className = 'coach-eco-ticks';
    ticks.setAttribute('role', 'img');
    ticks.setAttribute(
      'aria-label',
      view.confirmedCount + ' sur 7 jours zéro confirmés',
    );
    for (let i = 0; i < 7; i++) {
      const t = document.createElement('span');
      t.className =
        'coach-eco-tick' + (i < view.confirmedCount ? ' is-on' : '');
      ticks.appendChild(t);
    }
    el.append(top, ticks);

    if (!view.eligible) {
      const hint = document.createElement('div');
      hint.className = 'coach-eco-hint';
      hint.textContent = view.emptyLabel;
      el.appendChild(hint);
    }
    return el;
  }

  /**
   * Variante B — pastille compacte dans le slot (CONSO-28 / CONSO-63).
   * @param {import('./coach-profile.js').CoachSubstance} substance
   * @param {string} today
   * @param {CoachZeroDay|null} zero
   * @param {ReturnType<typeof createIdbZeroStore>} zeroStore
   * @param {boolean} canZero
   * @param {{ type?: string, ts: number }[]} events
   * @param {string} tz
   */
  function buildZeroSlot(substance, today, zero, zeroStore, canZero, events, tz) {
    const confirmed = Boolean(effectiveZeroDay(zero, canZero));
    const obj = document.createElement('div');
    obj.className =
      'coach-dash-slot coach-zero-slot' +
      (confirmed ? ' is-confirmed' : '') +
      (!confirmed && !canZero ? ' is-blocked' : '');

    const meta = document.createElement('div');
    meta.className = 'coach-zero-meta';
    const name = document.createElement('span');
    name.className = 'coach-dash-name';
    name.textContent = 'Zéro';
    const status = document.createElement('div');
    status.className = 'coach-zero-status';
    status.textContent = confirmed
      ? 'Confirmé aujourd’hui'
      : canZero
        ? 'Non confirmé'
        : 'Impossible avec une conso';
    meta.append(name, status);

    const live = document.createElement('span');
    live.className = 'coach-zero-live';
    live.setAttribute('aria-live', 'polite');
    live.textContent = confirmed
      ? 'Jour zéro confirmé'
      : canZero
        ? 'Pas de Jour zéro'
        : 'Zéro bloqué : consommation aujourd’hui';

    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'coach-zero-chip' + (confirmed ? ' is-on' : '');
    if (confirmed) {
      chip.textContent = 'Annuler';
      chip.setAttribute('aria-pressed', 'true');
      chip.addEventListener('click', () => {
        void (async () => {
          await clearZeroDayForLocalDate(zeroStore, substance, today);
          document.dispatchEvent(new Event('conso:coach-changed'));
        })();
      });
    } else {
      chip.textContent = 'Zéro aujourd’hui';
      chip.setAttribute('aria-pressed', 'false');
      chip.disabled = !canZero;
      if (!canZero) {
        chip.title = 'Impossible : conso déjà notée aujourd’hui';
      }
      chip.addEventListener('click', () => {
        void (async () => {
          const row = await confirmZeroDay(
            zeroStore,
            { substance, localDate: today },
            events,
            tz,
          );
          if (!row) return;
          document.dispatchEvent(new Event('conso:coach-changed'));
        })();
      });
    }

    obj.append(meta, live, chip);
    return obj;
  }

  /**
   * @param {import('./coach-profile.js').CoachSubstance} substance
   * @param {string} today
   * @param {CoachCheckin|null} checkin
   * @param {ReturnType<typeof createIdbCheckinStore>} checkinStore
   */
  function buildCheckinSlot(substance, today, checkin, checkinStore) {
    const level = checkin?.level || null;
    const note = typeof checkin?.note === 'string' ? checkin.note : '';

    const obj = document.createElement('div');
    obj.className = 'coach-dash-slot coach-ck-slot';

    const top = document.createElement('div');
    top.className = 'coach-ck-top';
    const name = document.createElement('span');
    name.className = 'coach-dash-name';
    name.textContent = 'Check-in';
    const hint = document.createElement('span');
    hint.className = 'coach-ck-hint';
    hint.textContent = level
      ? 'Modifiable aujourd’hui'
      : 'Comment ça s’est passé ?';
    top.append(name, hint);

    const live = document.createElement('span');
    live.className = 'coach-ck-live';
    live.setAttribute('aria-live', 'polite');
    live.textContent = level
      ? 'Check-in : ' + checkinLevelLabel(level)
      : 'Pas encore de check-in';

    const grid = document.createElement('div');
    grid.className = 'coach-ck-grid';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Comment ça s’est passé');

    for (const lv of CHECKIN_LEVELS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'coach-ck-pill' + (level === lv.id ? ' is-on' : '');
      b.textContent = lv.label;
      b.setAttribute('aria-pressed', level === lv.id ? 'true' : 'false');
      b.addEventListener('click', () => {
        void (async () => {
          await upsertCheckin(checkinStore, {
            substance,
            localDate: today,
            level: lv.id,
          });
          document.dispatchEvent(new Event('conso:coach-changed'));
        })();
      });
      grid.appendChild(b);
    }

    obj.append(top, live, grid);

    if (level) {
      const ta = document.createElement('textarea');
      ta.className = 'coach-ck-note';
      ta.rows = 2;
      ta.placeholder = 'Note optionnelle…';
      ta.value = note;
      ta.setAttribute('aria-label', 'Note du check-in');

      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'btn btn-primary coach-ck-save';
      save.textContent = 'Enregistrer la note';
      save.addEventListener('click', () => {
        void (async () => {
          await upsertCheckin(checkinStore, {
            substance,
            localDate: today,
            level,
            note: String(ta.value || '').trim(),
          });
          document.dispatchEvent(new Event('conso:coach-changed'));
        })();
      });
      obj.append(ta, save);
    }

    return obj;
  }

  /**
   * @param {import('./coach-profile.js').CoachProfile} profile
   * @param {import('./coach-profile.js').ProfileStore} store
   */
  function buildCompteurSlot(profile, store) {
    const now = Date.now();
    const debut =
      typeof profile.debutAbstinence === 'number' &&
      Number.isFinite(profile.debutAbstinence)
        ? profile.debutAbstinence
        : now;
    const e = formatElapsed(debut, now);
    const atZero = e.j === 0 && e.h === 0 && e.m === 0;

    const obj = document.createElement('div');
    obj.className = 'coach-dash-slot coach-cmp-slot';

    const top = document.createElement('div');
    top.className = 'coach-cmp-top';
    const name = document.createElement('span');
    name.className = 'coach-dash-name';
    name.textContent = 'Compteur';
    const hint = document.createElement('span');
    hint.className = 'coach-cmp-hint';
    hint.textContent = 'Corriger le début';
    top.append(name, hint);

    const live = document.createElement('span');
    live.className = 'coach-cmp-live';
    live.setAttribute('aria-live', 'polite');
    live.textContent = 'Temps d’arrêt : ' + labelElapsed(e);

    const units = document.createElement('div');
    units.className = 'coach-cmp-units';
    units.setAttribute('role', 'group');
    units.setAttribute('aria-label', 'Temps d’arrêt');

    /** @type {Array<['j'|'h'|'m', number, string]>} */
    const cols = [
      ['j', e.j, 'jours'],
      ['h', e.h, 'heures'],
      ['m', e.m, 'min'],
    ];
    for (const [unit, n, label] of cols) {
      const box = document.createElement('div');
      box.className = 'coach-cmp-unit';

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'coach-cmp-spin';
      up.setAttribute('aria-label', 'Augmenter ' + label);
      up.appendChild(chevronSvg('up'));
      up.addEventListener('click', () => {
        void (async () => {
          await nudgeElapsedUnit(store, unit, 1);
          document.dispatchEvent(new Event('conso:coach-changed'));
        })();
      });

      const num = document.createElement('span');
      num.className = 'coach-cmp-n';
      num.textContent = String(n);
      num.setAttribute('aria-hidden', 'true');

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'coach-cmp-spin';
      down.setAttribute('aria-label', 'Diminuer ' + label);
      down.appendChild(chevronSvg('down'));
      down.disabled = atZero;
      down.addEventListener('click', () => {
        void (async () => {
          await nudgeElapsedUnit(store, unit, -1);
          document.dispatchEvent(new Event('conso:coach-changed'));
        })();
      });

      const u = document.createElement('span');
      u.className = 'coach-cmp-u';
      u.textContent = label;
      box.append(up, num, down, u);
      units.appendChild(box);
    }

    obj.append(top, live, units);
    return obj;
  }

  /**
   * @param {'up'|'down'} dir
   */
  function chevronSvg(dir) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute(
      'd',
      dir === 'up' ? 'M3.5 10.5 L8 6 L12.5 10.5' : 'M3.5 5.5 L8 10 L12.5 5.5',
    );
    svg.appendChild(path);
    return svg;
  }

  /**
   * @param {import('./coach-profile.js').CoachProfile} profile
   * @param {number} conso7
   * @param {import('./coach-profile.js').ProfileStore} store
   */
  function buildObjectifSlot(profile, conso7, store) {
    const active = getEffectiveObjectif(profile);
    const pending =
      typeof profile.pendingObjectifPlafond === 'number' &&
      Number.isFinite(profile.pendingObjectifPlafond)
        ? profile.pendingObjectifPlafond
        : null;
    const shown = pending != null ? pending : active;

    const obj = document.createElement('div');
    obj.className =
      'coach-dash-slot coach-obj-slot' + (pending != null ? ' is-pending' : '');

    const top = document.createElement('div');
    top.className = 'coach-obj-top';
    const name = document.createElement('span');
    name.className = 'coach-dash-name';
    name.textContent = 'Objectif';

    const controls = document.createElement('div');
    controls.className = 'coach-obj-controls';

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'coach-obj-round';
    minus.setAttribute('aria-label', 'Baisser le plafond');
    minus.textContent = '−';
    minus.addEventListener('click', () => {
      void nudge(store, (pending ?? active ?? 0) - 1);
    });

    const ratioHit = document.createElement('button');
    ratioHit.type = 'button';
    ratioHit.className = 'coach-obj-ratio';
    ratioHit.title = 'Ajuster le plafond';
    const left = document.createElement('span');
    left.textContent = String(conso7);
    const slash = document.createElement('span');
    slash.className = 'coach-obj-slash';
    slash.textContent = '/';
    const right = document.createElement('span');
    right.className =
      'coach-obj-ceiling' + (pending != null ? ' is-pending' : '');
    right.textContent = shown == null ? '—' : String(shown);
    ratioHit.append(left, slash, right);
    ratioHit.addEventListener('click', () => {
      openSheet(store, shown ?? 0, active ?? 0);
    });

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'coach-obj-round';
    plus.setAttribute('aria-label', 'Augmenter le plafond');
    plus.textContent = '+';
    plus.addEventListener('click', () => {
      void nudge(store, (pending ?? active ?? 0) + 1);
    });

    controls.append(minus, ratioHit, plus);
    top.append(name, controls);
    obj.appendChild(top);

    if (pending != null) {
      const hint = document.createElement('div');
      hint.className = 'coach-obj-hint';
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.textContent = 'Annuler';
      undo.setAttribute('aria-label', 'Annuler le plafond prévu pour demain');
      undo.addEventListener('click', () => {
        void (async () => {
          await cancelPendingObjectif(store);
          document.dispatchEvent(new Event('conso:coach-changed'));
        })();
      });
      hint.appendChild(undo);
      obj.appendChild(hint);
    }

    return obj;
  }

  /**
   * @param {import('./coach-profile.js').ProfileStore} store
   * @param {number} nextPlafond
   */
  async function nudge(store, nextPlafond) {
    const value = Math.max(0, Math.floor(Number(nextPlafond)));
    await schedulePendingObjectif(store, value);
    document.dispatchEvent(new Event('conso:coach-changed'));
  }

  /**
   * @param {import('./coach-profile.js').ProfileStore} store
   * @param {number} draft
   * @param {number} active
   */
  function openSheet(store, draft, active) {
    closeSheet();
    let current = Math.max(0, Math.floor(Number(draft)));

    const backdrop = document.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'coach-obj-sheet-backdrop';
    backdrop.setAttribute('aria-label', 'Fermer');
    backdrop.addEventListener('click', closeSheet);

    const sheet = document.createElement('div');
    sheet.className = 'coach-obj-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Plafond semaine');

    const h2 = document.createElement('h2');
    h2.textContent = 'Plafond semaine';
    const muted = document.createElement('p');
    muted.className = 'muted';
    muted.textContent =
      'Effet demain. Aujourd’hui reste à ' + active + '.';

    const big = document.createElement('div');
    big.className = 'coach-obj-sheet-big';
    big.textContent = String(current);

    const step = document.createElement('div');
    step.className = 'coach-obj-sheet-stepper';
    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'coach-obj-round';
    minus.setAttribute('aria-label', 'Baisser');
    minus.textContent = '−';
    minus.addEventListener('click', () => {
      current = Math.max(0, current - 1);
      big.textContent = String(current);
    });
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'coach-obj-round';
    plus.setAttribute('aria-label', 'Augmenter');
    plus.textContent = '+';
    plus.addEventListener('click', () => {
      current += 1;
      big.textContent = String(current);
    });
    step.append(minus, plus);

    const actions = document.createElement('div');
    actions.className = 'coach-obj-sheet-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn-primary';
    save.textContent = 'Enregistrer pour demain';
    save.addEventListener('click', () => {
      void (async () => {
        await schedulePendingObjectif(store, current);
        closeSheet();
        document.dispatchEvent(new Event('conso:coach-changed'));
      })();
    });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = 'Fermer';
    cancel.addEventListener('click', closeSheet);
    actions.append(save, cancel);

    sheet.append(h2, muted, big, step, actions);

    sheetRoot = document.createElement('div');
    sheetRoot.className = 'coach-obj-sheet-root';
    sheetRoot.append(backdrop, sheet);
    document.body.appendChild(sheetRoot);
  }

  function closeSheet() {
    if (sheetRoot) {
      sheetRoot.remove();
      sheetRoot = null;
    }
  }

  /**
   * @param {string} name
   * @param {string} main
   * @param {boolean} empty
   * @param {boolean} [primary]
   */
  function slot(name, main, empty, primary) {
    const s = document.createElement('div');
    s.className = 'coach-dash-slot' + (primary ? ' is-primary' : '');
    const n = document.createElement('span');
    n.className = 'coach-dash-name';
    n.textContent = name;
    const v = document.createElement('span');
    v.className = empty ? 'coach-dash-empty' : 'coach-dash-num';
    v.textContent = main;
    s.append(n, v);
    return s;
  }

  await refresh();
  document.addEventListener('conso:synced', () => {
    void refresh();
  });
  document.addEventListener('conso:coach-changed', () => {
    void refresh();
  });
}
