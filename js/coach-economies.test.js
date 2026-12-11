import assert from 'node:assert/strict';
import test from 'node:test';
import { addCalendarDays, formatLocalDate } from './coach-settings.js';
import {
  countConfirmedZerosInWindow,
  getEconomiesView,
} from './coach-economies.js';

const TZ = 'Europe/Paris';

/** @param {string} localDate @param {number} [hour] */
function tsOn(localDate, hour = 12) {
  // noon local-ish via Date with offset-friendly construction
  return new Date(`${localDate}T${String(hour).padStart(2, '0')}:00:00+01:00`).getTime();
}

/**
 * @param {number} count
 * @param {string} today
 * @param {string} [substance]
 */
function zerosEndingAt(count, today, substance = 'cigarette') {
  /** @type {{ id: string, substance: string, localDate: string, updatedAt: number }[]} */
  const rows = [];
  for (let i = 0; i < count; i++) {
    const localDate = addCalendarDays(today, -(count - 1 - i));
    rows.push({
      id: `z-${localDate}`,
      substance,
      localDate,
      updatedAt: 1,
    });
  }
  return rows;
}

test('0/7 : non éligible, empty Dès 7/7, euros null', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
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
  assert.equal(today, '2026-03-15');
});

test('6/7 : non éligible, empty N/7', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
  const zeros = zerosEndingAt(6, today);
  // place the 6 zeros on today..today-5 (missing today-6)
  const shifted = zeros.map((z, i) => ({
    ...z,
    localDate: addCalendarDays(today, -i),
  }));
  const view = getEconomiesView({
    zeros: shifted,
    events: [],
    substance: 'cigarette',
    timeZone: TZ,
    consoHabituelleJour: 10,
    prixUnitaire: 0.5,
    now,
  });
  assert.equal(view.confirmedCount, 6);
  assert.equal(view.eligible, false);
  assert.equal(view.euros, null);
  assert.equal(view.emptyLabel, '6/7 jours confirmés');
});

test('7/7 : eligible, floor(7 × conso × prix)', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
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

test('floor sur prix fractionnaire : 7 × 3 × 0.33 → 6', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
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
    consoHabituelleJour: 3,
    prixUnitaire: 0.33,
    now,
  });
  assert.equal(view.euros, 6);
});

test('zéro incompatible (conso le même jour) exclu du count', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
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
  const n = countConfirmedZerosInWindow(zeros, events, 'cigarette', TZ, now);
  assert.equal(n, 6);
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

test('jour sans saisie sans Jour zéro ne compte pas', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
  // only 2 zeros, rest empty days
  const zeros = [
    { id: 'a', substance: 'cigarette', localDate: today, updatedAt: 1 },
    {
      id: 'b',
      substance: 'cigarette',
      localDate: addCalendarDays(today, -1),
      updatedAt: 1,
    },
  ];
  const n = countConfirmedZerosInWindow(zeros, [], 'cigarette', TZ, now);
  assert.equal(n, 2);
});

test('prix 0 + 7/7 → 0 €', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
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
    prixUnitaire: 0,
    now,
  });
  assert.equal(view.eligible, true);
  assert.equal(view.euros, 0);
});

test('autre substance ignorée', () => {
  const now = tsOn('2026-03-15');
  const today = formatLocalDate(now, TZ);
  const zeros = [];
  for (let i = 0; i < 7; i++) {
    zeros.push({
      id: `z${i}`,
      substance: 'verre',
      localDate: addCalendarDays(today, -i),
      updatedAt: 1,
    });
  }
  const n = countConfirmedZerosInWindow(zeros, [], 'cigarette', TZ, now);
  assert.equal(n, 0);
});
