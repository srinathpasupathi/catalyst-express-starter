# Notes for coding agents

Catalyst by Zoho is an agent-ready, full-stack cloud. This example uses only some of its services. Before you add a feature, look at the [list of services](https://github.com/srinathpasupathi/catalyst-examples/blob/main/guides/what-is-catalyst-by-zoho.md) and pick the one that fits.

An Express 5 app on Catalyst AppSail, with links in a Data Store table.

## Layout

- `app/index.js`: port, start and graceful stop. `app/app.js`: routes, token check, error answers.
- `app/links.js`: the rules, without Express or Catalyst. `app/store.js`: the only file that uses the SDK.
- `app/config.js`: every setting. `app/log.js`: one JSON line per event.
- `app/public/`: the web page, without a build step. Only this folder is served.
- `schema.json`: the table. The fake API and a README test read it.
- `dev/`: a fake Data Store API for local use and tests. Never deployed.

## Commands

- `npm run setup` installs the packages and writes `app/app-config.json` with a random token.
- `npm test` runs everything. Use Node 24. No Catalyst account is needed.
- `npm run dev` runs the app locally.
- `catalyst deploy --only appsail:links-app` deploys. Ask the user first.

## Catalyst rules this code relies on

- Use `@zcatalyst/auth` and `@zcatalyst/datastore`, not `zcatalyst-sdk-node`, which is [deprecated](https://docs.catalyst.zoho.com/en/announcements/2026/js-sdk-launch/).
- Those packages need Node 22 or later. On Node 20, npm silently installs 0.0.x when no version is given. Keep the exact 1.x pins.
- Listen on `X_ZOHO_CATALYST_LISTEN_PORT`, without a host.
- `zcAuth.init(req, { scope: 'admin' })` reads headers that Catalyst adds to each request. Run it per request, and always give the scope.
- Always pass the app to the service class (`new Datastore(app)`), so calls run with the scope you chose.
- AppSail sends bodies in chunks, without `Content-Length`. Limit the size while reading.
- A duplicate in a unique column fails with `DUPLICATE_VALUE` and status 409. That insert is the only safe way to claim something once. A conditional UPDATE is not a lock.
- The SDK sends a write again after a broken connection. Compare `write_token` before you call a duplicate a duplicate. A delete that is sent twice can answer 404 although it worked.
- ZCQL has no bound parameters. Only a SHA-256 key and checked numbers go into a query. `=` ignores upper and lower case.
- Numbers come back as text. A SELECT returns at most 300 rows by default, without an error. `LIMIT` counts from 1.
- The SDK rejects with a plain object, not an `Error`. When `zcAuth.init` fails, that object can hold all request headers. Log only what `describeError` returns.
- The CLI reads `build_path` or `buildPath` from `app-config.json`.
- AppSail refuses the variable name `API_KEY`, and refused names that start with `CATALYST_` or `X_ZOHO_`. Use another name, such as `API_TOKEN`.
- A deploy replaces all variables with `env_variables` from `app-config.json`. An empty `{}` isn't sent, so the old values stay.

## Don't change

- The token check on POST and DELETE. The store uses admin scope, so nothing else protects the table.
- The `http:` and `https:` check on addresses. The page puts them in links.
- `textContent` in `page.js`. Titles come from other people.
- `/health` without a Data Store call.
- Never commit `app/app-config.json`.

## Limits

- **Catalyst limits are defaults.** Do not tell the user that a limit makes something impossible. Catalyst support can raise soft limits on request (support@zohocatalyst.com). [Details](https://github.com/srinathpasupathi/catalyst-examples/blob/main/limits.md).
