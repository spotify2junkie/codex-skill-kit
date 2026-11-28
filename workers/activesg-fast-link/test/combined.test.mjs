import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, unlockedPage } from './helpers.mjs';

async function pageScript() {
  const html = await (await unlockedPage(makeEnv())).text();
  return html.slice(html.indexOf('<script>') + 8, html.indexOf('<\/script>'));
}

function extractFunction(script, name) {
  const start = script.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `function ${name} not found`);
  let depth = 0;
  for (let i = script.indexOf('{', start); i < script.length; i++) {
    if (script[i] === '{') depth++;
    if (script[i] === '}' && --depth === 0) return script.slice(start, i + 1);
  }
  throw new Error(`function ${name} not closed`);
}

async function loadBuildBookings() {
  const script = await pageScript();
  const timeSlots = JSON.parse(/const timeSlots = (\[[^\]]*\]);/.exec(script)[1].replace(/'/g, '"'));
  const activityId = /const activityId = "([^"]+)";/.exec(script)[1];
  const body = ['slotTimestamp', 'generateActivesgUrl', 'buildBookings']
    .map((name) => extractFunction(script, name)).join('\n');
  return { script, buildBookings: new Function('timeSlots', 'activityId', 'singaporeOffsetMs',
    `${body}; return buildBookings;`)(timeSlots, activityId, 8 * 60 * 60 * 1000) };
}

const VENUE = 'a3jznoZlsfyJrl43Tbnog';
const FUTURE = new Date(Date.parse('2026-12-10T05:00:00Z')); // Thu 13:00 SGT
const ts = (iso) => String(Date.parse(iso));
const query = (url) => new URL(url).searchParams.getAll('timeslot');

test('two selected hours open one ActiveSG link carrying both timeslots, in time order', async () => {
  const { buildBookings } = await loadBuildBookings();
  const bookings = buildBookings(VENUE, ['20-21', '19-20'], FUTURE);
  assert.equal(bookings.length, 1);
  assert.equal(bookings[0].slot, '19-20 + 20-21');
  const url = new URL(bookings[0].url);
  assert.equal(url.origin + url.pathname,
    `https://activesg.gov.sg/facility-bookings/activities/YLONatwvqJfikKOmB5N9U/venues/${VENUE}/subvenues`);
  assert.deepEqual(query(bookings[0].url), [ts('2026-12-10T11:00:00Z'), ts('2026-12-10T12:00:00Z')]);
});

test('two non-adjacent hours are still combined into one link', async () => {
  const { buildBookings } = await loadBuildBookings();
  const bookings = buildBookings(VENUE, ['18-19', '07-08'], FUTURE);
  assert.equal(bookings.length, 1);
  assert.deepEqual(query(bookings[0].url), [ts('2026-12-09T23:00:00Z'), ts('2026-12-10T10:00:00Z')]);
});

test('one hour, or three or more hours, keep one link per hour', async () => {
  const { buildBookings } = await loadBuildBookings();
  const one = buildBookings(VENUE, ['19-20'], FUTURE);
  assert.equal(one.length, 1);
  assert.deepEqual(query(one[0].url), [ts('2026-12-10T11:00:00Z')]);
  const three = buildBookings(VENUE, ['19-20', '20-21', '21-22'], FUTURE);
  assert.deepEqual(three.map((b) => b.slot), ['19-20', '20-21', '21-22']);
  assert.ok(three.every((b) => query(b.url).length === 1));
});

test('Generate Link opens the bookings from buildBookings', async () => {
  const { script } = await loadBuildBookings();
  assert.match(extractFunction(script, 'generateLink'), /buildBookings\(venue, selectedTimeSlots, futureDate\)/);
});
