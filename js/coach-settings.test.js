import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryProfileStore,
  getProfile,
} from './coach-profile.js';
import {
  completeOnboardingProfile,
  createOnboardingProfile,
} from './coach-onboarding.js';
import {
  applyPendingIfDue,
  cancelPending,
  formatLocalDate,
  getEffectiveProfile,
  localMinuteOfDay,
  schedulePending,
} from './coach-settings.js';

async function seedComplete(store, now = 1_000) {
  await createOnboardingProfile(
    store,
    {
      substance: 'cigarette',
      mode: 'reduction',
      consoHabituelleJour: 10,
      timezone: 'Europe/Paris',
    },
    now,
  );
  return completeOnboardingProfile(
    store,
    { pourquoi: 'Respirer mieux', prixUnitaire: 0.5 },
    now + 1,
  );
}

test('formatLocalDate : jour civil dans le fuseau', () => {
  // 2026-03-10 23:30 UTC → déjà 11 mars à Paris
  const ms = Date.UTC(2026, 2, 10, 23, 30, 0);
  assert.equal(formatLocalDate(ms, 'Europe/Paris'), '2026-03-11');
  assert.equal(formatLocalDate(ms, 'UTC'), '2026-03-10');
});

test('localMinuteOfDay : minutes depuis minuit fuseau', () => {
  // 2026-03-10 23:30 UTC → 00:30 à Paris
  const ms = Date.UTC(2026, 2, 10, 23, 30, 0);
  assert.equal(localMinuteOfDay(ms, 'Europe/Paris'), 30);
  assert.equal(localMinuteOfDay(ms, 'UTC'), 23 * 60 + 30);
});

test('schedulePending : écrit pending, actif inchangé', async () => {
  const store = createMemoryProfileStore();
  const active = await seedComplete(store, 5_000);
  const now = 10_000;
  const row = await schedulePending(
    store,
    {
      substance: 'verre',
      mode: 'arret',
      consoHabituelleJour: 4,
      prixUnitaire: 1.2,
      pourquoi: 'Moins boire',
    },
    now,
  );
  assert.equal(row.substance, 'cigarette');
  assert.equal(row.consoHabituelleJour, 10);
  assert.equal(row.pourquoi, 'Respirer mieux');
  assert.ok(row.pending);
  assert.equal(row.pending.substance, 'verre');
  assert.equal(row.pending.mode, 'arret');
  assert.equal(row.pending.consoHabituelleJour, 4);
  assert.equal(row.pending.prixUnitaire, 1.2);
  assert.equal(row.pending.pourquoi, 'Moins boire');
  assert.equal(row.pending.debutAbstinence, now);
  assert.equal(row.pendingSince, now);
  assert.ok(row.pendingScheduledFor);
  assert.match(row.pendingScheduledFor, /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(row.substance, row.pending.substance);
  assert.equal(active.substance, 'cigarette');
});

test('schedulePending : pendingScheduledFor = lendemain local', async () => {
  const store = createMemoryProfileStore();
  await seedComplete(store, 5_000);
  // 2026-06-15 10:00 Paris
  const now = Date.parse('2026-06-15T08:00:00Z');
  const row = await schedulePending(
    store,
    {
      substance: 'cigarette',
      mode: 'reduction',
      consoHabituelleJour: 8,
      prixUnitaire: 0.4,
      pourquoi: 'Tenir la semaine',
    },
    now,
  );
  assert.equal(row.pendingScheduledFor, '2026-06-16');
  assert.equal('debutAbstinence' in row.pending, false);
});

test('schedulePending : refus validations', async () => {
  const store = createMemoryProfileStore();
  await seedComplete(store);
  await assert.rejects(
    () =>
      schedulePending(store, {
        substance: 'cigarette',
        mode: 'reduction',
        consoHabituelleJour: 8,
        prixUnitaire: 0,
        pourquoi: '   ',
      }),
    /pourquoi_invalid/,
  );
  await assert.rejects(
    () =>
      schedulePending(store, {
        substance: 'cigarette',
        mode: 'reduction',
        consoHabituelleJour: 0,
        prixUnitaire: 0,
        pourquoi: 'ok',
      }),
    /conso_invalid/,
  );
  await assert.rejects(
    () =>
      schedulePending(store, {
        substance: 'cigarette',
        mode: 'reduction',
        consoHabituelleJour: 2,
        prixUnitaire: -1,
        pourquoi: 'ok',
      }),
    /prix_invalid/,
  );
  const still = await getProfile(store);
  assert.equal(still.pending, undefined);
});

test('cancelPending : efface pending, actif inchangé', async () => {
  const store = createMemoryProfileStore();
  await seedComplete(store);
  const now = Date.parse('2026-06-15T08:00:00Z');
  await schedulePending(
    store,
    {
      substance: 'verre',
      mode: 'reduction',
      consoHabituelleJour: 3,
      prixUnitaire: 2,
      pourquoi: 'Changer de piste',
    },
    now,
  );
  const after = await cancelPending(store, now + 50);
  assert.equal(after.pending, undefined);
  assert.equal(after.pendingSince, undefined);
  assert.equal(after.pendingScheduledFor, undefined);
  assert.equal(after.substance, 'cigarette');
  assert.equal(after.updatedAt, now + 50);
});

test('applyPendingIfDue : no-op avant frontière ; applique après', async () => {
  const store = createMemoryProfileStore();
  await seedComplete(store);
  const scheduleAt = Date.parse('2026-06-15T08:00:00Z');
  await schedulePending(
    store,
    {
      substance: 'verre',
      mode: 'arret',
      consoHabituelleJour: 2,
      prixUnitaire: 3,
      pourquoi: 'Stop verre',
    },
    scheduleAt,
  );

  const sameDay = Date.parse('2026-06-15T20:00:00Z');
  const noop = await applyPendingIfDue(store, sameDay);
  assert.ok(noop.pending);
  assert.equal(noop.substance, 'cigarette');

  const nextDay = Date.parse('2026-06-16T00:30:00Z'); // encore 16 à Paris
  const applied = await applyPendingIfDue(store, nextDay);
  assert.equal(applied.pending, undefined);
  assert.equal(applied.substance, 'verre');
  assert.equal(applied.mode, 'arret');
  assert.equal(applied.consoHabituelleJour, 2);
  assert.equal(applied.prixUnitaire, 3);
  assert.equal(applied.pourquoi, 'Stop verre');
  assert.equal(applied.debutAbstinence, scheduleAt);
  assert.equal(applied.updatedAt, nextDay);
});

test('getEffectiveProfile : cadre actif sans pending', async () => {
  const store = createMemoryProfileStore();
  await seedComplete(store);
  const now = Date.parse('2026-06-15T08:00:00Z');
  const row = await schedulePending(
    store,
    {
      substance: 'verre',
      mode: 'reduction',
      consoHabituelleJour: 1,
      prixUnitaire: 0,
      pourquoi: 'Essai verre',
    },
    now,
  );
  const eff = getEffectiveProfile(row);
  assert.equal(eff.substance, 'cigarette');
  assert.equal(eff.pending, undefined);
  assert.equal(eff.pourquoi, 'Respirer mieux');
});
