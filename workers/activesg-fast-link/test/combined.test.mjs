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
  return new Function('timeSlots', 'activityId', 'singaporeOffsetMs',
    `${body}; return buildBookings;`)(timeSlots, activityId, 8 * 60 * 60 * 1000);
}

// Minimal DOM so the real page script can run: enough for buttons, the venue select and the link list.
function fakeElement(tag = 'div') {
  const listeners = {};
  const el = {
    tag, children: [], textContent: '', hidden: false, value: '', attrs: {},
    classList: { toggle() {} },
    setAttribute(k, v) { el.attrs[k] = v; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    dispatch(type) { (listeners[type] || []).forEach((fn) => fn()); },
    appendChild(child) { el.children.push(child); return child; },
    replaceChildren() { el.children = []; },
  };
  return el;
}

async function runPage({ blockPopups = false } = {}) {
  const script = await pageScript();
  const byId = {};
  const document = {
    getElementById: (id) => (byId[id] ||= fakeElement()),
    createElement: (tag) => fakeElement(tag),
    addEventListener() {},
    visibilityState: 'visible',
  };
  byId['booking-fallback'] = fakeElement('section');
  byId['booking-fallback'].hidden = true; // as in the HTML
  byId.venue = fakeElement('select');
  byId.venue.value = 'a3jznoZlsfyJrl43Tbnog';
  const opened = [];
  const window = { open: (url) => { opened.push(url); return blockPopups ? null : {}; } };
  new Function('document', 'window', 'alert', 'setTimeout', 'clearTimeout', script)(
    document, window, () => {}, () => 0, () => {});
  const buttons = byId['time-slots'].children;
  const page = {
    opened,
    click: (slot) => buttons.find((b) => b.textContent === slot).dispatch('click'),
    generate: () => byId['generate-link'].dispatch('click'),
    setVenue: (id) => { byId.venue.value = id; byId.venue.dispatch('change'); },
    listLabels: () => byId['booking-fallback-links'].children.map((li) => li.children[0].textContent),
    listUrls: () => byId['booking-fallback-links'].children.map((li) => li.children[0].href),
    listHidden: () => byId['booking-fallback'].hidden,
    hint: () => byId['booking-hint'].textContent,
  };
  return page;
}

const VENUE = 'a3jznoZlsfyJrl43Tbnog';
const FUTURE = new Date(Date.parse('2026-12-10T05:00:00Z')); // Thu 13:00 SGT
const hour = (h) => String(Date.parse(`2026-12-10T${String(h - 8).padStart(2, '0')}:00:00Z`));
const query = (url) => new URL(url).searchParams.getAll('timeslot');

test('two back-to-back hours give each hour plus one combined link (3 links)', async () => {
  const buildBookings = await loadBuildBookings();
  const bookings = buildBookings(VENUE, ['09-10', '08-09'], FUTURE);
  assert.deepEqual(bookings.map((b) => b.slot), ['08-09', '09-10', '08-09 + 09-10']);
  assert.deepEqual(bookings.map((b) => query(b.url)), [[hour(8)], [hour(9)], [hour(8), hour(9)]]);
  const url = new URL(bookings[2].url);
  assert.equal(url.origin + url.pathname,
    `https://activesg.gov.sg/facility-bookings/activities/YLONatwvqJfikKOmB5N9U/venues/${VENUE}/subvenues`);
});

test('three back-to-back hours give 3 single links and 2 pair links, never a 3-hour or 8+10 link', async () => {
  const buildBookings = await loadBuildBookings();
  const bookings = buildBookings(VENUE, ['10-11', '08-09', '09-10'], FUTURE);
  assert.deepEqual(bookings.map((b) => b.slot),
    ['08-09', '09-10', '10-11', '08-09 + 09-10', '09-10 + 10-11']);
  assert.deepEqual(bookings.slice(3).map((b) => query(b.url)), [[hour(8), hour(9)], [hour(9), hour(10)]]);
  assert.ok(bookings.every((b) => query(b.url).length <= 2));
});

test('non-adjacent hours are not combined', async () => {
  const buildBookings = await loadBuildBookings();
  assert.deepEqual(buildBookings(VENUE, ['18-19', '07-08'], FUTURE).map((b) => b.slot), ['07-08', '18-19']);
  assert.deepEqual(buildBookings(VENUE, ['08-09', '10-11', '11-12'], FUTURE).map((b) => b.slot),
    ['08-09', '10-11', '11-12', '10-11 + 11-12']);
  assert.deepEqual(buildBookings(VENUE, ['19-20'], FUTURE).map((b) => b.slot), ['19-20']);
});

test('the link list always matches the current selection, not an earlier one', async () => {
  const page = await runPage();
  assert.equal(page.listHidden(), true);
  page.click('08-09');
  page.click('10-11');
  page.generate();
  assert.deepEqual(page.listLabels(), ['Open 08-09', 'Open 10-11']);
  page.click('10-11');
  page.click('09-10');
  assert.deepEqual(page.listLabels(), ['Open 08-09', 'Open 09-10', 'Open 08-09 + 09-10']);
  assert.equal(page.hint(), '3 booking links.');
  page.generate();
  assert.deepEqual(page.listLabels(), ['Open 08-09', 'Open 09-10', 'Open 08-09 + 09-10']);
  page.click('08-09');
  page.click('09-10');
  assert.equal(page.listHidden(), true);
  assert.deepEqual(page.listLabels(), []);
});

test('Generate Link tries to open every link and lists all of them even when pop-ups are blocked', async () => {
  const page = await runPage({ blockPopups: true });
  ['08-09', '09-10', '10-11'].forEach(page.click);
  page.generate();
  assert.equal(page.opened.length, 5);
  assert.deepEqual(page.listUrls(), page.opened);
  assert.deepEqual(page.listLabels(),
    ['Open 08-09', 'Open 09-10', 'Open 10-11', 'Open 08-09 + 09-10', 'Open 09-10 + 10-11']);
  assert.equal(page.listHidden(), false);
});

test('changing the venue rebuilds the listed links', async () => {
  const page = await runPage();
  page.click('19-20');
  page.setVenue('S1a100KWjvY7ofteyu0fV');
  assert.match(page.listUrls()[0], /\/venues\/S1a100KWjvY7ofteyu0fV\//);
});
