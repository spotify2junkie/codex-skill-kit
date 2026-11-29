# activesg-fast-link

Cloudflare Worker behind the private ActiveSG booking shortcut.

- `src/index.js` — unlock page, session cookie, venue/time-slot page.
- Booking links: one link per selected hour, plus one combined link (two
  `timeslot` values, booked on one ActiveSG page) for each pair of
  back-to-back selected hours. Non-adjacent hours are not combined. The list
  under the button is rebuilt on every selection, venue or date change;
  Generate Link also tries to open every link (pop-up blockers may stop some).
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
