import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hydrateParcoursSession,
  normalizeEvent,
  setActiveParcoursId,
  setDemoVisible,
  syncableRows,
  visibleCoachRows,
  visibleEvents,
} from './db.js';

test('parcours masqué hors session ; seul le parcours actif est visible', () => {
  setDemoVisible(false);
  setActiveParcoursId(null);

  const real = normalizeEvent({ id: 1, ts: 10, type: 'cigarette' });
  const demo = normalizeEvent({ id: 2, ts: 20, type: 'verre', origin: 'demo' });
  const pA = normalizeEvent({
    id: 3,
    ts: 30,
    type: 'cigarette',
    origin: 'parcours',
    parcoursId: 'a',
  });
  const pB = normalizeEvent({
    id: 4,
    ts: 40,
    type: 'verre',
    origin: 'parcours',
    parcoursId: 'b',
  });

  assert.deepEqual(visibleEvents([real, demo, pA, pB]), [real]);

  setActiveParcoursId('a');
  assert.deepEqual(visibleEvents([real, demo, pA, pB]), [pA]);

  setActiveParcoursId(null);
  assert.deepEqual(syncableRows([real, demo, pA]), [real]);
});

test('coach rows : même filtre origin parcours', () => {
  setActiveParcoursId(null);
  const real = { id: '1', origin: undefined };
  const parcours = { id: '2', origin: 'parcours', parcoursId: 'x' };
  assert.deepEqual(visibleCoachRows([real, parcours]), [real]);
  setActiveParcoursId('x');
  assert.deepEqual(visibleCoachRows([real, parcours]), [parcours]);
  setActiveParcoursId(null);
});

test('hydrateParcoursSession lit localStorage', () => {
  setActiveParcoursId('hydrate-me');
  setActiveParcoursId(null);
  // set null clears storage; set again then hydrate
  try {
    localStorage.setItem('conso-parcours-active', 'from-storage');
  } catch {
    // node without localStorage — skip
    return;
  }
  assert.equal(hydrateParcoursSession(), 'from-storage');
  setActiveParcoursId(null);
});
