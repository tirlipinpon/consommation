/**
 * CONSO-36 — Filet QA transverse (5 invariants Coach).
 * Compose les seams purs déjà livrés ; pas de réseau / IndexedDB réel.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryAiStores,
  hasQuotaRemaining,
  resolvePropose,
} from './coach-ai-quota.js';
import { filterProposeIds } from './coach-catalogue.js';
import {
  createMemoryProfileStore,
  getProfile,
} from './coach-profile.js';
import {
  completeOnboardingProfile,
  createOnboardingProfile,
} from './coach-onboarding.js';
import { resetOnCoachPlus } from './coach-compteur.js';
import { addCalendarDays, formatLocalDate } from './coach-settings.js';
import {
  countConfirmedZerosInWindow,
  getEconomiesView,
} from './coach-economies.js';
import { parseProposeSummary } from './coach-propose-request.js';
import {
  buildProposeRequestBody,
  resolveDisplayProposeIds,
} from './coach-propose-resolve.js';
import {
  clearQuotaExhaustedForTests,
  isQuotaExhaustedKnown,
  markQuotaExhausted,
} from './coach-quota-session.js';

const TZ = 'Europe/Paris';

/** @param {string} localDate @param {number} [hour] */
function tsOn(localDate, hour = 12) {
  return new Date(
    `${localDate}T${String(hour).padStart(2, '0')}:00:00+01:00`,
  ).getTime();
}

// --- A : aucune saisie ≠ Jour zéro / Économies ---

test('A — jours vides sans Jour zéro → 0/7, aucun €', () => {
  const now = tsOn('2026-03-15');
  const view = getEconomiesView({
    zeros: [],
    events: [],
    substance: 'cigarette',
    timeZone: TZ,
    consoHabituelleJour: 10,
    prixUnitaire: 0.5,
    now,
  });
  assert.equal(view.confirmedCount, 0);
  assert.equal(view.eligible, false);
  assert.equal(view.euros, null);
  assert.equal(view.emptyLabel, 'Dès 7/7 confirmés');
});

test('A — 2 Jours zéro + 5 jours vides → 2/7, pas de montant inventé', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
  const zeros = [
    { id: 'a', substance: 'cigarette', localDate: today, updatedAt: 1 },
    {
      id: 'b',
      substance: 'cigarette',
      localDate: addCalendarDays(today, -1),
      updatedAt: 1,
    },
  ];
  assert.equal(
    countConfirmedZerosInWindow(zeros, [], 'cigarette', TZ, now),
    2,
  );
  const view = getEconomiesView({
    zeros,
    events: [],
    substance: 'cigarette',
    timeZone: TZ,
    consoHabituelleJour: 10,
    prixUnitaire: 0.5,
    now,
  });
  assert.equal(view.confirmedCount, 2);
  assert.equal(view.eligible, false);
  assert.equal(view.euros, null);
  assert.equal(view.emptyLabel, '2/7 jours confirmés');
});

test('A — 7/7 Jours zéro compatibles → eligible + floor(7×10×0,5)=35', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
  /** @type {{ id: string, substance: string, localDate: string, updatedAt: number }[]} */
  const zeros = [];
  for (let i = 0; i < 7; i++) {
    zeros.push({
      id: `z${i}`,
      substance: 'cigarette',
      localDate: addCalendarDays(today, -i),
      updatedAt: 1,
    });
  }
  const view = getEconomiesView({
    zeros,
    events: [],
    substance: 'cigarette',
    timeZone: TZ,
    consoHabituelleJour: 10,
    prixUnitaire: 0.5,
    now,
  });
  assert.equal(view.confirmedCount, 7);
  assert.equal(view.eligible, true);
  assert.equal(view.euros, 35);
});

test('A — +1 le jour même retire le Jour zéro du count (incompatible)', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
  /** @type {{ id: string, substance: string, localDate: string, updatedAt: number }[]} */
  const zeros = [];
  for (let i = 0; i < 7; i++) {
    zeros.push({
      id: `z${i}`,
      substance: 'cigarette',
      localDate: addCalendarDays(today, -i),
      updatedAt: 1,
    });
  }
  const events = [{ type: 'cigarette', ts: tsOn(today, 14) }];
  assert.equal(
    countConfirmedZerosInWindow(zeros, events, 'cigarette', TZ, now),
    6,
  );
  const view = getEconomiesView({
    zeros,
    events,
    substance: 'cigarette',
    timeZone: TZ,
    consoHabituelleJour: 10,
    prixUnitaire: 0.5,
    now,
  });
  assert.equal(view.eligible, false);
  assert.equal(view.euros, null);
});

// --- B : reset Compteur d’arrêt ---

test('B — resetOnCoachPlus : arrêt + substance coachée → debutAbstinence = now', async () => {
  const store = createMemoryProfileStore();
  await createOnboardingProfile(
    store,
    {
      substance: 'cigarette',
      mode: 'arret',
      consoHabituelleJour: 10,
      timezone: TZ,
    },
    1_000,
  );
  await completeOnboardingProfile(
    store,
    { pourquoi: 'Tenir', prixUnitaire: 0.5 },
    1_001,
  );
  const before = await getProfile(store);
  assert.equal(before.debutAbstinence, 1_000);

  const row = await resetOnCoachPlus(store, 'cigarette', 9_000);
  assert.equal(row.debutAbstinence, 9_000);
});

test('B — resetOnCoachPlus : autre piste ou réduction → no-op', async () => {
  const arret = createMemoryProfileStore();
  await createOnboardingProfile(
    arret,
    {
      substance: 'cigarette',
      mode: 'arret',
      consoHabituelleJour: 10,
      timezone: TZ,
    },
    1_000,
  );
  await completeOnboardingProfile(
    arret,
    { pourquoi: 'Tenir', prixUnitaire: 0.5 },
    1_001,
  );
  const same = await resetOnCoachPlus(arret, 'verre', 9_000);
  assert.equal(same.debutAbstinence, 1_000);

  const redux = createMemoryProfileStore();
  await createOnboardingProfile(
    redux,
    {
      substance: 'cigarette',
      mode: 'reduction',
      consoHabituelleJour: 10,
      timezone: TZ,
    },
    1_000,
  );
  await completeOnboardingProfile(
    redux,
    { pourquoi: 'Moins', prixUnitaire: 0.5 },
    1_001,
  );
  const noop = await resetOnCoachPlus(redux, 'cigarette', 9_000);
  assert.equal(noop.debutAbstinence, undefined);
});

// --- C : Quota IA + Clé d’idempotence ---

test('C — un succès/jour/substance ; rejeu clé ; 2e clé → 429 ; échec ne consomme pas', async () => {
  const stores = createMemoryAiStores();
  let calls = 0;
  const generate = async () => {
    calls += 1;
    return { ids: ['water'] };
  };

  const first = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'abc',
    generate,
  });
  assert.equal(first.source, 'generated');
  assert.equal(calls, 1);

  const replay = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'abc',
    generate,
  });
  assert.equal(replay.source, 'idempotent');
  assert.equal(calls, 1);

  const blocked = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'other',
    generate,
  });
  assert.equal(blocked.status, 429);
  assert.equal(calls, 1);

  const stores2 = createMemoryAiStores();
  await assert.rejects(() =>
    resolvePropose({
      stores: stores2,
      userId: 'u2',
      substance: 'cigarette',
      localDate: '2026-03-10',
      idempotencyKey: 'x',
      generate: async () => {
        throw new Error('provider down');
      },
    }),
  );
  assert.equal(
    await hasQuotaRemaining(stores2.quota, {
      userId: 'u2',
      substance: 'cigarette',
      localDate: '2026-03-10',
    }),
    true,
  );
});

test('C — quotaKnownExhausted → quota_replay sans appel Edge', async () => {
  clearQuotaExhaustedForTests();
  markQuotaExhausted({
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
  });
  assert.equal(
    isQuotaExhaustedKnown({
      userId: 'u1',
      substance: 'cigarette',
      localDate: '2026-03-10',
    }),
    true,
  );

  let called = 0;
  const out = await resolveDisplayProposeIds({
    hasAuth: true,
    quotaKnownExhausted: true,
    lastEdgeIds: ['walk_10', 'nope', 'water'],
    requestPropose: async () => {
      called += 1;
      return { status: 200, body: { ids: ['tea'] } };
    },
    summary: {
      substance: 'cigarette',
      timezone: TZ,
      localDate: '2026-03-10',
      texteEnvieValide: 'stress',
      idsCatalogueAutorises: ['walk_10', 'water', 'tea'],
      idsListePerso: [],
    },
    idempotencyKey: 'k-quota',
  });
  assert.equal(called, 0);
  assert.equal(out.source, 'quota_replay');
  assert.deepEqual(out.ids, ['walk_10', 'water']);
  assert.equal(out.error, 'quota_exhausted');
  clearQuotaExhaustedForTests();
});

// --- D : IDs hors Catalogue rejetés ---

test('D — filterProposeIds écarte hors catalogue non perso ; max 3', () => {
  const ids = filterProposeIds({
    candidates: ['walk_10', 'invented', 'water', 'tea', 'breath_3', 'perso_ok'],
    persoIds: ['perso_ok'],
    max: 3,
  });
  assert.deepEqual(ids, ['walk_10', 'water', 'tea']);
  assert.ok(!ids.includes('invented'));
});

test('D — Edge 200 → hors catalogue écartés, max 3', async () => {
  const out = await resolveDisplayProposeIds({
    hasAuth: true,
    requestPropose: async () => ({
      status: 200,
      body: { ids: ['walk_10', 'nope', 'water', 'tea', 'breath_3'] },
    }),
    summary: {
      substance: 'cigarette',
      timezone: 'UTC',
      localDate: '2026-03-10',
      texteEnvieValide: 'x',
      idsCatalogueAutorises: ['walk_10', 'water', 'tea', 'breath_3'],
      idsListePerso: [],
    },
    idempotencyKey: 'k-ids',
  });
  assert.equal(out.source, 'edge');
  assert.deepEqual(out.ids, ['walk_10', 'water', 'tea']);
});

// --- E : résumé IA champs stricts ---

test('E — parseProposeSummary : whitelist + ignore surplus ; refuse critiques manquants', () => {
  const good = {
    substance: 'cigarette',
    timezone: TZ,
    local_date: '2026-03-10',
    texte_envie_valide: 'envie de clope',
    ids_catalogue_autorises: ['walk_10', 'water'],
    junk: 'ignored',
    prompt: 'should not leak',
  };
  const ok = parseProposeSummary(good);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.substance, 'cigarette');
    assert.equal(ok.value.texteEnvieValide, 'envie de clope');
    assert.deepEqual(ok.value.idsCatalogueAutorises, ['walk_10', 'water']);
    assert.equal('junk' in ok.value, false);
  }
  assert.equal(parseProposeSummary({ ...good, substance: 'x' }).ok, false);
  assert.equal(parseProposeSummary({ ...good, timezone: '' }).ok, false);
  assert.equal(parseProposeSummary({ ...good, texte_envie_valide: '' }).ok, false);
  assert.equal(
    parseProposeSummary({ ...good, ids_catalogue_autorises: [] }).ok,
    false,
  );
});

test('E — buildProposeRequestBody snake_case whitelist seulement', () => {
  const body = buildProposeRequestBody({
    substance: 'cigarette',
    timezone: TZ,
    localDate: '2026-03-10',
    texteEnvieValide: 'stress',
    idsCatalogueAutorises: ['walk_10'],
    idsListePerso: ['perso_a'],
    mode: 'arret',
  });
  assert.equal(body.local_date, '2026-03-10');
  assert.equal(body.texte_envie_valide, 'stress');
  assert.deepEqual(body.ids_catalogue_autorises, ['walk_10']);
  assert.deepEqual(body.ids_liste_perso, ['perso_a']);
  assert.equal(body.mode, 'arret');
  assert.equal('junk' in body, false);
});
