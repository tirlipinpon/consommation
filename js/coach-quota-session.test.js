import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearQuotaExhaustedForTests,
  isQuotaExhaustedKnown,
  markQuotaExhausted,
} from './coach-quota-session.js';

test('mark / isQuotaExhaustedKnown par substance + jour', () => {
  clearQuotaExhaustedForTests();
  assert.equal(
    isQuotaExhaustedKnown({ substance: 'cigarette', localDate: '2026-12-10' }),
    false
  );
  markQuotaExhausted({ substance: 'cigarette', localDate: '2026-12-10' });
  assert.equal(
    isQuotaExhaustedKnown({ substance: 'cigarette', localDate: '2026-12-10' }),
    true
  );
  assert.equal(
    isQuotaExhaustedKnown({ substance: 'verre', localDate: '2026-12-10' }),
    false
  );
  assert.equal(
    isQuotaExhaustedKnown({ substance: 'cigarette', localDate: '2026-12-11' }),
    false
  );
});
