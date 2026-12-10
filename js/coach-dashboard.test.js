import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canConfirmZeroDay,
  countCoachConso7d,
  countCoachConsoOnLocalDay,
  effectiveZeroDay,
} from './coach-dashboard.js';

test('countCoachConsoOnLocalDay : compte la substance sur un Jour local', () => {
  const events = [
    { type: 'cigarette', ts: Date.parse('2026-06-15T08:00:00Z') },
    { type: 'cigarette', ts: Date.parse('2026-06-15T18:00:00Z') },
    { type: 'cigarette', ts: Date.parse('2026-06-14T08:00:00Z') },
    { type: 'verre', ts: Date.parse('2026-06-15T09:00:00Z') },
  ];
  assert.equal(
    countCoachConsoOnLocalDay(events, 'cigarette', 'UTC', '2026-06-15'),
    2,
  );
  assert.equal(countCoachConsoOnLocalDay(events, 'verre', 'UTC', '2026-06-15'), 1);
  assert.equal(
    countCoachConsoOnLocalDay(events, 'cigarette', 'UTC', '2026-06-14'),
    1,
  );
});

test('canConfirmZeroDay : vrai seulement si conso du jour = 0', () => {
  const empty = [];
  const withSmoke = [{ type: 'cigarette', ts: Date.parse('2026-06-15T08:00:00Z') }];
  assert.equal(canConfirmZeroDay(empty, 'cigarette', 'UTC', '2026-06-15'), true);
  assert.equal(canConfirmZeroDay(withSmoke, 'cigarette', 'UTC', '2026-06-15'), false);
  assert.equal(canConfirmZeroDay(withSmoke, 'verre', 'UTC', '2026-06-15'), true);
});

test('effectiveZeroDay : ignore un Jour zéro si conso incompatible', () => {
  const zero = { id: 'z1', substance: 'cigarette', localDate: '2026-06-15', updatedAt: 1 };
  assert.equal(effectiveZeroDay(zero, true), zero);
  assert.equal(effectiveZeroDay(zero, false), null);
  assert.equal(effectiveZeroDay(null, true), null);
});

test('countCoachConso7d : compte seulement la substance coachée dans la fenêtre', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');
  const events = [
    { type: 'cigarette', ts: Date.parse('2026-06-15T08:00:00Z') },
    { type: 'cigarette', ts: Date.parse('2026-06-14T08:00:00Z') },
    { type: 'cigarette', ts: Date.parse('2026-06-10T08:00:00Z') }, // dans fenêtre (−5 j)
    { type: 'cigarette', ts: Date.parse('2026-06-08T08:00:00Z') }, // hors (−7 j)
    { type: 'verre', ts: Date.parse('2026-06-15T09:00:00Z') },
  ];
  assert.equal(countCoachConso7d(events, 'cigarette', 'UTC', now), 3);
  assert.equal(countCoachConso7d(events, 'verre', 'UTC', now), 1);
});

test('countCoachConso7d : liste vide → 0', () => {
  assert.equal(countCoachConso7d([], 'cigarette', 'UTC', Date.now()), 0);
});

test('countCoachConso7d : fuseau classe le jour civil correctement', () => {
  // 2026-03-10 23:30 UTC = 11 mars à Paris → jour « aujourd’hui » Paris
  const now = Date.parse('2026-03-11T10:00:00+01:00');
  const events = [
    { type: 'cigarette', ts: Date.parse('2026-03-10T23:30:00Z') },
    { type: 'cigarette', ts: Date.parse('2026-03-04T10:00:00+01:00') }, // −7 j local → hors
  ];
  assert.equal(countCoachConso7d(events, 'cigarette', 'Europe/Paris', now), 1);
});
