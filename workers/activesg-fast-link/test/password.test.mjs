import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { currentCredential, FIXED_ROTATION_ID } from '../src/password.js';
import { makeEnv, unlock, unlockedPage, worker, TEST_PASSWORD } from './helpers.mjs';

test('fixed password unlocks the page and sets a session cookie', async () => {
  const res = await unlock(makeEnv(), TEST_PASSWORD);
  assert.equal(res.status, 303);
  assert.match(res.headers.get('set-cookie'), /^rea_session=\d{13}\.\d{4}-\d{2}-\d{2}\.fixedpassword000\./);
});

test('wrong, empty and near-miss passwords are rejected', async () => {
  for (const pw of ['', 'nope', TEST_PASSWORD + ' ', TEST_PASSWORD.toUpperCase(), '1234']) {
    const res = await unlock(makeEnv(), pw);
    assert.equal(res.status, 401, `password ${JSON.stringify(pw)}`);
  }
});

test('unlock is refused when PAGE_PASSWORD is not configured', async () => {
  const res = await unlock(makeEnv({ PAGE_PASSWORD: '' }), '');
  assert.equal(res.status, 401);
});

test('session page renders without exposing the password', async () => {
  const res = await unlockedPage(makeEnv());
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Find your next session/);
  assert.ok(!html.includes(TEST_PASSWORD));
});

test('the same password stays valid across Singapore week boundaries', async () => {
  const env = makeEnv();
  const sunLate = Date.parse('2026-11-29T15:59:59Z'); // Sun 23:59:59 SGT
  const monStart = Date.parse('2026-11-29T16:00:00Z'); // Mon 00:00:00 SGT
  const later = Date.parse('2027-03-01T04:00:00Z');
  for (const ts of [sunLate, monStart, later]) {
    const c = await currentCredential(env, ts);
    assert.equal(c.kind, 'fixed');
    assert.equal(c.rotationId, FIXED_ROTATION_ID);
    assert.equal(c.password, TEST_PASSWORD);
  }
});

test('scheduled handler no longer rotates or sends Bark', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('fetch must not be called'); };
  try {
    await worker.scheduled({ scheduledTime: Date.parse('2026-11-29T16:00:00Z') }, makeEnv());
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('wrangler config clears the weekly rotation cron', () => {
  const raw = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const config = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ''));
  assert.deepEqual(config.triggers, { crons: [] });
});
