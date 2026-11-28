import worker from '../src/index.js';

// Test-only value; the real page password lives only in the PAGE_PASSWORD secret.
export const TEST_PASSWORD = 'test-only-fixed-pass';

const forbidden = (name) => new Proxy({}, {
  get() { throw new Error(`${name} must not be used`); },
});

export function makeEnv(overrides = {}) {
  return {
    PAGE_PASSWORD: TEST_PASSWORD,
    SESSION_SIGNING_KEY: 'k'.repeat(48),
    ACTIVITY_ID: 'YLONatwvqJfikKOmB5N9U',
    VENUE_ID_CRESCENT: 'S1a100KWjvY7ofteyu0fV',
    VENUE_ID_DELTA: 'a3jznoZlsfyJrl43Tbnog',
    VENUE_ID_FARRER_PARK: 'WHa3066PaItBKX5ZwvueP',
    VENUE_ID_HEARTBEAT_BEDOK: '2vQVXKogKPojlagjzNxeX',
    VENUE_ID_CLEMENTI_SPORT_HALL: 'fU1NDT1wfMMSGcB2GUPst',
    VENUE_ID_PEICAI_SECONDARY_SCHOOL: 'V0cHEdFG8rbptwBMI8yGd',
    VENUE_ID_ST_GABRIELS_SECONDARY_SCHOOL: 'RBC3BhHXlonpOAHS8vVYH',
    // Rotation storage must no longer be touched.
    PASSWORDS: forbidden('PASSWORDS KV'),
    PASSWORD_COORDINATOR: forbidden('PASSWORD_COORDINATOR'),
    BARK_BASE: 'https://bark.invalid/',
    BARK_DEVICE_KEY: 'test-device',
    ...overrides,
  };
}

export async function unlock(env, password) {
  const body = new URLSearchParams({ password });
  return worker.fetch(new Request('https://example.test/unlock', { method: 'POST', body }), env);
}

export async function unlockedPage(env) {
  const res = await unlock(env, TEST_PASSWORD);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  return worker.fetch(new Request('https://example.test/', { headers: { cookie } }), env);
}

export { worker };
