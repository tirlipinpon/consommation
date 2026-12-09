import assert from 'node:assert/strict';
import test from 'node:test';
import {
  baselineSentence,
  capSentence,
  delaySentence,
  densestWindow,
  eventsIn,
  formatDaySpan,
  goalSpan,
  historyReady,
  momentGoalSentence,
  momentSentence,
  progressLine,
  proposeGoals,
  rollingWindows,
  trendSentence,
} from './bilan.js';

const at = (y, m, d, h, min = 0) => new Date(y, m, d, h, min).getTime();

test('la tendance dit le total, le précédent et le pourcentage', () => {
  assert.equal(
    trendSentence(28, 35, 'cigarette'),
    '28 cigarettes ces 7 derniers jours, contre 35 les 7 jours précédents (−20 %).',
  );
  assert.equal(
    trendSentence(35, 28, 'verre'),
    '35 verres ces 7 derniers jours, contre 28 les 7 jours précédents (+25 %).',
  );
  assert.equal(
    trendSentence(4, 0, 'cigarette'),
    '4 cigarettes ces 7 derniers jours, contre 0 les 7 jours précédents.',
  );
  assert.equal(
    trendSentence(0, 5, 'verre'),
    'Aucun verre ces 7 derniers jours, contre 5 les 7 jours précédents (−100 %).',
  );
});

test('le créneau qui se répète est une phrase, pas un pic isolé', () => {
  const now = new Date(2026, 11, 6, 15, 0);
  const { current } = rollingWindows(now);
  /** @type {{ts:number,type:string}[]} */
  const events = [];
  for (let day = 0; day < 4; day++) {
    for (let n = 0; n < 3; n++) {
      events.push({
        ts: at(2026, 10, 30 + day, 18 + n, 0),
        type: 'cigarette',
      });
    }
  }
  for (let n = 0; n < 16; n++) {
    events.push({ ts: at(2026, 11, 1 + (n % 5), 8 + (n % 8), n), type: 'cigarette' });
  }
  const rows = eventsIn(events, 'cigarette', current.start, current.end);
  const peak = densestWindow(rows);
  assert.ok(peak);
  assert.equal(peak.from, 18);
  assert.equal(peak.to, 21);
  assert.equal(peak.count, 12);
  assert.equal(
    momentSentence(peak, 'cigarette'),
    `12 de tes ${peak.total} cigarettes ont été enregistrées entre 18 h et 21 h.`,
  );

  const oneDay = Array.from({ length: 12 }, (_, i) => ({
    ts: at(2026, 11, 5, 19, i),
    type: 'cigarette',
  }));
  for (let n = 0; n < 16; n++) {
    oneDay.push({ ts: at(2026, 11, 4, 8, n), type: 'cigarette' });
  }
  assert.equal(densestWindow(oneDay), null);
});

test('28 cigarettes sur 7 jours complets proposent 25, un décalage, et le créneau', () => {
  const now = new Date(2026, 11, 6, 15, 0);
  /** @type {{ts:number,type:string}[]} */
  const events = [{ ts: at(2026, 10, 20, 9), type: 'cigarette' }];
  for (let day = 29; day <= 35; day++) {
    const date = new Date(2026, 10, day, 9, 0);
    events.push({ ts: date.getTime(), type: 'cigarette' });
  }
  for (let day = 0; day < 4; day++) {
    for (let n = 0; n < 3; n++) {
      events.push({ ts: at(2026, 10, 30 + day, 18 + n, 0), type: 'cigarette' });
    }
  }
  for (let n = 0; n < 9; n++) {
    events.push({ ts: at(2026, 11, 1 + (n % 5), 14, n), type: 'cigarette' });
  }

  const offer = proposeGoals(events, 'cigarette', now);
  assert.equal(offer.ready, true);
  assert.equal(offer.baselineTotal, 28);
  assert.equal(baselineSentence('cigarette', 28), 'Sur les 7 jours complets : 28 cigarettes, soit 4 par jour.');

  const cap = offer.proposals.find((p) => p.kind === 'cap');
  assert.equal(cap.max, 25);
  assert.equal(capSentence('cigarette', 25), 'Cette semaine, je vise 25 cigarettes maximum.');

  const delay = offer.proposals.find((p) => p.kind === 'delay-first');
  assert.equal(delay.days, 3);
  assert.equal(delay.minutes, 30);
  assert.equal(delay.baselineFirstMinute, 9 * 60);
  assert.equal(
    delaySentence('cigarette', 3, 30),
    'Trois jours cette semaine, je décale ma première cigarette de 30 minutes.',
  );
  assert.equal(
    delaySentence('verre', 3, 30),
    'Trois jours cette semaine, je décale mon premier verre de 30 minutes.',
  );

  const moment = offer.proposals.find((p) => p.kind === 'moment-cap');
  assert.ok(moment);
  assert.equal(moment.fromHour, 18);
  assert.equal(moment.toHour, 21);
  assert.equal(
    momentGoalSentence('cigarette', moment.max, 18, 21),
    `Cette semaine, je vise au plus ${moment.max} cigarettes entre 18 h et 21 h.`,
  );
});

test('un historique trop court ne propose pas de pas chiffré', () => {
  const now = new Date(2026, 11, 6, 15, 0);
  const events = [
    { ts: at(2026, 11, 5, 19), type: 'verre' },
    { ts: at(2026, 11, 6, 20), type: 'verre' },
  ];
  assert.equal(historyReady(events, 'verre', now), false);
  assert.equal(proposeGoals(events, 'verre', now).ready, false);
});

test('le suivi compte les chiffres de la fenêtre, sans mot de jugement', () => {
  const events = [
    { ts: at(2026, 11, 6, 10), type: 'cigarette' },
    { ts: at(2026, 11, 6, 19), type: 'cigarette' },
    { ts: at(2026, 11, 7, 11), type: 'cigarette' },
    { ts: at(2026, 11, 8, 19, 30), type: 'cigarette' },
    { ts: at(2026, 11, 14, 19), type: 'cigarette' },
  ];
  const span = goalSpan(new Date(2026, 11, 6, 8));
  assert.equal(span.startDay, '2026-12-06');
  assert.equal(span.endDay, '2026-12-12');
  assert.match(formatDaySpan(span.startDay, span.endDay), /^Du 6 au 12 /);

  const cap = progressLine(
    { ...span, track: 'cigarette', kind: 'cap', max: 25 },
    events,
    new Date(2026, 11, 8, 12),
  );
  assert.equal(cap, 'Cette semaine : 4 cigarettes, objectif 25.');
  assert.doesNotMatch(cap, /bravo|attention|dépass|atteint|bien/i);

  const moment = progressLine(
    {
      ...span,
      track: 'cigarette',
      kind: 'moment-cap',
      max: 9,
      fromHour: 18,
      toHour: 21,
    },
    events,
    new Date(2026, 11, 8, 12),
  );
  assert.equal(moment, 'Cette semaine : 2 cigarettes entre 18 h et 21 h, objectif 9.');

  const delay = progressLine(
    {
      ...span,
      track: 'cigarette',
      kind: 'delay-first',
      days: 3,
      minutes: 30,
      baselineFirstMinute: 9 * 60,
    },
    [
      { ts: at(2026, 11, 6, 10), type: 'cigarette' },
      { ts: at(2026, 11, 7, 8), type: 'cigarette' },
      { ts: at(2026, 11, 8, 9, 40), type: 'cigarette' },
    ],
    new Date(2026, 11, 8, 18),
  );
  assert.equal(
    delay,
    'Cette semaine : 2 jours sur 3, la première cigarette est au moins 30 minutes plus tard que 9 h.',
  );

  const closed = progressLine(
    { ...span, track: 'cigarette', kind: 'cap', max: 25 },
    events,
    new Date(2026, 11, 13, 9),
  );
  assert.equal(closed, 'Semaine close : 4 cigarettes, objectif 25.');
});
