# activesg-fast-link

Cloudflare Worker behind the private ActiveSG booking shortcut.

- `src/index.js` — unlock page, session cookie, venue/time-slot page.
- Generate Link: exactly two selected hours open one ActiveSG subvenues link
  carrying both `timeslot` values (both hours listed and booked on one page);
  one hour, or three or more, open one window per hour.
- `src/password.js` — page credential. The password is the `PAGE_PASSWORD`
  secret and is fixed (weekly rotation is disabled; `PasswordCoordinator`
  and the `PASSWORDS` KV stay bound but unused).

Secrets are set only in Cloudflare and never committed:
`PAGE_PASSWORD`, `SESSION_SIGNING_KEY`, `BARK_BASE`, `BARK_DEVICE_KEY`,
`SCHEDULE_TRIGGER_KEY`.

```sh
npm ci
npm test
npx wrangler deploy --dry-run --outdir dist   # build check
npx wrangler deploy                           # production
```
