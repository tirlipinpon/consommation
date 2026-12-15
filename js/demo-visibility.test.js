import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeEvent, setDemoVisible, visibleEvents } from './db.js';

test('les événements demo restent masqués tant que la session n’est pas autorisée', () => {
  const demo = normalizeEvent({ id: 1, ts: 10, type: 'verre', origin: 'demo' });
  const real = normalizeEvent({ id: 2, ts: 20, type: 'cigarette' });
  assert.equal(demo.origin, 'demo');
  assert.equal(real.origin, undefined);

  setDemoVisible(false);
  assert.deepEqual(visibleEvents([demo, real]), [real]);

  setDemoVisible(true);
  assert.deepEqual(visibleEvents([demo, real]), [demo, real]);

  setDemoVisible(false);
});
