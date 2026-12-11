import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizePushSubscription,
  requireCompteForPush,
} from './push-subscription.js';

test('normalize : refuse sans endpoint', () => {
  assert.throws(
    () =>
      normalizePushSubscription({
        keys: { p256dh: 'abc', auth: 'def' },
      }),
    /endpoint/,
  );
});

test('normalize : refuse sans clés p256dh/auth', () => {
  assert.throws(
    () => normalizePushSubscription({ endpoint: 'https://example.com/push' }),
    /keys/,
  );
  assert.throws(
    () =>
      normalizePushSubscription({
        endpoint: 'https://example.com/push',
        keys: { p256dh: 'abc' },
      }),
    /keys/,
  );
});

test('normalize : garde endpoint et clés', () => {
  const row = normalizePushSubscription({
    endpoint: 'https://fcm.googleapis.com/fcm/send/xyz',
    expirationTime: null,
    keys: { p256dh: 'p256', auth: 'authk' },
  });
  assert.equal(row.endpoint, 'https://fcm.googleapis.com/fcm/send/xyz');
  assert.equal(row.p256dh, 'p256');
  assert.equal(row.auth, 'authk');
});

test('Compte requis pour s’abonner au push serveur', () => {
  assert.equal(requireCompteForPush(null), false);
  assert.equal(requireCompteForPush(''), false);
  assert.equal(requireCompteForPush('user-uuid'), true);
});
