# Test results

I work on Catalyst at Zoho. These are the results of running this version on a live Catalyst project, with made-up links.

## Setup

| | |
|---|---|
| Test date | 25 December 2026 |
| Catalyst environment | Development, India data centre |
| App | AppSail, stack `node24` (it ran v24.22.3), 512 MB |
| Tools | Catalyst CLI 1.30.0, Node.js 24, npm |
| SDK | `@zcatalyst/auth` 1.0.1, `@zcatalyst/datastore` 1.0.0 |

One short session. The timings are observations, not a guarantee.

## From a clean copy to the first answer

| Step | Time |
|---|---|
| `npm run setup` and `npm test` (23 tests passed) | 2 s |
| `catalyst init --org YOUR_ORG_ID -p YOUR_PROJECT_ID -ni` | 2 s |
| `catalyst deploy --only appsail:links-app` | 6 s |
| First `GET /health` | 0.7 s |

The time to create the table isn't in here, and npm may have had the packages in its cache. The table was created through the Catalyst API with the columns from the README, not by hand in the console.

`node_modules` was removed before the deploy. The `predeploy` script installed the packages again, and the uploaded app started with them:

```text
Executing predeploy script in app
> npm ci --omit=dev
added 71 packages, and audited 72 packages in 449ms
DEPLOYMENT SUCCESSFUL: links-app
```

## The API

`APP` is the app's URL and `TOKEN` is `API_TOKEN`.

| Request | Answer |
|---|---|
| `curl $APP/health` | 200 `{"ok":true,"configured":true}` |
| `curl "$APP/api/links?page=1"`, no token | 200 `{"links":[],"nextPage":null}` |
| `POST /api/links` with `https://example.com` | 201 with the link |
| The same address again, written as `https://EXAMPLE.com/` | 409 with the existing link |
| POST without a token, or with a wrong one | 401 |
| DELETE without a token | 401 |
| `javascript:alert(1)` as the address | 400 `url must start with http:// or https://` |
| A body that isn't JSON | 400 `Body is not valid JSON` |
| `Content-Type: text/plain` | 415 |
| An unknown `charset` | 415. It was a 500 at first, and is fixed in this version. |
| A 12 kB body | 413 `Request is too large` |
| `?page=0` | 400 |
| `/app-config.json` | 404 |
| DELETE, then the same DELETE again | 204, then 404 |

- **Chunked bodies.** A POST sent in two chunks without `Content-Length` answered 201. A chunked body of 16 kB answered 413.
- **Token and SDK together.** The `Authorization` header reached the app, and the SDK could read and write Data Store in the same request.
- **Paging.** 117 links came back as pages of 50, 50 and 17, each link once.

## The same address, 20 times at once

20 POST requests with the same new address, started together. Six rounds, the same result each time:

```text
20 at once -> {"201":1,"409":19}   different link IDs: 1
```

## Settings and deploys

| `env_variables` in the deploy | Result |
|---|---|
| `API_TOKEN` and `SITE_TITLE` | Both reached the app |
| `API_TOKEN` only | `SITE_TITLE` was gone |
| `{}` | The old `API_TOKEN` was still there |
| One other variable | `API_TOKEN` was gone |

An edit in the console was not tested.

These names were refused with `environment_variables must not contain reserved keywords`: `API_KEY`, `api_key`, `CATALYST_TEST`, `X_ZOHO_TEST`, `X_ZOHO_CATALYST_TEST`. About 45 other common names were accepted, among them `PORT`, `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `SECRET_KEY`, `ACCESS_TOKEN`, `OPENAI_API_KEY` and `MY_API_KEY`.

## The page

Looked at in a browser with four links, at 1280 and 375 pixels wide, in light and dark mode. Nothing was cut off and the page didn't scroll sideways. The form was not submitted from the live page.

## Not tested

- Whether AppSail sends `SIGTERM` before it stops an instance, and where the log lines show up in the console. The log service didn't answer during the test.
- The step that clears the App User permissions.
- The Production environment.
