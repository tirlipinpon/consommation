/**
 * UI « J’ai envie » → propositions → essai → retour → plan
 * (CONSO-30/31 + CONSO-32 variante A anneau ; ADR 0006/0007/0009/0010).
 */
import {
  CATALOGUE,
  CATALOGUE_IDS,
  catalogueDureeMinutes,
} from './coach-catalogue.js';
import { isDictationSupported, startDictation } from './coach-dictation.js';
import {
  abandonEnvie,
  abandonOpenEnvies,
  acceptPlan,
  createIdbEnvieStore,
  createIdbPlanStore,
  createIdbPropStore,
  getActivePlan,
  openEnvie,
  saveProposition,
  setEnvieLieu,
  validateEnvie,
} from './coach-flow.js';
import {
  cancelFinEssaiRappel,
  consumeFinEssaiRappel,
  createFinEssaiRappel,
  createIdbEssaiFinStore,
  createIdbEssaiStore,
  createIdbRetourStore,
  deposerRetourEssai,
  retrouverEssai,
  startEssai,
  upsertRetour,
  VERDICT_LABELS,
} from './coach-followup.js';
import { tryEnablePushForRappels } from './coach-rappels-ui.js';
import { requestCoachPropose } from './coach-propose-api.js';
import { requestFlushEssaiFinPush } from './push-api.js';
import {
  findLatestEdgeProposition,
  resolveDisplayProposeIds,
} from './coach-propose-resolve.js';
import { formatJustificationPhrase, orderProposeFromSituations } from './coach-propose-justifications.js';
import {
  isQuotaExhaustedKnown,
  markQuotaExhausted,
} from './coach-quota-session.js';
import { AUDIO_SPEECH_BROWSER } from './privacy-copy.js';
import { supabase } from './supabase-client.js';
import { requestMemoryIndex } from './admin-memory-optin.js';

/** @param {number} sec */
function formatMmSs(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * @param {string} id
 */
function catalogueLabel(id) {
  const hit = CATALOGUE.find((x) => x.id === id);
  return hit ? hit.label : id;
}

/**
 * Catalogue d’abord, sinon libellé d’un Plan local (liste perso / action renommée).
 * @param {Map<string, string>} [planLabels]
 */
function makeActionLabelResolver(planLabels) {
  return (id) => {
    const fromPlan = planLabels?.get(String(id));
    if (fromPlan) return fromPlan;
    return catalogueLabel(id);
  };
}

async function loadPlanLabelMap() {
  /** @type {Map<string, string>} */
  const map = new Map();
  try {
    const plans = await createIdbPlanStore().list();
    for (const p of plans || []) {
      const id = String(p?.actionId || '');
      const lib = String(p?.libelle || '').trim();
      if (id && lib && !map.has(id)) map.set(id, lib);
    }
  } catch {
    /* IndexedDB indisponible : catalogue seul */
  }
  return map;
}

/**
 * @param {{
 *   toast?: (msg: string) => void,
 *   getProposeContext?: () => Promise<{
 *     substance: string,
 *     timezone: string,
 *     mode?: string,
 *     consoHabituelleJour?: number,
 *     objectifSemaine?: number,
 *     debutAbstinence?: number,
 *     conso7jConfirmes?: number,
 *     idsListePerso?: string[],
 *   }|null>,
 * }} [opts]
 */
export function createEnvieSheetController(opts = {}) {
  const toast = typeof opts.toast === 'function' ? opts.toast : () => {};
  const getProposeContext =
    typeof opts.getProposeContext === 'function'
      ? opts.getProposeContext
      : async () => null;

  /** @type {HTMLElement | null} */
  let host = null;
  /** @type {string | null} */
  let activeEnvieId = null;
  /** @type {string | null} */
  let activePropositionId = null;
  /** @type {string[]} */
  let proposedIds = [];
  /** @type {string | null} */
  let selectedActionId = null;
  /** @type {'envie'|'propose'|'essai'|'retour'|'plan'} */
  let step = 'envie';
  /** @type {ReturnType<typeof startDictation> | null} */
  let dictation = null;
  /** @type {Promise<void> | null} */
  let openLock = null;
  let privacyShown = false;
  /** @type {ReturnType<typeof setInterval> | null} */
  let essaiTimerId = null;
  /** @type {string | null} */
  let activeFinEssaiId = null;
  /** @type {string | null} */
  let activeEssaiId = null;
  /** @type {string | null} */
  let activeSubstance = null;
  /** @type {string | null} */
  let activeLocalDate = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let finPushTimerId = null;

  function clearEssaiTimer() {
    if (essaiTimerId != null) {
      clearInterval(essaiTimerId);
      essaiTimerId = null;
    }
    if (finPushTimerId != null) {
      clearTimeout(finPushTimerId);
      finPushTimerId = null;
    }
  }

  /**
   * Lien figé pour un essai : rien n’est inventé si un champ manque.
   * @param {string} envieId
   * @param {string} actionId
   */
  function lienPourEssai(envieId, actionId) {
    return {
      envieId,
      actionId,
      ...(activePropositionId ? { propositionId: activePropositionId } : {}),
      ...(activeSubstance ? { substance: activeSubstance } : {}),
      ...(activeLocalDate ? { localDate: activeLocalDate } : {}),
    };
  }

  async function clearActiveFinEssai() {
    const id = activeFinEssaiId;
    activeFinEssaiId = null;
    if (!id) return;
    try {
      await cancelFinEssaiRappel(createIdbEssaiFinStore(), id);
    } catch {
      /* ignore */
    }
  }

  function clearDom() {
    stopDictation();
    clearEssaiTimer();
    host?.remove();
    host = null;
  }

  function stopDictation() {
    dictation?.stop();
    dictation = null;
  }

  /**
   * @param {{ silent?: boolean }} [o]
   */
  async function abandonActive(o = {}) {
    const id = activeEnvieId;
    activeEnvieId = null;
    activePropositionId = null;
    activeEssaiId = null;
    activeSubstance = null;
    activeLocalDate = null;
    proposedIds = [];
    selectedActionId = null;
    step = 'envie';
    privacyShown = false;
    await clearActiveFinEssai();
    clearDom();
    if (!id) return;
    const store = createIdbEnvieStore();
    const all = await store.list();
    const cur = all.find((r) => r.id === id);
    if (cur?.status === 'ouverte') {
      await abandonEnvie(store, id);
      if (!o.silent) toast('Envie abandonnée');
    } else if (!o.silent) {
      toast('Parcours annulé — plan actif inchangé');
    }
  }

  function open() {
    if (openLock) return openLock;
    openLock = (async () => {
      await abandonActive({ silent: true });
      const store = createIdbEnvieStore();
      await abandonOpenEnvies(store);
      const row = await openEnvie(store);
      activeEnvieId = row.id;
      step = 'envie';
      renderEnvie('');
    })().finally(() => {
      openLock = null;
    });
    return openLock;
  }

  /**
   * @param {string} draft
   */
  function renderEnvie(draft) {
    clearDom();
    host = document.createElement('div');
    host.id = 'coach-envie-flow-host';
    host.className = 'coach-flow-full';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-labelledby', 'coach-envie-title');

    const header = document.createElement('header');
    header.className = 'coach-flow-full-header';
    const titles = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'coach-envie-title';
    title.className = 'coach-onboard-title';
    title.textContent = 'J’ai envie';
    const lede = document.createElement('p');
    lede.className = 'coach-onboard-lede';
    lede.textContent =
      'Dicte ou tape. Rien n’est enregistré tant que tu ne valides pas.';
    titles.append(title, lede);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'coach-flow-full-close';
    close.setAttribute('aria-label', 'Abandonner l’envie');
    close.textContent = '×';
    close.addEventListener('click', () => {
      void abandonActive();
    });
    header.append(titles, close);

    const dictRow = document.createElement('div');
    dictRow.className = 'coach-envie-dict-row';
    const dictBtn = document.createElement('button');
    dictBtn.type = 'button';
    dictBtn.className = 'btn coach-envie-dict-btn';
    dictBtn.textContent = isDictationSupported() ? 'Dicter' : 'Dictée indisponible';
    dictBtn.disabled = !isDictationSupported();
    dictRow.appendChild(dictBtn);

    const privacy = document.createElement('p');
    privacy.className = 'coach-envie-privacy';
    privacy.hidden = !privacyShown;
    privacy.textContent = AUDIO_SPEECH_BROWSER;

    const ta = document.createElement('textarea');
    ta.className = 'coach-envie-draft';
    ta.setAttribute('aria-label', 'Texte de l’envie');
    ta.placeholder = 'Ex. pause café, stress…';
    ta.rows = 5;
    ta.value = draft;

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
    submit.disabled = !ta.value.trim();

    const syncDisabled = () => {
      submit.disabled = !ta.value.trim();
    };
    ta.addEventListener('input', syncDisabled);

    dictBtn.addEventListener('click', () => {
      privacyShown = true;
      privacy.hidden = false;
      if (dictation) {
        stopDictation();
        dictBtn.textContent = 'Dicter';
        return;
      }
      dictBtn.textContent = 'Écoute…';
      dictation = startDictation({
        onPartial: (t) => {
          ta.value = (ta.dataset.base || ta.value.replace(/\s*$/, '') + ' ' + t).trim();
          syncDisabled();
        },
        onFinal: (t) => {
          const base = ta.dataset.base || '';
          const next = (base ? base + ' ' : '') + t;
          ta.value = next.trim();
          ta.dataset.base = ta.value;
          syncDisabled();
        },
        onError: () => {
          stopDictation();
          dictBtn.textContent = 'Dicter';
          toast('Dictée interrompue');
        },
        onEnd: () => {
          dictation = null;
          dictBtn.textContent = 'Dicter';
        },
      });
      ta.dataset.base = ta.value.trim();
    });

    submit.addEventListener('click', () => {
      void (async () => {
        stopDictation();
        const id = activeEnvieId;
        if (!id) return;
        const store = createIdbEnvieStore();
        const saved = await validateEnvie(store, id, ta.value);
        if (!saved) {
          syncDisabled();
          return;
        }
        await showPropose(saved);
      })();
    });

    actions.append(cancel, submit);
    host.append(header, dictRow, privacy, ta, actions);
    document.body.appendChild(host);
    ta.focus();
  }

  /**
   * @param {import('./coach-flow.js').CoachEnvie} envie
   */
  async function showPropose(envie) {
    step = 'propose';
    clearDom();
    host = document.createElement('div');
    host.id = 'coach-envie-flow-host';
    host.className = 'coach-flow-full';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-labelledby', 'coach-propose-title');

    const header = document.createElement('header');
    header.className = 'coach-flow-full-header';
    const titles = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'coach-propose-title';
    title.className = 'coach-onboard-title';
    title.textContent = 'Trois pistes';
    const lede = document.createElement('p');
    lede.className = 'coach-onboard-lede';
    lede.textContent = 'Chargement des propositions…';
    titles.append(title, lede);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'coach-flow-full-close';
    close.setAttribute('aria-label', 'Fermer');
    close.textContent = '×';
    close.addEventListener('click', () => {
      void abandonActive();
    });
    header.append(titles, close);
    host.appendChild(header);
    document.body.appendChild(host);

    const ctx = await getProposeContext();
    if (!ctx?.substance || !ctx?.timezone) {
      lede.textContent = 'Profil Coach introuvable — impossible de proposer.';
      toast('Contexte Coach manquant');
      const actionsOnly = document.createElement('div');
      actionsOnly.className = 'coach-onboard-actions';
      const fermerEarly = document.createElement('button');
      fermerEarly.type = 'button';
      fermerEarly.className = 'btn';
      fermerEarly.textContent = 'Fermer';
      fermerEarly.addEventListener('click', () => {
        void abandonActive();
      });
      actionsOnly.appendChild(fermerEarly);
      host.appendChild(actionsOnly);
      return;
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const hasAuth = Boolean(sessionData.session?.access_token);
    let localDate = new Date().toISOString().slice(0, 10);
    try {
      localDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: ctx.timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch {
      /* keep ISO slice */
    }
    activeSubstance = ctx.substance;
    activeLocalDate = localDate;
    const summary = {
      substance: ctx.substance,
      timezone: ctx.timezone,
      localDate,
      texteEnvieValide: String(envie.texteValide || ''),
      idsCatalogueAutorises: CATALOGUE_IDS,
      idsListePerso: ctx.idsListePerso || [],
      mode: ctx.mode,
      consoHabituelleJour: ctx.consoHabituelleJour,
      objectifSemaine: ctx.objectifSemaine,
      debutAbstinence: ctx.debutAbstinence,
      conso7jConfirmes: ctx.conso7jConfirmes,
      ...(envie.id ? { excludeSourceId: envie.id } : {}),
    };

    const propStore = createIdbPropStore();
    const existingProps = await propStore.list();
    const lastEdge = findLatestEdgeProposition(existingProps, {
      localDate,
      substance: ctx.substance,
    });
    const userId = sessionData.session?.user?.id || undefined;
    const quotaKey = { userId, substance: ctx.substance, localDate };
    const quotaKnown = isQuotaExhaustedKnown(quotaKey);
    const planLabels = await loadPlanLabelMap();
    const resolveLabel = makeActionLabelResolver(planLabels);

    const resolved = await resolveDisplayProposeIds({
      hasAuth,
      requestPropose: requestCoachPropose,
      summary,
      idempotencyKey: `envie-propose-${envie.id}`,
      quotaKnownExhausted: quotaKnown,
      lastEdgeIds: lastEdge?.ids || [],
      lastEdgeJustifications: lastEdge?.justifications || [],
      onQuotaExhausted: () => markQuotaExhausted(quotaKey),
    });

    /** @type {import('./coach-flow.js').PropositionSource} */
    let propSource = 'catalogue';
    let replayIds = [];
    /** @type {import('./coach-propose-justifications.js').JustificationFacts[]} */
    let justifications = [];
    /** @type {import('./coach-flow.js').CoachProposition['similarStatus']} */
    let similarStatus = resolved.similarStatus || 'skipped';

    if (resolved.source === 'edge' && resolved.ids.length) {
      proposedIds = resolved.ids;
      propSource = 'edge';
      justifications = resolved.justifications || [];
      similarStatus = resolved.similarStatus || 'skipped';
    } else if (resolved.source === 'quota_replay') {
      propSource = 'quota_replay';
      replayIds = [...resolved.ids];
      proposedIds = [...CATALOGUE_IDS];
      justifications = resolved.justifications || [];
      similarStatus = lastEdge?.similarStatus || 'skipped';
      markQuotaExhausted(quotaKey);
    } else {
      proposedIds = [...CATALOGUE_IDS];
      propSource = 'catalogue';
      justifications = [];
      similarStatus = 'skipped';
    }

    const idsToPersist =
      propSource === 'quota_replay' && replayIds.length
        ? replayIds
        : proposedIds;

    const prop = await saveProposition(propStore, {
      envieId: envie.id,
      catalogueIds: idsToPersist.filter((id) => CATALOGUE_IDS.includes(id)),
      persoIds: idsToPersist.filter((id) => !CATALOGUE_IDS.includes(id)),
      source: propSource,
      localDate,
      substance: ctx.substance,
      justifications,
      similarStatus,
    });
    activePropositionId = prop.id;
    activeEnvieId = envie.id;

    title.textContent = 'Que faire maintenant ?';

    const allowedIds = [...CATALOGUE_IDS, ...(ctx.idsListePerso || [])];
    const nowHour = hourNow(ctx.timezone);

    if (resolved.source === 'quota_replay') {
      lede.textContent = '';
      let situations = [];
      if (hasAuth && envie.texteValide) {
        try {
          const found = await requestMemoryIndex('find_similar', {
            queryText: envie.texteValide,
            substance: ctx.substance,
          });
          const matches = Array.isArray(found.body?.matches) ? found.body.matches : [];
          situations = matches.map((m) => ({
            actionId: m.actionId != null ? String(m.actionId) : null,
            verdict: m.verdict != null ? String(m.verdict) : null,
            verdicts: Array.isArray(m.essais)
              ? m.essais.map((e) => (e && e.verdict != null ? String(e.verdict) : '')).filter(Boolean)
              : null,
            score: Number(m.score) || 0,
            essaiLocalDate: m.essaiLocalDate != null ? String(m.essaiLocalDate) : null,
            envieHour: hourNowFrom(m.envieOpenedAt, ctx.timezone),
          }));
        } catch {
          situations = [];
        }
      }
      const paintQuota = async (lieu) => {
        if (lieu) {
          envie.lieuDecision = lieu;
          await setEnvieLieu(createIdbEnvieStore(), envie.id, lieu);
        }
        const ordered = orderProposeFromSituations({
          nowHour,
          situations,
          modelIds: replayIds,
          allowedIds,
          lieu: lieu || null,
        });
        const ids = ordered.ask ? ordered.ids : replayIds;
        const facts = ordered.ask && ordered.justifications.length
          ? ordered.justifications
          : justifications;
        renderQuotaReplayPanels(envie, ids, facts, resolveLabel, similarStatus, {
          ask: ordered.ask,
          lieu: lieu || null,
          onLieu: (next) => {
            void paintQuota(next);
          },
        });
      };
      await paintQuota(envie.lieuDecision || null);
      toast('Quota IA du jour atteint — rejeu + catalogue');
      return;
    }

    if (resolved.source === 'edge') {
      lede.textContent = 'Choisis une aide (proposition IA).';
    } else if (resolved.error) {
      lede.textContent =
        'Catalogue local (IA indisponible). Choisis une action ou ferme.';
      toast('Propositions IA indisponibles — catalogue local');
    } else {
      lede.textContent = 'Catalogue local — choisis une action.';
    }

    const lieuSituations = resolved.lieuSituations || [];
    const paintEdge = async (lieu) => {
      if (lieu) {
        envie.lieuDecision = lieu;
        await setEnvieLieu(createIdbEnvieStore(), envie.id, lieu);
      }
      const ordered = orderProposeFromSituations({
        nowHour,
        situations: lieuSituations,
        modelIds: proposedIds,
        allowedIds,
        lieu: lieu || null,
      });
      const ids = ordered.ask ? ordered.ids : proposedIds;
      const facts =
        ordered.ask && ordered.justifications.length
          ? ordered.justifications
          : justifications;
      renderProposeLayout(
        envie,
        ids,
        facts,
        similarStatus,
        resolveLabel,
        propSource === 'edge',
        ordered.ask
          ? {
              ask: true,
              lieu: lieu || null,
              onLieu: (next) => {
                void paintEdge(next);
              },
            }
          : null,
      );
    };
    await paintEdge(propSource === 'edge' ? envie.lieuDecision || null : null);
  }

  /**
   * Frise de l’heure (variante B, CONSO-91). L’heure du souvenir est le repère ;
   * seule une aide claire en tête a le bouton accent.
   * @param {string[]} ids
   * @param {import('./coach-propose-justifications.js').JustificationFacts[]} justifications
   * @param {(id: string) => string} resolveLabel
   * @param {(id: string) => void} onPick
   */
  function appendProposeFrise(ids, justifications, resolveLabel, onPick) {
    if (!ids.length) return null;
    const byId = new Map();
    for (const j of justifications || []) {
      if (j && j.actionId) byId.set(j.actionId, j);
    }
    const list = document.createElement('ol');
    list.className = 'coach-propose-frise';
    ids.forEach((id, index) => {
      const fact = byId.get(id) || null;
      const retour = fact?.retour || null;
      const lead = index === 0 && retour === 'aide';
      const quiet = retour === 'pas_aujourdhui' || retour === 'un_peu';
      const li = document.createElement('li');
      li.className = lead ? 'coach-propose-frise-lead' : 'coach-propose-frise-rest';
      if (fact && Number.isInteger(fact.envieHour)) {
        const hour = document.createElement('p');
        hour.className = 'coach-propose-frise-hour';
        hour.textContent = `${fact.envieHour} h`;
        li.appendChild(hour);
      }
      const name = document.createElement('p');
      name.className = 'coach-propose-frise-name';
      name.textContent = resolveLabel(id);
      li.appendChild(name);
      const phrase = fact ? formatJustificationPhrase(fact, resolveLabel) : null;
      if (phrase) {
        const why = document.createElement('p');
        why.className = 'coach-propose-frise-why';
        why.textContent = phrase;
        li.appendChild(why);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      if (lead) {
        btn.className = 'coach-propose-frise-start';
        btn.textContent = 'Commencer à cette heure';
      } else if (index === 0 && !quiet) {
        btn.className = 'coach-propose-frise-start';
        btn.textContent = 'Essayer';
      } else {
        btn.className = 'coach-propose-frise-alt';
        btn.textContent = 'Choisir quand même';
      }
      btn.addEventListener('click', () => onPick(id));
      li.appendChild(btn);
      list.appendChild(li);
    });
    return list;
  }

  /**
   * Bandeau lieu (variante B, CONSO-99). La pastille choisie est l’accent.
   * @param {'chez_toi'|'dehors'|'passe'|null} current
   * @param {(lieu: 'chez_toi'|'dehors'|'passe') => void} onPick
   */
  function appendLieuBand(current, onPick) {
    const band = document.createElement('div');
    band.className = 'coach-lieu-band';
    band.setAttribute('role', 'group');
    band.setAttribute('aria-label', 'Chez toi ou dehors');
    const options = [
      ['chez_toi', 'Chez toi'],
      ['dehors', 'Dehors'],
      ['passe', 'Passer'],
    ];
    for (const [value, label] of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.setAttribute('aria-pressed', current === value ? 'true' : 'false');
      btn.addEventListener('click', () => onPick(value));
      band.appendChild(btn);
    }
    return band;
  }

  /**
   * @param {string} timezone
   */
  function hourNow(timezone) {
    return hourNowFrom(Date.now(), timezone);
  }

  /**
   * @param {number | null | undefined} ms
   * @param {string} timezone
   */
  function hourNowFrom(ms, timezone) {
    const when = Number(ms);
    if (!Number.isFinite(when)) return null;
    try {
      const raw = new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone || undefined,
        hour: 'numeric',
        hourCycle: 'h23',
      }).format(new Date(when));
      const n = Number(raw);
      return Number.isInteger(n) && n >= 0 && n <= 23 ? n : null;
    } catch {
      return null;
    }
  }

  /**
   * Variante C — héros justifié + autres aides compactes (CONSO-90).
   * @param {import('./coach-flow.js').CoachEnvie} envie
   * @param {string[]} ids
   * @param {import('./coach-propose-justifications.js').JustificationFacts[]} justifications
   * @param {string} [similarStatus]
   * @param {(id: string) => string} [resolveLabel]
   * @param {boolean} [fromEdge]
   * @param {{ ask?: boolean, lieu?: 'chez_toi'|'dehors'|'passe'|null, onLieu?: (lieu: 'chez_toi'|'dehors'|'passe') => void }} [lieuOptions]
   */
  function renderProposeLayout(
    envie,
    ids,
    justifications,
    similarStatus,
    resolveLabel = catalogueLabel,
    fromEdge = false,
    lieuOptions = null,
  ) {
    if (!host) return;
    host
      .querySelectorAll('.coach-lieu-slot, .coach-onboard-actions, .coach-hist-note')
      .forEach((node) => node.remove());

    if (
      fromEdge &&
      (similarStatus === 'empty' ||
        similarStatus === 'opt_in_off' ||
        similarStatus === 'skipped')
    ) {
      const note = document.createElement('div');
      note.className = 'coach-hist-note';
      note.setAttribute('role', 'status');
      note.textContent =
        'Pas assez d’historique proche — voici des aides pour continuer.';
      host.appendChild(note);
    }

    const slot = document.createElement('div');
    slot.className = 'coach-lieu-slot';
    if (lieuOptions?.ask && typeof lieuOptions.onLieu === 'function') {
      slot.appendChild(appendLieuBand(lieuOptions.lieu || null, lieuOptions.onLieu));
    }
    const frise = appendProposeFrise(ids, justifications, resolveLabel, (id) =>
      showEssai(envie, id),
    );
    if (frise) slot.appendChild(frise);
    host.appendChild(slot);

    const actions = document.createElement('div');
    actions.className = 'coach-onboard-actions';
    const proche = document.createElement('button');
    proche.type = 'button';
    proche.className = 'btn';
    proche.textContent = 'Situation proche…';
    proche.addEventListener('click', () => {
      const alt = CATALOGUE_IDS.find((id) => !ids.includes(id));
      if (alt) showEssai(envie, alt);
      else toast('Aucune autre action catalogue');
    });
    const fermer = document.createElement('button');
    fermer.type = 'button';
    fermer.className = 'btn';
    fermer.textContent = 'Fermer';
    fermer.addEventListener('click', () => {
      void abandonActive();
    });
    actions.append(proche, fermer);
    host.appendChild(actions);
  }

  /**
   * @param {import('./coach-flow.js').CoachEnvie} envie
   * @param {string} id
   * @param {string | null} [why]
   * @param {(id: string) => string} [resolveLabel]
   */
  function makeProposeCard(envie, id, why = null, resolveLabel = catalogueLabel) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'coach-propose-card';
    const strong = document.createElement('strong');
    strong.textContent = resolveLabel(id);
    const meta = document.createElement('span');
    meta.textContent = id;
    btn.append(strong, meta);
    if (why) {
      const whyEl = document.createElement('span');
      whyEl.className = 'coach-propose-card-why';
      whyEl.textContent = why;
      btn.appendChild(whyEl);
    }
    btn.addEventListener('click', () => {
      showEssai(envie, id);
    });
    return btn;
  }

  /**
   * Variante B — deux panneaux : proposition du jour + catalogue (CONSO-31).
   * @param {import('./coach-flow.js').CoachEnvie} envie
   * @param {string[]} replayIds
   * @param {import('./coach-propose-justifications.js').JustificationFacts[]} [justifications]
   * @param {(id: string) => string} [resolveLabel]
   * @param {string} [similarStatus]
   */
  function renderQuotaReplayPanels(
    envie,
    replayIds,
    justifications = [],
    resolveLabel = catalogueLabel,
    similarStatus = 'skipped',
    lieuOptions = null,
  ) {
    if (!host) return;
    host
      .querySelectorAll(
        '.coach-quota-note, .coach-quota-stack, .coach-onboard-actions, .coach-hist-note',
      )
      .forEach((node) => node.remove());

    const note = document.createElement('div');
    note.className = 'coach-quota-note';
    note.innerHTML =
      '<strong>Quota IA du jour atteint</strong><span>Pas de nouvel appel modèle. Tu peux rejouer la proposition enregistrée ou choisir dans le catalogue — même sans plan actif.</span>';

    const stack = document.createElement('div');
    stack.className = 'coach-quota-stack';

    const whyById = new Map();
    for (const j of justifications || []) {
      const phrase = formatJustificationPhrase(j, resolveLabel);
      if (phrase) whyById.set(j.actionId, phrase);
    }

    const showHist =
      similarStatus === 'empty' ||
      similarStatus === 'opt_in_off' ||
      (similarStatus === 'skipped' && whyById.size === 0);
    if (showHist) {
      const hist = document.createElement('div');
      hist.className = 'coach-hist-note';
      hist.setAttribute('role', 'status');
      hist.textContent =
        'Pas assez d’historique proche — voici des aides pour continuer.';
      host.appendChild(hist);
    }

    const replay = document.createElement('section');
    replay.className = 'coach-quota-panel coach-quota-panel-replay';
    replay.setAttribute('aria-label', 'Proposition du jour');
    const hReplay = document.createElement('h3');
    hReplay.textContent = 'Proposition du jour';
    const pReplay = document.createElement('p');
    pReplay.textContent =
      replayIds.length > 0
        ? 'Dernière génération réussie — aucun nouvel appel.'
        : 'Aucune proposition enregistrée aujourd’hui — utilise le catalogue.';
    const rowR = document.createElement('div');
    rowR.className = 'coach-quota-row';
    if (replayIds.length) {
      if (lieuOptions?.ask && typeof lieuOptions.onLieu === 'function') {
        rowR.appendChild(appendLieuBand(lieuOptions.lieu || null, lieuOptions.onLieu));
      }
      const frise = appendProposeFrise(replayIds, justifications, resolveLabel, (id) =>
        showEssai(envie, id),
      );
      if (frise) rowR.appendChild(frise);
    }
    replay.append(hReplay, pReplay, rowR);

    const cat = document.createElement('section');
    cat.className = 'coach-quota-panel';
    cat.setAttribute('aria-label', 'Catalogue');
    const hCat = document.createElement('h3');
    hCat.textContent = 'Catalogue';
    const pCat = document.createElement('p');
    pCat.textContent =
      'Toutes les actions, y compris celles déjà proposées.';
    const rowC = document.createElement('div');
    rowC.className = 'coach-quota-row';
    for (const c of CATALOGUE) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'coach-quota-btn';
      b.textContent = c.label;
      b.addEventListener('click', () => showEssai(envie, c.id));
      rowC.appendChild(b);
    }
    cat.append(hCat, pCat, rowC);

    stack.append(replay, cat);

    const actions = document.createElement('div');
    actions.className = 'coach-onboard-actions';
    const fermer = document.createElement('button');
    fermer.type = 'button';
    fermer.className = 'btn';
    fermer.textContent = 'Fermer';
    fermer.addEventListener('click', () => {
      void abandonActive();
    });
    actions.appendChild(fermer);

    host.append(note, stack, actions);
  }

  /**
   * Essai chronométré (variante A) — Minuteur + opt-in Rappel fin d’essai (ADR 0010/0012).
   * @param {import('./coach-flow.js').CoachEnvie} envie
   * @param {string} actionId
   */
  async function showEssai(envie, actionId) {
    let essai;
    try {
      essai = await startEssai(
        createIdbEssaiStore(),
        lienPourEssai(envie.id, actionId),
      );
    } catch (e) {
      console.warn(e);
      toast('Essai non enregistré');
      return;
    }
    step = 'essai';
    selectedActionId = actionId;
    activeFinEssaiId = null;
    activeEssaiId = essai.id;
    clearDom();
    host = document.createElement('div');
    host.id = 'coach-envie-flow-host';
    host.className = 'coach-flow-full coach-essai-full';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-labelledby', 'coach-essai-title');

    const top = document.createElement('div');
    top.className = 'coach-essai-top';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'coach-essai-close';
    close.textContent = 'Fermer';
    close.addEventListener('click', () => {
      void (async () => {
        await clearActiveFinEssai();
        showRetour(envie, actionId, true);
      })();
    });
    top.appendChild(close);

    const title = document.createElement('h2');
    title.id = 'coach-essai-title';
    title.className = 'coach-essai-action';
    title.textContent = catalogueLabel(actionId);

    host.append(top, title);

    const minutes = catalogueDureeMinutes(actionId);
    if (minutes != null) {
      const totalSec = Math.round(minutes * 60);
      const started = Date.now();
      const endsAt = started + totalSec * 1000;
      const wrap = document.createElement('div');
      wrap.className = 'coach-essai-ring-wrap';
      const ring = document.createElement('div');
      ring.className = 'coach-essai-ring';
      ring.setAttribute('aria-hidden', 'true');
      const timeEl = document.createElement('div');
      timeEl.className = 'coach-essai-time';
      timeEl.setAttribute('aria-live', 'polite');
      timeEl.textContent = formatMmSs(totalSec);
      ring.appendChild(timeEl);
      wrap.appendChild(ring);
      const hint = document.createElement('p');
      hint.className = 'coach-essai-hint';
      hint.textContent = 'Minuteur in-app · fermer = stop · pas de notif sans opt-in';
      host.append(wrap, hint);

      const optin = document.createElement('label');
      optin.className = 'coach-essai-optin';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.setAttribute('aria-describedby', 'coach-essai-optin-help');
      const optText = document.createElement('span');
      const optStrong = document.createElement('strong');
      optStrong.textContent = 'Me prévenir à la fin';
      const optHelp = document.createElement('small');
      optHelp.id = 'coach-essai-optin-help';
      optHelp.textContent =
        'Opt-in. Sans ça : Minuteur seul. Ne compte pas dans les 3 rappels.';
      optText.append(optStrong, optHelp);
      optin.append(check, optText);
      host.appendChild(optin);

      check.addEventListener('change', () => {
        void (async () => {
          const finStore = createIdbEssaiFinStore();
          if (!check.checked) {
            await clearActiveFinEssai();
            return;
          }
          try {
            const row = await createFinEssaiRappel(finStore, {
              actionId,
              envieId: envie.id,
              ...(activeEssaiId ? { essaiId: activeEssaiId } : {}),
              endsAt,
              pushRequested: true,
            });
            activeFinEssaiId = row.id;
            const pushStatus = await tryEnablePushForRappels();
            if (pushStatus === 'granted') {
              const delay = Math.max(0, endsAt - Date.now());
              if (finPushTimerId != null) clearTimeout(finPushTimerId);
              finPushTimerId = setTimeout(() => {
                void requestFlushEssaiFinPush().catch(() => {});
              }, delay);
            }
            if (pushStatus === 'denied' || pushStatus === 'no_compte') {
              toast(
                pushStatus === 'no_compte'
                  ? 'Rappel enregistré — push seulement avec Compte'
                  : 'Rappel enregistré — tu le verras à l’ouverture',
              );
            }
          } catch (e) {
            console.warn(e);
            check.checked = false;
            toast('Opt-in impossible');
          }
        })();
      });

      const tick = () => {
        const left = Math.max(
          0,
          totalSec - Math.floor((Date.now() - started) / 1000),
        );
        const done = ((totalSec - left) / totalSec) * 100;
        ring.style.setProperty('--p', String(done));
        timeEl.textContent = formatMmSs(left);
        if (left <= 0) {
          clearEssaiTimer();
          void (async () => {
            const id = activeFinEssaiId;
            activeFinEssaiId = null;
            if (id) {
              try {
                await consumeFinEssaiRappel(createIdbEssaiFinStore(), id);
              } catch {
                /* ignore */
              }
            }
            showRetour(envie, actionId, false);
          })();
        }
      };
      tick();
      essaiTimerId = setInterval(tick, 250);
    } else {
      const hint = document.createElement('p');
      hint.className = 'coach-essai-hint';
      hint.textContent = 'Pas de durée — marque quand tu as essayé.';
      const tried = document.createElement('button');
      tried.type = 'button';
      tried.className = 'btn btn-accent coach-essai-tried';
      tried.textContent = 'J’ai essayé';
      tried.addEventListener('click', () => {
        showRetour(envie, actionId, false);
      });
      host.append(hint, tried);
    }

    document.body.appendChild(host);
  }

  /**
   * Reprend un Retour après un Rappel fin d’essai dû à l’ouverture.
   * @param {{ actionId: string, envieId?: string, essaiId?: string, finRappelId: string }} opts
   */
  async function resumeRetourFromFinEssai(opts) {
    const actionId = String(opts.actionId || '');
    if (!actionId || !opts.finRappelId) return;
    const essaiId = opts.essaiId ? String(opts.essaiId) : '';
    await abandonActive({ silent: true });
    let envie = null;
    if (opts.envieId) {
      const all = await createIdbEnvieStore().list();
      envie = all.find((r) => r.id === opts.envieId) || null;
    }
    if (!envie && opts.envieId) {
      envie = { id: opts.envieId, status: 'validee', updatedAt: Date.now() };
    }
    if (!envie) {
      envie = { id: '', status: 'validee', updatedAt: Date.now() };
    }
    activeEnvieId = envie.id || null;
    activeEssaiId = essaiId || null;
    selectedActionId = actionId;
    try {
      await consumeFinEssaiRappel(createIdbEssaiFinStore(), opts.finRappelId);
    } catch {
      /* already consumed */
    }
    showRetour(envie, actionId, false);
  }

  /**
   * @param {import('./coach-flow.js').CoachEnvie} envie
   * @param {string} actionId
   * @param {boolean} stopped
   */
  function showRetour(envie, actionId, stopped) {
    step = 'retour';
    clearEssaiTimer();
    clearDom();
    host = document.createElement('div');
    host.id = 'coach-envie-flow-host';
    host.className = 'coach-flow-full coach-essai-full';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-labelledby', 'coach-retour-title');

    const title = document.createElement('h2');
    title.id = 'coach-retour-title';
    title.className = 'coach-essai-action';
    title.textContent = stopped ? 'Essai arrêté' : 'Essai terminé';

    const lede = document.createElement('p');
    lede.className = 'coach-essai-hint';
    lede.textContent = `Pour « ${catalogueLabel(actionId)} », ça t’a aidé ?`;

    const verdicts = document.createElement('div');
    verdicts.className = 'coach-essai-verdicts';

    /**
     * @param {keyof typeof VERDICT_LABELS} key
     * @param {string} [cls]
     */
    const makeVerdictButton = (key, cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      if (cls) b.className = cls;
      b.textContent = VERDICT_LABELS[key];
      b.addEventListener('click', () => {
        void (async () => {
          try {
            const essais = await createIdbEssaiStore().list();
            const essai = activeEssaiId
              ? retrouverEssai(essais, { essaiId: activeEssaiId })
              : null;
            if (essai) {
              await deposerRetourEssai(createIdbRetourStore(), essai, {
                verdict: key,
              });
            } else if (envie.id) {
              await upsertRetour(createIdbRetourStore(), {
                verdict: key,
                actionId,
                envieId: envie.id,
              });
            } else {
              await upsertRetour(createIdbRetourStore(), {
                verdict: key,
                actionId,
              });
            }
          } catch (e) {
            console.warn(e);
            toast('Retour non enregistré');
          }
          await showPlan(envie, actionId);
        })();
      });
      return b;
    };

    verdicts.append(
      makeVerdictButton('aide', 'coach-essai-verdict-good'),
      makeVerdictButton('un_peu', 'coach-essai-verdict-mid'),
      makeVerdictButton('pas_aujourdhui', ''),
    );

    host.append(title, lede, verdicts);
    document.body.appendChild(host);
  }

  /**
   * @param {import('./coach-flow.js').CoachEnvie} envie
   * @param {string} actionId
   */
  async function showPlan(envie, actionId) {
    step = 'plan';
    selectedActionId = actionId;
    const plans = await createIdbPlanStore().list();
    const active = getActivePlan(plans);

    clearDom();
    host = document.createElement('div');
    host.id = 'coach-envie-flow-host';
    host.className = 'coach-flow-full';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-labelledby', 'coach-plan-title');

    const header = document.createElement('header');
    header.className = 'coach-flow-full-header';
    const titles = document.createElement('div');
    const title = document.createElement('h2');
    title.id = 'coach-plan-title';
    title.className = 'coach-onboard-title';
    title.textContent = 'Composer le plan';
    const lede = document.createElement('p');
    lede.className = 'coach-onboard-lede';
    lede.textContent =
      'Confirmer remplace l’actif. Annuler le laisse intact.';
    titles.append(title, lede);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'coach-flow-full-close';
    close.setAttribute('aria-label', 'Annuler');
    close.textContent = '×';
    close.addEventListener('click', () => {
      void abandonActive();
    });
    header.append(titles, close);

    const split = document.createElement('div');
    split.className = 'coach-plan-split';

    const form = document.createElement('div');
    form.className = 'coach-plan-form';

    if (active) {
      const note = document.createElement('p');
      note.className = 'coach-plan-active-note';
      note.textContent = `Plan actif inchangé : ${active.libelle}`;
      form.appendChild(note);
    }

    const fieldAction = field('Action', catalogueLabel(actionId), true);
    const libelleInput = /** @type {HTMLInputElement} */ (
      field('Libellé situation', String(envie.texteValide || ''), false).querySelector(
        'input',
      )
    );
    const dureeInput = /** @type {HTMLInputElement} */ (
      field('Durée (jours)', '3', false, 'number').querySelector('input')
    );
    dureeInput.min = '1';
    dureeInput.max = '30';

    const toggle = document.createElement('div');
    toggle.className = 'coach-plan-toggle';
    const toggleLabel = document.createElement('span');
    toggleLabel.textContent = 'Rappel';
    const checkWrap = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    checkWrap.append(check, document.createTextNode(' activer'));
    toggle.append(toggleLabel, checkWrap);

    const timeField = field('Heure', '18:30', false, 'time');
    timeField.hidden = true;
    const timeInput = /** @type {HTMLInputElement} */ (
      timeField.querySelector('input')
    );
    check.addEventListener('change', () => {
      timeField.hidden = !check.checked;
      refreshPreview();
    });

    form.append(
      fieldAction,
      libelleInput.parentElement,
      dureeInput.parentElement,
      toggle,
      timeField,
    );

    const preview = document.createElement('div');
    preview.className = 'coach-plan-preview';
    const previewKicker = document.createElement('div');
    previewKicker.className = 'coach-plan-preview-kicker';
    previewKicker.textContent = 'Brouillon (pas encore actif)';
    const previewTitle = document.createElement('p');
    previewTitle.className = 'coach-plan-preview-title';
    const previewMeta = document.createElement('p');
    previewMeta.className = 'coach-plan-preview-meta';
    const previewActive = document.createElement('p');
    previewActive.className = 'coach-plan-preview-active';
    preview.append(previewKicker, previewTitle, previewMeta, previewActive);

    function refreshPreview() {
      previewTitle.textContent = libelleInput.value.trim() || '…';
      previewMeta.textContent = `${catalogueLabel(actionId)} · ${dureeInput.value || 3} j · rappel ${
        check.checked ? timeInput.value || '—' : 'off'
      }`;
      previewActive.textContent = active
        ? `Toujours actif : ${active.libelle}`
        : 'Aucun plan actif pour l’instant';
    }
    libelleInput.addEventListener('input', () => {
      confirm.disabled = !libelleInput.value.trim();
      refreshPreview();
    });
    dureeInput.addEventListener('input', refreshPreview);
    timeInput.addEventListener('input', refreshPreview);
    refreshPreview();

    const actions = document.createElement('div');
    actions.className = 'coach-onboard-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = 'Annuler';
    cancel.addEventListener('click', () => {
      void abandonActive();
    });
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'btn btn-primary';
    confirm.textContent = 'Confirmer';
    confirm.disabled = !libelleInput.value.trim();
    confirm.addEventListener('click', () => {
      void (async () => {
        const duree = Number(dureeInput.value);
        /** @type {{ envieId: string, propositionId?: string, actionId: string, libelle: string, dureeJours: number, rappelAt?: number }} */
        const payload = {
          envieId: envie.id,
          actionId,
          libelle: libelleInput.value,
          dureeJours: Number.isFinite(duree) && duree > 0 ? duree : 3,
        };
        if (activePropositionId) payload.propositionId = activePropositionId;
        if (check.checked && timeInput.value) {
          const [hh, mm] = timeInput.value.split(':').map(Number);
          const d = new Date();
          d.setHours(hh || 0, mm || 0, 0, 0);
          payload.rappelAt = d.getTime();
        }
        const saved = await acceptPlan(createIdbPlanStore(), payload);
        if (!saved) {
          toast('Libellé requis');
          return;
        }
        activeEnvieId = null;
        clearDom();
        toast('Plan confirmé');
      })();
    });
    actions.append(cancel, confirm);
    form.appendChild(actions);

    split.append(form, preview);
    host.append(header, split);
    document.body.appendChild(host);
    libelleInput.focus();
  }

  /**
   * @param {string} label
   * @param {string} value
   * @param {boolean} readOnly
   * @param {string} [type]
   */
  function field(label, value, readOnly, type = 'text') {
    const wrap = document.createElement('div');
    wrap.className = 'coach-plan-field';
    const lab = document.createElement('label');
    lab.textContent = label;
    const input = document.createElement('input');
    input.type = type;
    input.value = value;
    input.readOnly = readOnly;
    if (readOnly) input.setAttribute('aria-readonly', 'true');
    lab.appendChild(input);
    // associate: put label text then input as siblings for CSS
    wrap.textContent = '';
    const span = document.createElement('span');
    span.className = 'coach-plan-field-label';
    span.textContent = label;
    wrap.append(span, input);
    return wrap;
  }

  return { open, abandonActive, resumeRetourFromFinEssai };
}

/**
 * CTA pleine largeur sous le pourquoi (variante A CONSO-29).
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
