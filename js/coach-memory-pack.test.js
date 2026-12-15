import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMemoryPack,
  parseMemoryRequest,
  resolveMemoryPeriod,
} from './coach-memory-pack.js';

const TZ = 'Europe/Paris';

/** @param {string} localDate @param {number} [hour] */
function tsOn(localDate, hour = 12) {
  return new Date(
    `${localDate}T${String(hour).padStart(2, '0')}:00:00+01:00`,
  ).getTime();
}

const baseProfile = {
  id: 'p1',
  substance: 'cigarette',
  mode: 'reduction',
  consoHabituelleJour: 10,
  prixUnitaire: 0.5,
  pourquoi: 'santé',
  timezone: TZ,
  updatedAt: 1,
  objectifPlafondSemaine: 63,
  pendingObjectifPlafond: 56,
};

test('resolveMemoryPeriod : preset 7 se termine aujourd’hui (fuseau)', () => {
  const now = tsOn('2026-03-15');
  const period = resolveMemoryPeriod({ period: 7 }, TZ, now);
  assert.equal(period.ok, true);
  if (!period.ok) return;
  assert.equal(period.value.from, '2026-03-09');
  assert.equal(period.value.to, '2026-03-15');
  assert.equal(period.value.dayCount, 7);
});

test('resolveMemoryPeriod : plage 91 j → period_too_long', () => {
  const now = tsOn('2026-03-15');
  const period = resolveMemoryPeriod(
    { from: '2026-01-01', to: '2026-04-01' },
    TZ,
    now,
  );
  assert.equal(period.ok, false);
  if (period.ok) return;
  assert.equal(period.error, 'period_too_long');
});

test('resolveMemoryPeriod : plage 90 j pile OK', () => {
  const period = resolveMemoryPeriod(
    { from: '2026-01-01', to: '2026-03-31' },
    TZ,
    tsOn('2026-04-01'),
  );
  assert.equal(period.ok, true);
  if (!period.ok) return;
  assert.equal(period.value.dayCount, 90);
});

test('buildMemoryPack : sans profil → profile_required', () => {
  const result = buildMemoryPack({
    profile: null,
    events: [],
    zeroDays: [],
    request: { period: 7 },
    now: tsOn('2026-03-15'),
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error, 'profile_required');
});

test('buildMemoryPack : total + états jour (ADR 0005)', () => {
  const now = tsOn('2026-03-15');
  const result = buildMemoryPack({
    profile: baseProfile,
    events: [
      { type: 'cigarette', ts: tsOn('2026-03-14') },
      { type: 'cigarette', ts: tsOn('2026-03-14', 18) },
      { type: 'verre', ts: tsOn('2026-03-13') },
    ],
    zeroDays: [
      { substance: 'cigarette', localDate: '2026-03-13' },
      { substance: 'cigarette', localDate: '2026-03-14' },
      { substance: 'cigarette', localDate: '2026-03-12' },
    ],
    request: { period: 7 },
    now,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const pack = result.pack;
  assert.equal(pack.substance, 'cigarette');
  assert.equal(pack.timezone, TZ);
  assert.equal(pack.from, '2026-03-09');
  assert.equal(pack.to, '2026-03-15');
  assert.equal(pack.total, 2);
  const byDate = Object.fromEntries(pack.days.map((d) => [d.localDate, d]));
  assert.equal(byDate['2026-03-14'].count, 2);
  assert.equal(byDate['2026-03-14'].state, 'conso');
  assert.equal(byDate['2026-03-13'].count, 0);
  assert.equal(byDate['2026-03-13'].state, 'zero_confirme');
  assert.equal(byDate['2026-03-12'].state, 'zero_confirme');
  assert.equal(byDate['2026-03-11'].state, 'sans_saisie');
  assert.equal(pack.cadre.mode, 'reduction');
  assert.equal(pack.cadre.objectifPlafondSemaine, 63);
  assert.equal(pack.cadre.pendingObjectifPlafond, 56);
  assert.equal(pack.cadre.debutAbstinence, undefined);
});

test('buildMemoryPack : mode arrêt expose debutAbstinence, pas de faux plafond', () => {
  const result = buildMemoryPack({
    profile: {
      ...baseProfile,
      mode: 'arret',
      debutAbstinence: 1_700_000_000_000,
      objectifPlafondSemaine: 99,
    },
    events: [],
    zeroDays: [],
    request: { period: 7 },
    now: tsOn('2026-03-15'),
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.pack.cadre.mode, 'arret');
  assert.equal(result.pack.cadre.debutAbstinence, 1_700_000_000_000);
  assert.equal(result.pack.cadre.objectifPlafondSemaine, undefined);
});

test('parseMemoryRequest : ignore user_id et substance du body', () => {
  const parsed = parseMemoryRequest({
    period: 30,
    user_id: 'other-user',
    substance: 'verre',
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.deepEqual(parsed.value, { period: 30 });
  assert.equal('user_id' in parsed.value, false);
  assert.equal('substance' in parsed.value, false);
});

test('parseMemoryRequest : période invalide → 400 shape', () => {
  const parsed = parseMemoryRequest({ period: 15 });
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.equal(parsed.error, 'period_invalid');
});
