import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_ADMIN_EMAIL, isCompteAdmin } from './compte-admin.js';

test('isCompteAdmin accepte l’email allowlist exact (trim / casse)', () => {
  assert.equal(isCompteAdmin(DEMO_ADMIN_EMAIL), true);
  assert.equal(isCompteAdmin(` ${DEMO_ADMIN_EMAIL.toUpperCase()} `), true);
});

test('isCompteAdmin refuse autre email, vide ou absent', () => {
  assert.equal(isCompteAdmin('autre@example.com'), false);
  assert.equal(isCompteAdmin(''), false);
  assert.equal(isCompteAdmin(null), false);
  assert.equal(isCompteAdmin(undefined), false);
});
