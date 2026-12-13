import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeEvent, setDemoVisible, visibleEvents } from './db.js';

test('politique carnet : les Données démo restent hors affichage (visibilité off)', () => {
  const demo = normalizeEvent({ id: 1, ts: 10, type: 'verre', origin: 'demo' });
  const real = normalizeEvent({ id: 2, ts: 20, type: 'cigarette' });
  setDemoVisible(false);
  assert.deepEqual(visibleEvents([demo, real]), [real]);
});
