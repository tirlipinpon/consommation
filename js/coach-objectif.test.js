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
  applyPendingObjectifIfDue,
  cancelPendingObjectif,
  defaultCeilingFromHabitual,
  ensureObjectif,
  getEffectiveObjectif,
  schedulePendingObjectif,
} from './coach-objectif.js';

async function seedReduction(store, conso = 10, now = 1_000) {
  await createOnboardingProfile(
    store,
    {
      substance: 'cigarette',
      mode: 'reduction',
      consoHabituelleJour: conso,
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

test('defaultCeilingFromHabitual : floor(conso × 7 × 0,9)', () => {
  assert.equal(defaultCeilingFromHabitual(10), 63);
  assert.equal(defaultCeilingFromHabitual(1), 6);
  assert.equal(defaultCeilingFromHabitual(0), 0);
});

test('ensureObjectif : crée le plafond en réduction, idempotent', async () => {
  const store = createMemoryProfileStore();
  await seedReduction(store, 10, 5_000);
  const first = await ensureObjectif(store, 6_000);
  assert.equal(first.objectifPlafondSemaine, 63);
  const second = await ensureObjectif(store, 7_000);
  assert.equal(second.objectifPlafondSemaine, 63);
  assert.equal(second.updatedAt, first.updatedAt);
});

test('ensureObjectif : no-op en mode arrêt', async () => {
  const store = createMemoryProfileStore();
  await createOnboardingProfile(
    store,
    {
      substance: 'cigarette',
      mode: 'arret',
      consoHabituelleJour: 10,
      timezone: 'Europe/Paris',
    },
    1_000,
  );
  await completeOnboardingProfile(
    store,
    { pourquoi: 'Stop', prixUnitaire: 0.5 },
    2_000,
  );
  const row = await ensureObjectif(store, 3_000);
  assert.equal(row.objectifPlafondSemaine, undefined);
});

test('getEffectiveObjectif : ignore pending', async () => {
  const store = createMemoryProfileStore();
  await seedReduction(store, 10, 1_000);
  await ensureObjectif(store, 2_000);
  await schedulePendingObjectif(store, 70, 3_000);
  const row = await getProfile(store);
  assert.equal(getEffectiveObjectif(row), 63);
  assert.equal(row.pendingObjectifPlafond, 70);
});

test('schedulePendingObjectif : scheduledFor = demain local', async () => {
  const store = createMemoryProfileStore();
  await seedReduction(store, 10, 1_000);
  await ensureObjectif(store, 2_000);
  // 2026-06-15 10:00 Paris
  const now = Date.parse('2026-06-15T08:00:00.000Z');
  const row = await schedulePendingObjectif(store, 55, now);
  assert.equal(row.objectifPlafondSemaine, 63);
  assert.equal(row.pendingObjectifPlafond, 55);
  assert.equal(row.pendingObjectifScheduledFor, '2026-06-16');
});

test('cancelPendingObjectif : efface pending, actif inchangé', async () => {
  const store = createMemoryProfileStore();
  await seedReduction(store, 10, 1_000);
  await ensureObjectif(store, 2_000);
  await schedulePendingObjectif(store, 50, 3_000);
  const after = await cancelPendingObjectif(store, 4_000);
  assert.equal(after.objectifPlafondSemaine, 63);
  assert.equal(after.pendingObjectifPlafond, undefined);
  assert.equal(after.pendingObjectifScheduledFor, undefined);
  assert.equal(after.pendingObjectifSince, undefined);
});

test('applyPendingObjectifIfDue : applique au bon jour, noop avant', async () => {
  const store = createMemoryProfileStore();
  await seedReduction(store, 10, 1_000);
  await ensureObjectif(store, 2_000);
  const scheduleAt = Date.parse('2026-06-15T08:00:00.000Z');
  await schedulePendingObjectif(store, 50, scheduleAt);

  const before = await applyPendingObjectifIfDue(
    store,
    Date.parse('2026-06-15T12:00:00.000Z'),
  );
  assert.ok(before.pendingObjectifPlafond);
  assert.equal(before.objectifPlafondSemaine, 63);

  const applied = await applyPendingObjectifIfDue(
    store,
    Date.parse('2026-06-16T08:00:00.000Z'),
  );
  assert.equal(applied.objectifPlafondSemaine, 50);
  assert.equal(applied.pendingObjectifPlafond, undefined);
});
