import assert from 'node:assert/strict';
import test from 'node:test';
import { MINIMAL_PUSH_BODY, MINIMAL_PUSH_TITLE, buildMinimalPushPayload } from './push-payload.js';

test('payload minimal : titre et corps neutres figés', () => {
  const payload = buildMinimalPushPayload();
  assert.equal(payload.title, MINIMAL_PUSH_TITLE);
  assert.equal(payload.body, MINIMAL_PUSH_BODY);
  assert.equal(payload.title, 'Rappel Consommation');
  assert.equal(payload.body, 'Ouvre l’app pour voir ton rappel.');
});

test('payload minimal : pas de champs sensibles', () => {
  const json = JSON.stringify(buildMinimalPushPayload());
  assert.equal(json.includes('envie'), false);
  assert.equal(json.includes('cigarette'), false);
  assert.equal(json.includes('verre'), false);
  assert.equal(json.includes('conso'), false);
});
