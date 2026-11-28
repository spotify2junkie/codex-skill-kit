const SINGAPORE_OFFSET_MS = 8 * 60 * 60 * 1e3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1e3;
const PASSWORD_KEY_PREFIX = "password:";
export function singaporeWeekId(timestamp) {
  const singaporeDate = new Date(timestamp + SINGAPORE_OFFSET_MS);
  const mondayOffset = (singaporeDate.getUTCDay() + 6) % 7;
  singaporeDate.setUTCDate(singaporeDate.getUTCDate() - mondayOffset);
  return singaporeDate.toISOString().slice(0, 10);
}
export function nextSingaporeWeekStart(timestamp) {
  const weekId = singaporeWeekId(timestamp);
  return Date.parse(`${weekId}T00:00:00.000Z`) - SINGAPORE_OFFSET_MS + WEEK_MS;
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomFourDigitPassword() {
  const range = 2 ** 32;
  const limit = Math.floor(range / 1e4) * 1e4;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return String(value[0] % 1e4).padStart(4, "0");
}
function isPasswordRecord(value, weekId) {
  if (value === null || typeof value !== "object") return false;
  const record = (
    /** @type {Record<string, unknown>} */
    value
  );
  return record.week === weekId && typeof record.rotationId === "string" && /^[A-Za-z0-9_-]{16}$/.test(record.rotationId) && typeof record.password === "string" && /^\d{4}$/.test(record.password);
}
async function readRecord(env, weekId) {
  const value = await env.PASSWORDS.get(`${PASSWORD_KEY_PREFIX}${weekId}`, "json");
  return isPasswordRecord(value, weekId) ? value : null;
}
export async function currentCredential(env, timestamp = Date.now()) {
  const week = singaporeWeekId(timestamp);
  try {
    const id = env.PASSWORD_COORDINATOR.idFromName("weekly-password");
    const stub = env.PASSWORD_COORDINATOR.get(id);
    const response = await stub.fetch(`https://password-coordinator/credential?week=${week}`);
    if (!response.ok) return null;
    const status = (
      /** @type {unknown} */
      await response.json()
    );
    if (status === null || typeof status !== "object" || singaporeWeekId(Date.now()) !== week) return null;
    const state = (
      /** @type {Record<string, unknown>} */
      status
    );
    if (state.kind === "bootstrap" && state.week === week && state.rotationId === "bootstrap0000000" && typeof env.PAGE_PASSWORD === "string" && env.PAGE_PASSWORD.length > 0) {
      return { kind: "bootstrap", week, rotationId: state.rotationId, password: env.PAGE_PASSWORD };
    }
    if (state.kind !== "active" || state.week !== week || typeof state.rotationId !== "string") return null;
    const record = await readRecord(env, week);
    if (!record || record.rotationId !== state.rotationId || singaporeWeekId(Date.now()) !== week) return null;
    return { ...record, kind: "weekly" };
  } catch {
    return null;
  }
}
export async function rotatePassword(env, scheduledTime) {
  const scheduledWeek = singaporeWeekId(scheduledTime);
  const currentWeek = singaporeWeekId(Date.now());
  if (scheduledWeek > currentWeek) throw new Error("Refusing a future password rotation");
  const week = scheduledWeek < currentWeek ? currentWeek : scheduledWeek;
  const id = env.PASSWORD_COORDINATOR.idFromName("weekly-password");
  const stub = env.PASSWORD_COORDINATOR.get(id);
  const response = await stub.fetch(`https://password-coordinator/rotate?week=${week}`, { method: "POST" });
  if (!response.ok) throw new Error("Password rotation failed");
  const record = (
    /** @type {unknown} */
    await response.json()
  );
  if (!isPasswordRecord(record, week)) throw new Error("Password rotation returned invalid state");
  return record;
}
export class PasswordCoordinator {
  /** @param {CoordinatorState} state @param {WorkerEnv} env */
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }
  /** @param {Request} request */
  async fetch(request) {
    const url = new URL(request.url);
    const week = url.searchParams.get("week");
    if (!week || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return new Response("Bad request", { status: 400 });
    if (request.method === "GET" && url.pathname === "/credential") {
      return this.state.blockConcurrencyWhile(async () => {
        let rotation = await this.state.storage.get("rotation");
        if (!rotation) {
          if (week !== this.env.PASSWORD_BOOTSTRAP_WEEK) return new Response("Unavailable", { status: 404 });
          const existing = await this.env.PASSWORDS.list({ limit: 1 });
          if (existing.keys.length !== 0) return new Response("Unavailable", { status: 404 });
          rotation = { phase: "bootstrap", week, rotationId: "bootstrap0000000" };
          await this.state.storage.put("rotation", rotation);
        }
        if (rotation.phase === "bootstrap" && rotation.week === week) {
          return Response.json({ kind: "bootstrap", week, rotationId: rotation.rotationId });
        }
        if (rotation.phase === "active" && rotation.week === week) {
          return Response.json({ kind: "active", week, rotationId: rotation.rotationId });
        }
        return new Response("Unavailable", { status: 404 });
      });
    }
    if (request.method === "POST" && url.pathname === "/rotate") {
      const rotation = await this.state.blockConcurrencyWhile(async () => {
        const previous = await this.state.storage.get("rotation");
        if (previous && week < previous.week) return { response: new Response("Unavailable", { status: 409 }) };
        if (previous?.week === week && previous.phase === "active") {
          return { response: Response.json({ week, rotationId: previous.rotationId, password: previous.password }) };
        }
        let record2;
        if (previous?.week === week && previous.phase === "pending") {
          record2 = previous;
        } else {
          let password = randomFourDigitPassword();
          const previousPassword = previous?.phase === "bootstrap" ? this.env.PAGE_PASSWORD : previous?.password;
          while (password === previousPassword || password === this.env.PAGE_PASSWORD) {
            password = randomFourDigitPassword();
          }
          record2 = { phase: "pending", week, rotationId: randomToken(), password };
          await this.state.storage.put("rotation", record2);
        }
        return { record: record2 };
      });
      if (rotation.response) return rotation.response;
      const record = rotation.record;
      await this.env.PASSWORDS.put(`${PASSWORD_KEY_PREFIX}${week}`, JSON.stringify({
        week,
        rotationId: record.rotationId,
        password: record.password
      }));
      return this.state.blockConcurrencyWhile(async () => {
        const pending = await this.state.storage.get("rotation");
        if (pending?.week === week && pending.rotationId === record.rotationId && pending.phase === "active") {
          return Response.json({ week, rotationId: pending.rotationId, password: pending.password });
        }
        if (pending?.phase !== "pending" || pending.week !== week || pending.rotationId !== record.rotationId) return new Response("Unavailable", { status: 409 });
        const active = { ...record, phase: "active" };
        await this.state.storage.put("rotation", active);
        return Response.json({ week, rotationId: active.rotationId, password: active.password });
      });
    }
    return new Response("Not found", { status: 404 });
  }
}
export async function notifyBark(env, password) {
  if (typeof env.BARK_DEVICE_KEY !== "string" || env.BARK_DEVICE_KEY.length === 0) {
    throw new Error("Bark device key is not configured");
  }
  let endpoint;
  try {
    const base = new URL(env.BARK_BASE);
    if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
      throw new Error("invalid Bark configuration");
    }
    base.pathname = "/push";
    endpoint = base.toString();
  } catch {
    throw new Error("Bark configuration is invalid");
  }
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        device_key: env.BARK_DEVICE_KEY,
        title: "ActiveSG weekly password",
        body: password
      })
    });
  } catch {
    console.log("Bark HTTP status unavailable");
    throw new Error("Bark request failed");
  }
  console.log("Bark HTTP status", response.status);
  if (response.status !== 200) throw new Error(`Bark request failed with status ${response.status}`);
  return response.status;
}

