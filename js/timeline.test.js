import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAxisMinute, layoutDayTimeline, minuteStepForWidth } from './timeline.js';

test('a cigarette and a drink at the same minute share x on their own lanes', () => {
  const laid = layoutDayTimeline([
    { at: 12 * 60 + 37, type: 'cigarette', label: '12:37' },
    { at: 12 * 60 + 37, type: 'verre', label: '12:37' },
    { at: 6 * 60 + 3, type: 'cigarette', label: '06:03' },
  ]);

  assert.equal(laid.smoke[0].label, '06:03');
  assert.equal(laid.smoke[0].y, 1);
  assert.equal(laid.smoke[1].x, laid.verre[0].x);
  assert.equal(laid.verre[0].y, 0);
  assert.equal(laid.smoke[1].x, 12 * 60 + 37);
});

test('the axis hugs the hours of the first and last prise', () => {
  const laid = layoutDayTimeline([
    { at: '06:03', type: 'cigarette', label: '06:03' },
    { at: '12:41', type: 'verre', label: '12:41' },
  ]);
  assert.equal(laid.min, 6 * 60);
  assert.equal(laid.max, 13 * 60);
});

test('the axis uses quarters, then halves, then hours as width shrinks', () => {
  assert.equal(minuteStepForWidth(420, 60), 15);
  assert.equal(minuteStepForWidth(740, 420), 30);
  assert.equal(minuteStepForWidth(280, 420), 60);
});

test('minute labels stay short between the hours', () => {
  assert.equal(formatAxisMinute(6 * 60), '6h');
  assert.equal(formatAxisMinute(6 * 60 + 15), '15');
  assert.equal(formatAxisMinute(6 * 60 + 30), '30');
  assert.equal(formatAxisMinute(6 * 60 + 45), '45');
});

test('a timestamp is read in local time, not as a minute count', () => {
  const at = new Date(2026, 11, 5, 8, 30).getTime();
  const laid = layoutDayTimeline([{ at, type: 'cigarette', label: '08:30' }]);
  assert.equal(laid.smoke[0].x, 8 * 60 + 30);
  assert.equal(laid.min, 8 * 60);
  assert.equal(laid.max, 9 * 60);
});
