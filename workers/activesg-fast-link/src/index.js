import { currentCredential, nextSingaporeWeekStart, singaporeWeekId } from './password.js';

export { PasswordCoordinator } from './password.js';

const VENUE_BINDINGS = [
  ["Crescent Girls' School (Secondary) Hall", "VENUE_ID_CRESCENT"],
  ["Delta Sport Hall", "VENUE_ID_DELTA"],
  ["Farrer Park Primary School Hall", "VENUE_ID_FARRER_PARK"],
  ["Heartbeat @ Bedok ActiveSG Sport Hall", "VENUE_ID_HEARTBEAT_BEDOK"],
  ["Clementi Sport Hall", "VENUE_ID_CLEMENTI_SPORT_HALL"],
  ["Peicai Secondary School Hall", "VENUE_ID_PEICAI_SECONDARY_SCHOOL"],
  ["St Gabriel's Secondary School Hall", "VENUE_ID_ST_GABRIELS_SECONDARY_SCHOOL"]
];
const HTML_ENTITIES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};
const validId = (value) => typeof value === "string" && /^[A-Za-z0-9]{21}$/.test(value) && !/(placeholder|replace|changeme|example|dummy|todo|your)/i.test(value) && !/^(.)\1{20}$/.test(value);
const escapeHtml = (value) => value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);
const COOKIE_NAME = "rea_session";
const SESSION_SECONDS = 8 * 60 * 60;
const noStoreHeaders = {
  "content-type": "text/html; charset=UTF-8",
  "cache-control": "private, no-store"
};
function renderUnlockPage(hasError = false) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#090a0d">
    <title>Unlock page</title>
    <style>
        :root { color-scheme: dark; }
        * { box-sizing: border-box; }
        body {
            min-height: 100vh;
            min-height: 100dvh;
            margin: 0;
            padding: 16px;
            display: grid;
            place-items: center;
            color: #f5f5f6;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
            background: radial-gradient(ellipse 700px 360px at 50% -80px, rgba(176, 182, 202, 0.16), transparent 75%), #090a0d;
        }
        .panel {
            width: min(100%, 440px);
            padding: clamp(28px, 6vw, 42px);
            border: 1px solid rgba(244, 244, 247, 0.15);
            border-radius: 28px;
            background: linear-gradient(160deg, #1e2027, #101115);
            box-shadow: 0 28px 90px rgba(0, 0, 0, 0.42);
        }
        .eyebrow { margin: 0 0 20px; color: #c4c5cb; font-size: 13px; font-weight: 650; }
        h1 { margin: 0; font-size: clamp(34px, 8vw, 48px); line-height: 1.08; letter-spacing: -0.05em; }
        .intro { margin: 17px 0 27px; color: #a5a6af; font-size: 15px; line-height: 1.55; }
        label { display: block; margin-bottom: 10px; font-size: 14px; font-weight: 650; }
        input {
            display: block;
            width: 100%;
            min-height: 54px;
            padding: 14px 17px;
            border: 1px solid #35363e;
            border-radius: 16px;
            color: #f5f5f6;
            background: #1d1f25;
            font: inherit;
            transition: border-color 180ms ease, box-shadow 180ms ease;
        }
        input:hover { border-color: #757780; }
        input:focus-visible, button:focus-visible { outline: 2px solid #f7f7f8; outline-offset: 3px; }
        .error { margin: 11px 0 0; color: #ffb9b9; font-size: 13px; line-height: 1.45; }
        button {
            width: 100%;
            min-height: 54px;
            margin-top: 22px;
            padding: 13px 18px;
            border: 1px solid #fff;
            border-radius: 16px;
            color: #141519;
            background: #f1f1f2;
            cursor: pointer;
            font: inherit;
            font-size: 14px;
            font-weight: 700;
            transition: transform 180ms ease, background-color 180ms ease, box-shadow 180ms ease;
        }
        button:hover { transform: translateY(-2px); background: #fff; box-shadow: 0 8px 24px rgba(255, 255, 255, 0.15); }
        button:active { transform: scale(0.98); }
        @media (prefers-reduced-motion: reduce) {
            input, button { transition: none; }
            button:hover, button:active { transform: none; }
        }
    </style>
</head>
<body>
    <main class="panel">
        <p class="eyebrow">Private shortcut</p>
        <h1>Unlock the page.</h1>
        <p class="intro">Enter the page password to choose a venue and time slot.</p>
        <form action="/unlock" method="post">
            <label for="password">Page password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
            ${hasError ? '<p class="error" role="alert">Incorrect password. Try again.</p>' : ""}
            <button type="submit">Unlock page</button>
        </form>
    </main>
</body>
</html>`;
}
async function sessionKey(signingKey) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(signingKey), {
    name: "HMAC",
    hash: "SHA-256"
  }, false, ["sign", "verify"]);
}
function encodeSignature(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function createSession(credential, env, now, maxAge) {
  const expiresAt = String(now + maxAge * 1e3);
  const payload = `${expiresAt}.${credential.week}.${credential.rotationId}`;
  const signature = await crypto.subtle.sign("HMAC", await sessionKey(env.SESSION_SIGNING_KEY), new TextEncoder().encode(payload));
  return `${payload}.${encodeSignature(signature)}`;
}
async function credentialIsCurrent(credential, env) {
  const now = Date.now();
  if (singaporeWeekId(now) !== credential.week) return false;
  const current = await currentCredential(env, now);
  if (!current) return false;
  return current.kind === credential.kind && current.week === credential.week && current.rotationId === credential.rotationId;
}
async function hasValidSession(request, credential, env, now) {
  const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE_NAME}=`));
  const token = cookie?.slice(COOKIE_NAME.length + 1);
  const match = /^(\d{13})\.(\d{4}-\d{2}-\d{2})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{43})$/.exec(token || "");
  if (!match) return false;
  const expiresAt = Number(match[1]);
  if (expiresAt <= now || expiresAt > now + SESSION_SECONDS * 1e3 || expiresAt > nextSingaporeWeekStart(now)) return false;
  if (match[2] !== credential.week || match[3] !== credential.rotationId) return false;
  try {
    const encoded = match[4].replace(/-/g, "+").replace(/_/g, "/");
    const signature = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const payload = `${match[1]}.${match[2]}.${match[3]}`;
    return crypto.subtle.verify("HMAC", await sessionKey(env.SESSION_SIGNING_KEY), signature, new TextEncoder().encode(payload));
  } catch {
    return false;
  }
}
function renderPage(activityId, venues) {
  const options = venues.map(
    ({ name, id }) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`
  ).join("\n                    ");
  const venueCount = `${venues.length} ${venues.length === 1 ? "hall" : "halls"}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#090a0d">
    <title>Venue Selection</title>
    <link rel="preconnect" href="https://activesg.gov.sg">
    <link rel="dns-prefetch" href="//activesg.gov.sg">
    <style>
        :root {
            color-scheme: dark;
            --background: #090a0d;
            --surface-raised: #1d1f25;
            --border: #35363e;
            --text: #f5f5f6;
            --muted: #a5a6af;
            --accent: #f1f1f2;
            --accent-ink: #141519;
        }
        * { box-sizing: border-box; }
        html { background: var(--background); }
        body {
            min-height: 100vh;
            min-height: 100dvh;
            margin: 0;
            padding: clamp(12px, 4vw, 48px);
            display: grid;
            place-items: center;
            color: var(--text);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
            background:
                radial-gradient(ellipse 700px 360px at 50% -80px, rgba(176, 182, 202, 0.16), transparent 75%),
                radial-gradient(ellipse 620px 440px at 100% 100%, rgba(100, 106, 130, 0.11), transparent 78%),
                var(--background);
        }
        ::selection { color: var(--accent-ink); background: var(--accent); }
        button, select { font: inherit; }
        .page { width: min(100%, 720px); min-width: 0; }
        .panel {
            width: 100%;
            min-width: 0;
            border: 1px solid rgba(244, 244, 247, 0.15);
            border-radius: 28px;
            background: linear-gradient(160deg, rgba(30, 32, 39, 0.98), rgba(19, 20, 25, 0.99) 48%, rgba(16, 17, 21, 0.99));
            box-shadow: 0 28px 90px rgba(0, 0, 0, 0.42), 0 0 70px rgba(199, 204, 226, 0.035);
        }
        .disclaimer {
            max-width: 64ch;
            margin: 20px auto 0;
            color: var(--muted);
            font-size: 12px;
            line-height: 1.55;
            text-align: center;
        }
        .masthead { padding: clamp(28px, 5vw, 42px); }
        .eyebrow {
            margin: 0 0 20px;
            color: #c4c5cb;
            font-size: 13px;
            font-weight: 650;
            letter-spacing: 0.01em;
        }
        h1 {
            max-width: 13ch;
            margin: 0;
            color: var(--text);
            font-size: clamp(36px, 6vw, 58px);
            font-weight: 660;
            line-height: 1.06;
            letter-spacing: -0.052em;
        }
        .intro {
            max-width: 54ch;
            margin: 19px 0 0;
            color: var(--muted);
            font-size: 15px;
            line-height: 1.55;
        }
        .target-date { margin: 18px 0 0; color: var(--text); font-size: 15px; font-weight: 650; }
        .module { padding: 24px clamp(28px, 5vw, 42px); border-top: 1px solid rgba(244, 244, 247, 0.09); }
        .module-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 14px;
        }
        .module-head h2 { margin: 0; font-size: 15px; font-weight: 650; line-height: 1.4; }
        .module-head .limit { color: var(--muted); font-size: 12px; white-space: nowrap; }
        .venue-select {
            display: block;
            width: 100%;
            min-width: 0;
            min-height: 56px;
            padding: 14px 18px;
            border: 1px solid var(--border);
            border-radius: 16px;
            color: var(--text);
            background: var(--surface-raised);
            font-size: 14px;
            text-overflow: ellipsis;
            cursor: pointer;
            transition: border-color 180ms ease, background-color 180ms ease, box-shadow 180ms ease;
        }
        .venue-select:hover { border-color: #757780; background: #25272e; }
        .time-slots { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 9px; }
        .time-slot {
            display: grid;
            place-items: center;
            min-width: 0;
            min-height: 52px;
            padding: 9px 5px;
            border: 1px solid var(--border);
            border-radius: 14px;
            color: #e1e1e5;
            background: var(--surface-raised);
            cursor: pointer;
            font-size: 14px;
            font-weight: 650;
            white-space: nowrap;
            transition: transform 180ms cubic-bezier(.2,.8,.2,1), border-color 180ms ease, color 180ms ease, background-color 180ms ease, box-shadow 180ms ease;
        }
        .time-slot:hover { transform: translateY(-2px); border-color: #858791; background: #292b33; }
        .time-slot:active { transform: scale(0.96); }
        .time-slot.selected {
            border-color: var(--accent);
            color: var(--accent-ink);
            background: var(--accent);
            box-shadow: 0 5px 18px rgba(240, 240, 244, 0.14);
        }
        .time-slot.selected:hover { background: #fff; }
        .time-slot:focus-visible, .venue-select:focus-visible, .generate-link:focus-visible {
            outline: 2px solid #f7f7f8;
            outline-offset: 3px;
        }
        .action-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 20px;
            padding: 23px clamp(28px, 5vw, 42px);
            border-top: 1px solid rgba(244, 244, 247, 0.09);
            border-radius: 0 0 28px 28px;
            background: rgba(8, 9, 12, 0.16);
        }
        .selection-meta { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.45; }
        .selection-count { display: block; margin-bottom: 3px; color: var(--text); font-weight: 650; }
        .generate-link {
            display: inline-flex;
            align-items: center;
            justify-content: space-between;
            gap: 22px;
            min-width: 215px;
            min-height: 54px;
            padding: 13px 18px;
            border: 1px solid #fff;
            border-radius: 16px;
            color: var(--accent-ink);
            background: var(--accent);
            cursor: pointer;
            font-size: 14px;
            font-weight: 700;
            transition: transform 180ms cubic-bezier(.2,.8,.2,1), background-color 180ms ease, box-shadow 180ms ease;
        }
        .generate-link:hover { transform: translateY(-2px); background: #fff; box-shadow: 0 8px 24px rgba(255, 255, 255, 0.15); }
        .generate-link:active { transform: scale(0.98); }
        .generate-link .arrow { font-size: 18px; line-height: 1; }
        .booking-actions { display: flex; flex-direction: column; gap: 9px; min-width: 215px; }
        .booking-actions .generate-link { width: 100%; }
        .booking-fallback { padding: 20px clamp(28px, 5vw, 42px); border-top: 1px solid rgba(244, 244, 247, 0.09); }
        .booking-fallback h2 { margin: 0; font-size: 15px; }
        .booking-fallback p { margin: 8px 0 12px; color: var(--muted); font-size: 13px; line-height: 1.5; }
        .booking-fallback ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
        .booking-fallback a { display: block; padding: 13px 16px; border: 1px solid var(--border); border-radius: 14px; color: var(--text); background: var(--surface-raised); font-size: 14px; font-weight: 650; text-decoration: none; }
        .booking-fallback a:hover { border-color: #858791; background: #292b33; }
        @media (max-width: 600px) {
            .panel { border-radius: 22px; }
            .action-row { border-radius: 0 0 22px 22px; }
            .masthead { padding: 25px 20px 23px; }
            .eyebrow { margin-bottom: 16px; }
            h1 { font-size: clamp(34px, 10vw, 43px); }
            .intro { margin-top: 15px; font-size: 14px; }
            .module { padding: 20px; }
            .time-slots { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
            .time-slot { font-size: 13px; }
            .action-row { flex-direction: column; align-items: stretch; gap: 14px; padding: 20px; }
            .booking-actions { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            .venue-select, .time-slot, .generate-link { transition: none; }
            .time-slot:hover, .time-slot:active, .generate-link:hover, .generate-link:active { transform: none; }
        }
    </style>
</head>
<body>
    <div class="page">
    <main class="panel">
        <header class="masthead">
            <p class="eyebrow">Venue selection</p>
            <h1>Find your next session.</h1>
            <p class="intro">Choose a hall and any number of time slots. You get a link for each hour, plus a combined link for each pair of back-to-back hours. All links are listed below; your browser may block some of them from opening automatically.</p>
            <p class="target-date" id="target-date" aria-live="polite"></p>
        </header>
        <section class="module" aria-labelledby="venue-heading">
            <div class="module-head">
                <h2 id="venue-heading">Choose a venue</h2>
                <span class="limit">${venueCount}</span>
            </div>
            <select class="venue-select" id="venue" aria-labelledby="venue-heading">
                    ${options}
            </select>
        </section>
        <section class="module" aria-labelledby="time-heading">
            <div class="module-head">
                <h2 id="time-heading">Pick your time</h2>
                <span class="limit">Choose any number</span>
            </div>
            <div class="time-slots" id="time-slots"></div>
        </section>
        <div class="action-row">
            <p class="selection-meta" aria-live="polite"><span class="selection-count" id="selection-count">0 selected</span><span id="booking-hint">Select one or more time slots.</span></p>
            <div class="booking-actions">
                <button class="generate-link" id="generate-link" type="button">Generate Link <span class="arrow" aria-hidden="true">\u2197</span></button>
            </div>
        </div>
        <section class="booking-fallback" id="booking-fallback" aria-live="polite" aria-labelledby="booking-fallback-heading" hidden>
            <h2 id="booking-fallback-heading">Booking links</h2>
            <p>Tap a link to open it on ActiveSG. Combined links book both hours on one page.</p>
            <ul id="booking-fallback-links"></ul>
        </section>
    </main>
    <footer class="disclaimer">Unofficial personal shortcut. Not affiliated with SportSG / ActiveSG. Book only on the official site with your own Singpass.</footer>
    </div>
    <script>
        const activityId = "${escapeHtml(activityId)}";
        const timeSlots = ['07-08', '08-09', '09-10', '10-11', '11-12', '12-13', '13-14', '14-15', '15-16', '16-17', '17-18', '18-19', '19-20', '20-21', '21-22'];
        const timeSlotsContainer = document.getElementById('time-slots');
        const selectionCount = document.getElementById('selection-count');
        const targetDate = document.getElementById('target-date');
        const generateButton = document.getElementById('generate-link');
        const bookingHint = document.getElementById('booking-hint');
        const bookingFallback = document.getElementById('booking-fallback');
        const bookingFallbackLinks = document.getElementById('booking-fallback-links');
        const selectedTimeSlots = [];
        const slotButtons = new Map();
        const singaporeOffsetMs = 8 * 60 * 60 * 1000;
        const singaporeFlipMinutes = 11 * 60 + 50;
        const dayMs = 24 * 60 * 60 * 1000;
        let flipTimer;

        timeSlots.forEach(slot => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'time-slot';
            button.setAttribute('aria-pressed', 'false');
            button.textContent = slot;
            button.addEventListener('click', () => toggleTimeSlot(slot));
            slotButtons.set(slot, button);
            timeSlotsContainer.appendChild(button);
        });

        function updateSelection() {
            slotButtons.forEach((button, slot) => {
                const position = selectedTimeSlots.indexOf(slot);
                const selected = position !== -1;
                button.classList.toggle('selected', selected);
                button.setAttribute('aria-pressed', String(selected));
            });
            selectionCount.textContent = selectedTimeSlots.length + ' selected';
            const linkCount = selectedTimeSlots.length === 0 ? 0 : buildBookings('', selectedTimeSlots, getFutureDate()).length;
            bookingHint.textContent = linkCount === 0 ? 'Select one or more time slots.'
                : linkCount + (linkCount === 1 ? ' booking link.' : ' booking links.');
            refreshBookingList();
        }

        function toggleTimeSlot(slot) {
            const position = selectedTimeSlots.indexOf(slot);
            if (position !== -1) {
                selectedTimeSlots.splice(position, 1);
            } else {
                selectedTimeSlots.push(slot);
            }
            updateSelection();
        }

        function getFutureDate() {
            const currentDate = new Date();
            const singaporeDate = new Date(currentDate.getTime() + singaporeOffsetMs);
            const singaporeMinutes = singaporeDate.getUTCHours() * 60 + singaporeDate.getUTCMinutes();
            return new Date(currentDate.getTime() + (singaporeMinutes >= singaporeFlipMinutes ? 12 : 11) * dayMs);
        }

        function slotTimestamp(futureDate, slot) {
            const [startHour] = slot.split('-');
            const date = new Date(futureDate.getTime() + singaporeOffsetMs);
            date.setUTCHours(parseInt(startHour, 10) - 8, 0, 0, 0);
            return date.getTime();
        }

        function scheduleFlipRefresh() {
            const now = Date.now();
            const singaporeFlip = new Date(now + singaporeOffsetMs);
            singaporeFlip.setUTCHours(Math.floor(singaporeFlipMinutes / 60), singaporeFlipMinutes % 60, 0, 0);
            if (singaporeFlip.getTime() <= now + singaporeOffsetMs) {
                singaporeFlip.setUTCDate(singaporeFlip.getUTCDate() + 1);
            }
            clearTimeout(flipTimer);
            flipTimer = setTimeout(() => {
                refreshBookingList();
                scheduleFlipRefresh();
            }, singaporeFlip.getTime() - singaporeOffsetMs - now);
        }

        function showTargetDate(futureDate) {
            const firstSlot = slotTimestamp(futureDate, timeSlots[0]);
            const playDate = new Intl.DateTimeFormat('sv-SE', {
                timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit'
            }).format(firstSlot);
            targetDate.textContent = 'Opens booking for: ' + playDate;
        }

        function generateActivesgUrl(venue, slots, futureDate) {
            const timeslots = slots.map(slot => slotTimestamp(futureDate, slot));
            const params = timeslots.map(ts => 'timeslot=' + ts).join('&');
            return 'https://activesg.gov.sg/facility-bookings/activities/' + activityId
                + '/venues/' + venue + '/subvenues?' + params;
        }

        function showBookingList(bookings) {
            bookingFallbackLinks.replaceChildren();
            bookings.forEach(({ slot, url }) => {
                const item = document.createElement('li');
                const link = document.createElement('a');
                link.href = url;
                link.target = '_blank';
                link.rel = 'noopener';
                link.textContent = 'Open ' + slot;
                item.appendChild(link);
                bookingFallbackLinks.appendChild(item);
            });
            bookingFallback.hidden = bookings.length === 0;
        }

        // One link per selected hour, then one combined link for each pair of back-to-back
        // selected hours (ActiveSG lists both hours on one page and books them together).
        // Non-adjacent hours are never combined, and no link spans more than two hours.
        function buildBookings(venue, slots, futureDate) {
            const ordered = slots.slice().sort((a, b) => timeSlots.indexOf(a) - timeSlots.indexOf(b));
            const singles = ordered.map(slot => ({ slot, url: generateActivesgUrl(venue, [slot], futureDate) }));
            const pairs = [];
            for (let i = 1; i < ordered.length; i++) {
                if (timeSlots.indexOf(ordered[i]) - timeSlots.indexOf(ordered[i - 1]) === 1) {
                    const pair = [ordered[i - 1], ordered[i]];
                    pairs.push({ slot: pair.join(' + '), url: generateActivesgUrl(venue, pair, futureDate) });
                }
            }
            return singles.concat(pairs);
        }

        function currentBookings() {
            const futureDate = getFutureDate();
            showTargetDate(futureDate);
            return buildBookings(document.getElementById('venue').value, selectedTimeSlots, futureDate);
        }

        // Rebuilt on every selection, venue or date change so it never shows an earlier selection.
        function refreshBookingList() {
            const bookings = currentBookings();
            showBookingList(bookings);
            return bookings;
        }

        function generateLink() {
            if (selectedTimeSlots.length === 0) {
                alert('Please select at least one time slot.');
                return;
            }
            const bookings = refreshBookingList();
            bookings.forEach(({ url }) => window.open(url, '_blank'));
        }

        showTargetDate(getFutureDate());
        scheduleFlipRefresh();
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                refreshBookingList();
                scheduleFlipRefresh();
            }
        });
        document.getElementById('venue').addEventListener('change', refreshBookingList);
        generateButton.addEventListener('click', generateLink);
    <\/script>
</body>
</html>`;
}
export default {
  /** @param {Request} request @param {WorkerEnv} env */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/" && !(url.pathname === "/unlock" && request.method === "POST")) {
      return new Response("Not found", { status: 404 });
    }
    if (typeof env.SESSION_SIGNING_KEY !== "string" || env.SESSION_SIGNING_KEY.length < 32) {
      return new Response("Session signing key is not configured", { status: 500 });
    }
    const now = Date.now();
    const credential = await currentCredential(env, now);
    if (url.pathname === "/unlock") {
      let password;
      try {
        if (Number(request.headers.get("content-length")) > 1024) throw new Error("Form too large");
        password = (await request.formData()).get("password");
      } catch {
        password = null;
      }
      if (!credential || password !== credential.password || !await credentialIsCurrent(credential, env)) {
        return new Response(renderUnlockPage(true), { status: 401, headers: noStoreHeaders });
      }
      const issuedAt = Date.now();
      const maxAge = Math.max(0, Math.min(SESSION_SECONDS, Math.floor((nextSingaporeWeekStart(issuedAt) - issuedAt) / 1e3)));
      const token = await createSession(credential, env, issuedAt, maxAge);
      if (!await credentialIsCurrent(credential, env)) {
        return new Response(renderUnlockPage(true), { status: 401, headers: noStoreHeaders });
      }
      const secure = url.protocol === "https:" ? "; Secure" : "";
      return new Response(null, {
        status: 303,
        headers: {
          location: "/",
          "set-cookie": `${COOKIE_NAME}=${token}; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=${maxAge}`,
          "cache-control": "private, no-store"
        }
      });
    }
    if (request.method !== "GET") return new Response("Not found", { status: 404 });
    if (!credential || !await hasValidSession(request, credential, env, now) || !await credentialIsCurrent(credential, env)) {
      return new Response(renderUnlockPage(), { headers: noStoreHeaders });
    }
    const venues = VENUE_BINDINGS.map(([name, key]) => ({ name, id: env[key] }));
    if (!validId(env.ACTIVITY_ID) || venues.some(({ id }) => !validId(id))) {
      return new Response("Worker IDs are missing or invalid", { status: 500 });
    }
    return new Response(renderPage(env.ACTIVITY_ID, venues), {
      headers: noStoreHeaders
    });
  },
  /** @param {{ scheduledTime: number }} controller @param {WorkerEnv} env */
  // Weekly password rotation is disabled: the cron trigger is removed in wrangler.jsonc,
  // and this handler is a no-op in case a stale trigger still fires.
  async scheduled() {
    console.log("Password rotation is disabled; nothing to do");
  }
};
