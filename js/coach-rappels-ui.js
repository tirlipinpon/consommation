/**
 * UI Rappels — feuille CRUD (variante A) + helpers push au 1er enabled.
 * ADR 0011 / CONSO-71.
 */
import { supabase } from './supabase-client.js';
import { registerPushSubscription, vapidPublicKeyBytes } from './push-api.js';
import {
  createIdbRappelStore,
  deleteRappelTracking,
  MAX_RAPPELS,
  RAPPEL_KINDS,
  upsertRappel,
} from './coach-followup.js';

/** @type {Record<string, string>} */
export const RAPPEL_KIND_LABELS = {
  checkin: 'Check-in',
  habitude: 'Habitude',
  anticipation: 'Anticipation',
};

/**
 * @param {number} minuteOfDay
 * @returns {string}
 */
export function formatMinuteOfDay(minuteOfDay) {
  const m = Number(minuteOfDay) || 0;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * @param {string} hhmm
 * @returns {number}
 */
export function parseTimeToMinute(hhmm) {
  const raw = String(hhmm || '').trim();
  if (!raw) return NaN;
  const [h, m] = raw.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return NaN;
  return h * 60 + m;
}

/**
 * Demande permission + abonnement si Compte. Ne jette pas : retourne un statut.
 * @returns {Promise<'granted'|'denied'|'unsupported'|'no_compte'|'error'>}
 */
export async function tryEnablePushForRappels() {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return 'unsupported';
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return 'no_compte';

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: vapidPublicKeyBytes(),
    });
    const result = await registerPushSubscription(sub);
    if (!result.ok) {
      return result.error === 'compte_required' ? 'no_compte' : 'error';
    }
    return 'granted';
  } catch {
    return 'error';
  }
}

/**
 * @param {{
 *   toast?: (msg: string) => void,
 *   onChanged?: () => void,
 * }} opts
 */
export function createRappelsSheetController(opts = {}) {
  const toast = opts.toast || (() => {});
  const onChanged = opts.onChanged || (() => {});
  /** @type {'list'|'form'} */
  let phase = 'list';
  /** @type {string|null} */
  let editId = null;
  let askedPush = false;

  function clearHost() {
    document.getElementById('coach-rappels-sheet-host')?.remove();
  }

  function close() {
    clearHost();
    phase = 'list';
    editId = null;
  }

  /**
   * @param {import('./coach-followup.js').CoachRappel[]} rows
   */
  function renderList(rows) {
    clearHost();
    const host = document.createElement('div');
    host.id = 'coach-rappels-sheet-host';

    const backdrop = document.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'coach-settings-backdrop';
    backdrop.setAttribute('aria-label', 'Fermer');
    backdrop.addEventListener('click', close);

    const sheet = document.createElement('div');
    sheet.className = 'coach-settings-sheet coach-rappels-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'coach-rappels-title');

    const grab = document.createElement('div');
    grab.className = 'coach-settings-grab';
    grab.setAttribute('aria-hidden', 'true');

    const title = document.createElement('h2');
    title.id = 'coach-rappels-title';
    title.className = 'coach-onboard-title';
    title.textContent = 'Rappels';

    const lede = document.createElement('p');
    lede.className = 'coach-onboard-lede';
    lede.textContent = `Jusqu’à ${MAX_RAPPELS} intentions quotidiennes · ${rows.length}/${MAX_RAPPELS}`;

    sheet.append(grab, title, lede);

    if (rows.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'coach-rappels-empty';
      empty.textContent =
        'Aucun rappel pour l’instant. Tu peux en ajouter jusqu’à trois.';
      sheet.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'coach-rappels-list';
      for (const r of rows) {
        const row = document.createElement('div');
        row.className = 'coach-rappels-row';
        const meta = document.createElement('div');
        const kind = document.createElement('div');
        kind.className = 'coach-rappels-kind';
        kind.textContent =
          (RAPPEL_KIND_LABELS[r.kind] || r.kind) +
          (r.enabled ? '' : ' · en pause');
        const label = document.createElement('div');
        label.className = 'coach-rappels-label';
        label.textContent = r.label || 'Sans titre';
        const time = document.createElement('div');
        time.className = 'coach-rappels-time';
        time.textContent = formatMinuteOfDay(r.minuteOfDay);
        meta.append(kind, label, time);
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'btn';
        edit.textContent = 'Modifier';
        edit.addEventListener('click', () => {
          phase = 'form';
          editId = r.id;
          void open();
        });
        row.append(meta, edit);
        list.appendChild(row);
      }
      sheet.appendChild(list);
    }

    const actions = document.createElement('div');
    actions.className = 'coach-onboard-actions';
    if (rows.length < MAX_RAPPELS) {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'btn btn-primary';
      add.textContent = 'Ajouter';
      add.addEventListener('click', () => {
        phase = 'form';
        editId = null;
        void open();
      });
      actions.appendChild(add);
    }
    const fermer = document.createElement('button');
    fermer.type = 'button';
    fermer.className = 'btn';
    fermer.textContent = 'Fermer';
    fermer.addEventListener('click', close);
    actions.appendChild(fermer);
    sheet.appendChild(actions);

    host.append(backdrop, sheet);
    document.body.appendChild(host);
  }

  /**
   * @param {import('./coach-followup.js').CoachRappel[]} rows
   * @param {import('./coach-followup.js').CoachRappel|null} current
   */
  function renderForm(rows, current) {
    clearHost();
    const host = document.createElement('div');
    host.id = 'coach-rappels-sheet-host';

    const backdrop = document.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'coach-settings-backdrop';
    backdrop.setAttribute('aria-label', 'Fermer');
    backdrop.addEventListener('click', close);

    const sheet = document.createElement('div');
    sheet.className = 'coach-settings-sheet coach-rappels-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'coach-rappels-title');

    const grab = document.createElement('div');
    grab.className = 'coach-settings-grab';
    grab.setAttribute('aria-hidden', 'true');

    const title = document.createElement('h2');
    title.id = 'coach-rappels-title';
    title.className = 'coach-onboard-title';
    title.textContent = current ? 'Modifier le rappel' : 'Nouveau rappel';

    const lede = document.createElement('p');
    lede.className = 'coach-onboard-lede';
    lede.textContent = current
      ? 'Type, heure et activation.'
      : `${rows.length}/${MAX_RAPPELS} — encore ${MAX_RAPPELS - rows.length} place(s).`;

    const form = document.createElement('form');
    form.className = 'coach-rappels-form';
    form.addEventListener('submit', (e) => e.preventDefault());

    const kindLabel = document.createElement('label');
    kindLabel.textContent = 'Type';
    const kindSel = document.createElement('select');
    kindSel.name = 'kind';
    for (const k of RAPPEL_KINDS) {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = RAPPEL_KIND_LABELS[k] || k;
      if ((current?.kind || 'checkin') === k) opt.selected = true;
      kindSel.appendChild(opt);
    }
    kindLabel.appendChild(kindSel);

    const labLabel = document.createElement('label');
    labLabel.textContent = 'Libellé';
    const labInput = document.createElement('input');
    labInput.name = 'label';
    labInput.maxLength = 48;
    labInput.required = true;
    labInput.value = current?.label || '';
    labInput.placeholder = 'Ex. Anticiper l’apéro';
    labLabel.appendChild(labInput);

    const timeLabel = document.createElement('label');
    timeLabel.textContent = 'Heure';
    const timeInput = document.createElement('input');
    timeInput.type = 'time';
    timeInput.name = 'time';
    timeInput.required = true;
    timeInput.value = formatMinuteOfDay(current?.minuteOfDay ?? 9 * 60);
    timeLabel.appendChild(timeInput);

    const onLabel = document.createElement('label');
    onLabel.className = 'coach-rappels-toggle';
    const onInput = document.createElement('input');
    onInput.type = 'checkbox';
    onInput.name = 'enabled';
    onInput.checked = current ? current.enabled !== false : true;
    onLabel.append(onInput, document.createTextNode(' Activé'));

    form.append(kindLabel, labLabel, timeLabel, onLabel);

    const actions = document.createElement('div');
    actions.className = 'coach-onboard-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn-primary';
    save.textContent = 'Enregistrer';
    save.addEventListener('click', () => {
      void (async () => {
        const store = createIdbRappelStore();
        const enabled = onInput.checked;
        try {
          if (enabled && !askedPush) {
            askedPush = true;
            const status = await tryEnablePushForRappels();
            if (status === 'denied') {
              toast('Notifications refusées — rappels à l’ouverture seulement');
            } else if (status === 'no_compte') {
              toast('Sans compte : rappels locaux à l’ouverture');
            } else if (status === 'granted') {
              toast('Notifications activées');
            }
          }
          if (!String(timeInput.value || '').trim()) {
            toast('Choisis une heure');
            return;
          }
          const minuteOfDay = parseTimeToMinute(timeInput.value);
          if (!Number.isFinite(minuteOfDay) || minuteOfDay < 0 || minuteOfDay >= 1440) {
            toast('Heure invalide');
            return;
          }
          await upsertRappel(store, {
            id: current?.id,
            kind: kindSel.value,
            label: labInput.value.trim() || 'Sans titre',
            minuteOfDay,
            enabled,
            lastAckLocalDate: current?.lastAckLocalDate,
          });
          onChanged();
          phase = 'list';
          editId = null;
          await open();
        } catch (err) {
          const msg = err?.message || '';
          toast(
            msg.includes('plafond')
              ? 'Maximum 3 rappels'
              : msg.includes('kind')
                ? 'Type de rappel invalide'
                : 'Impossible d’enregistrer',
          );
        }
      })();
    });
    actions.appendChild(save);

    if (current) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn';
      del.textContent = 'Supprimer';
      del.addEventListener('click', () => {
        void (async () => {
          try {
            await deleteRappelTracking(createIdbRappelStore(), current.id);
            onChanged();
            phase = 'list';
            editId = null;
            await open();
          } catch {
            toast('Suppression impossible');
          }
        })();
      });
      actions.appendChild(del);
    }

    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn';
    back.textContent = 'Retour';
    back.addEventListener('click', () => {
      phase = 'list';
      editId = null;
      void open();
    });
    actions.appendChild(back);

    sheet.append(grab, title, lede, form, actions);
    host.append(backdrop, sheet);
    document.body.appendChild(host);
  }

  async function open() {
    const rows = await createIdbRappelStore().list();
    rows.sort((a, b) => Number(a.minuteOfDay) - Number(b.minuteOfDay));
    if (phase === 'form') {
      const current = editId ? rows.find((r) => r.id === editId) || null : null;
      renderForm(rows, current);
    } else {
      renderList(rows);
    }
  }

  return { open, close };
}

/**
 * Bannière Rappels dus sous le hero (variante A / CONSO-72).
 * @param {{
 *   due: import('./coach-followup.js').CoachRappel[],
 *   onAck: (id: string) => void,
 *   onManage: () => void,
 * }} opts
 */
export function buildDueRappelsBanner({ due, onAck, onManage }) {
  const aside = document.createElement('aside');
  aside.className = 'coach-rappels-due';
  aside.setAttribute('aria-live', 'polite');

  const h = document.createElement('h3');
  h.className = 'coach-rappels-due-title';
  h.textContent = 'Rappels dus';

  const lede = document.createElement('p');
  lede.className = 'coach-rappels-due-lede';
  lede.textContent = 'À faire pour aujourd’hui — même sans notification.';

  aside.append(h, lede);

  for (const r of due) {
    const row = document.createElement('div');
    row.className = 'coach-rappels-due-item';
    const meta = document.createElement('div');
    const kind = document.createElement('div');
    kind.className = 'coach-rappels-kind';
    kind.textContent = RAPPEL_KIND_LABELS[r.kind] || r.kind;
    const label = document.createElement('strong');
    label.className = 'coach-rappels-label';
    label.textContent = r.label || 'Sans titre';
    const time = document.createElement('div');
    time.className = 'coach-rappels-time';
    time.textContent = formatMinuteOfDay(r.minuteOfDay);
    meta.append(kind, label, time);
    const ack = document.createElement('button');
    ack.type = 'button';
    ack.className = 'btn btn-primary';
    ack.textContent = 'Acquitter';
    ack.addEventListener('click', () => onAck(r.id));
    row.append(meta, ack);
    aside.appendChild(row);
  }

  const manage = document.createElement('button');
  manage.type = 'button';
  manage.className = 'btn coach-rappels-manage';
  manage.textContent = 'Gérer les rappels';
  manage.addEventListener('click', onManage);
  aside.appendChild(manage);

  return aside;
}

/**
 * Bouton d’entrée quand aucun dû (toujours accessible).
 * @param {{ onManage: () => void, count: number }} opts
 */
/**
 * Bannière Rappel fin d’essai dû (variante A) — sous le hero.
 * @param {{
 *   due: import('./coach-followup.js').CoachEssaiFinRappel[],
 *   actionLabel: (actionId: string) => string,
 *   onResume: (row: import('./coach-followup.js').CoachEssaiFinRappel) => void,
 * }} opts
 */
export function buildDueFinEssaiBanner({ due, actionLabel, onResume }) {
  const aside = document.createElement('aside');
  aside.className = 'coach-essai-fin-due';
  aside.setAttribute('aria-live', 'polite');

  const h = document.createElement('h3');
  h.className = 'coach-essai-fin-due-title';
  h.textContent =
    due.length > 1 ? 'Essais terminés' : 'Ton essai est terminé';

  const lede = document.createElement('p');
  lede.className = 'coach-essai-fin-due-lede';
  lede.textContent = 'Tu avais demandé un rappel de fin — dis-nous si ça a aidé.';

  aside.append(h, lede);

  for (const row of due) {
    const item = document.createElement('div');
    item.className = 'coach-essai-fin-due-item';
    const meta = document.createElement('div');
    const label = document.createElement('strong');
    label.textContent = actionLabel(row.actionId) || row.actionId;
    meta.appendChild(label);
    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'btn btn-accent';
    cta.textContent = 'Donner mon retour';
    cta.addEventListener('click', () => onResume(row));
    item.append(meta, cta);
    aside.appendChild(item);
  }

  return aside;
}

export function buildRappelsManageButton({ onManage, count }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn coach-rappels-manage-entry';
  btn.textContent =
    count > 0 ? `Rappels (${count}/${MAX_RAPPELS})` : 'Rappels';
  btn.addEventListener('click', onManage);
  return btn;
}
