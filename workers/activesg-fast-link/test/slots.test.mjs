import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, unlockedPage } from './helpers.mjs';

const EXPECTED = ['07-08', '08-09', '09-10', '10-11', '11-12', '12-13', '13-14', '14-15',
  '15-16', '16-17', '17-18', '18-19', '19-20', '20-21', '21-22'];

async function pageScript() {
  const html = await (await unlockedPage(makeEnv())).text();
  return html.slice(html.indexOf('<script>') + 8, html.indexOf('<\/script>'));
}

function extractFunction(script, name) {
  const start = script.indexOf(`function ${name}(`);
  let depth = 0;
  for (let i = script.indexOf('{', start); i < script.length; i++) {
    if (script[i] === '{') depth++;
    if (script[i] === '}' && --depth === 0) return script.slice(start, i + 1);
  }
  throw new Error(`function ${name} not found`);
}

test('page offers the three morning slots before the existing 10-22 slots', async () => {
  const script = await pageScript();
  const match = /const timeSlots = (\[[^\]]*\]);/.exec(script);
  assert.ok(match);
  assert.deepEqual(JSON.parse(match[1].replace(/'/g, '"')), EXPECTED);
});

test('morning slots map to 07:00, 08:00 and 09:00 Singapore time on the target date', async () => {
  const script = await pageScript();
  const slotTimestamp = new Function('singaporeOffsetMs',
    `${extractFunction(script, 'slotTimestamp')}; return slotTimestamp;`)(8 * 60 * 60 * 1000);
  const futureDate = new Date(Date.parse('2026-12-10T05:00:00Z')); // Thu 13:00 SGT
  const sgt = (ts) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Singapore', dateStyle: 'short', timeStyle: 'short',
  }).format(ts);
  assert.equal(sgt(slotTimestamp(futureDate, '07-08')), '2026-12-10 07:00');
  assert.equal(sgt(slotTimestamp(futureDate, '08-09')), '2026-12-10 08:00');
  assert.equal(sgt(slotTimestamp(futureDate, '09-10')), '2026-12-10 09:00');
  assert.equal(sgt(slotTimestamp(futureDate, '10-11')), '2026-12-10 10:00');
  assert.equal(sgt(slotTimestamp(futureDate, '21-22')), '2026-12-10 21:00');
  // Just after midnight SGT the target date must not slip to the previous day.
  const earlyDate = new Date(Date.parse('2026-12-09T16:30:00Z')); // Thu 00:30 SGT
  assert.equal(sgt(slotTimestamp(earlyDate, '07-08')), '2026-12-10 07:00');
});
