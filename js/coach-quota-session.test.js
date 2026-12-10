import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearQuotaExhaustedForTests,
  isQuotaExhaustedKnown,
  markQuotaExhausted,
} from './coach-quota-session.js';

test('mark / isQuotaExhaustedKnown par compte + substance + jour', () => {
  clearQuotaExhaustedForTests();
  assert.equal(
    isQuotaExhaustedKnown({
      userId: 'u1',
      substance: 'cigarette',
      localDate: '2026-12-10',
    }),
    false
  );
  markQuotaExhausted({
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-12-10',
  });
  assert.equal(
    isQuotaExhaustedKnown({
      userId: 'u1',
      substance: 'cigarette',
      localDate: '2026-12-10',
    }),
    true
  );
  assert.equal(
    isQuotaExhaustedKnown({
      userId: 'u2',
      substance: 'cigarette',
      localDate: '2026-12-10',
    }),
    false
  );
  assert.equal(
    isQuotaExhaustedKnown({
      userId: 'u1',
      substance: 'verre',
      localDate: '2026-12-10',
    }),
    false
  );
  assert.equal(
    isQuotaExhaustedKnown({
      userId: 'u1',
      substance: 'cigarette',
      localDate: '2026-12-11',
    }),
    false
  );
});
