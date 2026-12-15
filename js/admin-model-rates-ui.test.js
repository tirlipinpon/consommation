import assert from 'node:assert/strict';
import test from 'node:test';
import { sortModelRateRows } from './coach-ai-socle.js';

test('Tokens table sort seam: date desc puts newest first', () => {
  const rows = [
    {
      model: 'a',
      inPerMillionUsd: 0.1,
      outPerMillionUsd: 0.2,
      rateDate: '2026-12-01',
    },
    {
      model: 'b',
      inPerMillionUsd: 0.3,
      outPerMillionUsd: 0.4,
      rateDate: '2026-12-15',
    },
  ];
  assert.equal(sortModelRateRows(rows, 'rateDate', 'desc')[0].model, 'b');
});
