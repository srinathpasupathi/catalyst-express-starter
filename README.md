# Express starter for Catalyst by Zoho AppSail

Deploy an Express app on [Catalyst by Zoho](https://catalyst.zoho.com/) AppSail, with a short checklist for moving an Express app you already have. The sample app is a shared list of team links with a small web page and its data in Data Store.

I work on Catalyst at Zoho. This is my own example, not an official Zoho product.

**About Catalyst by Zoho:** it is an [agent-ready, full-stack cloud](https://catalyst.zoho.com/). One project brings front-end hosting, functions, app hosting, databases, file storage, sign-in, jobs, events and AI services. Coding agents can work with it through [agent skills](https://catalyst.zoho.com/catalyst-agent-skills.html), an [MCP server](https://docs.catalyst.zoho.com/en/ai-toolkit/catalyst-mcp-server/overview/) and a [CLI mode without prompts](https://docs.catalyst.zoho.com/en/ai-toolkit/ni-cli/motivation/).

## Status

Measured on 25 December 2026 in the Development environment (India data centre), with Catalyst CLI 1.30.0:

- **Run live on AppSail:** the deploy with the `predeploy` script, the page, every route, chunked bodies, bad input, missing and wrong tokens, paging, and 20 requests adding the same address at once. The smallest version below was deployed too. Details are in [RESULTS.md](RESULTS.md).
- **Tested only locally:** a lost answer from Data Store, a busy or broken Data Store, timeouts, and the clean stop on `SIGTERM`. There are 23 automated tests on Node.js 24.
- **Not tested:** whether AppSail sends `SIGTERM`, the log page in the console, the step that clears the App User permissions, adding a link through the form on the live page, and the Production environment.

## Move your own app

| | Change | In this repo |
| --- | --- | --- |
| 1 | **Port.** Listen on `X_ZOHO_CATALYST_LISTEN_PORT`, on all interfaces, [within 10 seconds](https://docs.catalyst.zoho.com/en/serverless/help/appsail/appsail-basics/) by default. Leave out `localhost`. | `app/index.js` |
| 2 | **Request bodies.** They arrive in chunks, without a `Content-Length` header. `express.json()` is fine with that. Remove code that needs the header, and limit the size while you read. | `app/app.js` |
| 3 | **Disk.** Don't keep uploads, SQLite files or sessions on it. Instances come and go. Use Data Store for rows and [Stratus](https://docs.catalyst.zoho.com/en/cloud-scale/help/stratus/introduction/) for files. | `app/store.js` |
| 4 | **Memory.** The same goes for sessions, caches, rate limits and `setInterval` jobs. An app can run on several instances, and [idle ones are stopped after 5 minutes](https://docs.catalyst.zoho.com/en/serverless/help/appsail/appsail-basics/). Use [Job Scheduling](https://docs.catalyst.zoho.com/en/job-scheduling/) for timed work. | |
| 5 | **Configuration.** Put your `.env` values under `env_variables` in `app-config.json` and read them with `process.env`. Don't commit that file. Rename a variable called `API_KEY`: AppSail refuses that name. | `app/config.js` |
| 6 | **SDK.** Call `zcAuth.init(req, { scope })` inside each request, not once at startup. | `app/store.js` |
| 7 | **Long requests.** A request has [30 seconds](https://docs.catalyst.zoho.com/en/serverless/help/appsail/appsail-basics/) by default. Give outside calls a shorter timeout and move long work to a job. | `app/store.js` |
| 8 | **Health check.** Add a route that answers without the database. | `app/app.js` |
| 9 | **Stop.** On `SIGTERM`, finish the running requests and exit. The docs don't promise a signal, so never keep unsaved data in memory. | `app/index.js` |
| 10 | **Logs.** Write one line per event to stdout. No log files. Never log request headers: they hold credentials. | `app/log.js` |
| 11 | **Packages.** AppSail [doesn't install them](https://docs.catalyst.zoho.com/en/serverless/help/appsail/catalyst-managed-runtimes/key-concepts/#common-build-files). Upload `node_modules`. The `predeploy` script runs `npm ci` first. | `app/app-config.example.json` |

The smallest version is one changed line and two files. `npm ci` needs a `package-lock.json`, so keep yours. In your server file:

```js
app.listen(process.env.X_ZOHO_CATALYST_LISTEN_PORT || 3000);
```

`app-config.json`, next to your `package.json`:

```json
{
  "command": "node index.js",
  "build_path": "./",
  "stack": "node24",
  "memory": 512,
  "env_variables": {},
  "scripts": { "predeploy": "npm ci --omit=dev" }
}
```

`catalyst.json`, one folder up, where `source` is your app's folder:

```json
{ "appsail": [{ "name": "my-app", "source": "app" }] }
```

## How the sample is built

```text
Browser or curl
  v
app/  on AppSail
  index.js   port, start and stop
  app.js     routes, token check, errors
  links.js   the rules, without Express or Catalyst
  store.js   the only file that calls Catalyst
  v
Data Store: the table TeamLinks
```

## Try it on your machine

You need Node.js 22 or later. I use 24. You don't need a Catalyst account for this part.

```bash
git clone https://github.com/srinathpasupathi/catalyst-express-starter.git
cd catalyst-express-starter
npm run setup    # installs the packages and makes a random token
npm run dev      # http://127.0.0.1:9000
```

`npm run dev` runs the real app against `dev/fake-catalyst.js`, a small stand-in that forgets everything when you stop it. `npm test` runs the tests.

## Deploy it

The quickest way is to open the repo in a coding agent and paste the prompt from [PROMPT.md](PROMPT.md).

To do it yourself, you need a Catalyst project and the Catalyst CLI (`npm install -g zcatalyst-cli`, then `catalyst login`).

1. Run `npm run setup` if you haven't yet. It writes `app/app-config.json`, which the deploy needs. Then link the folder to your project. This keeps the app in `catalyst.json` and only changes the spacing of the file. The project ID is in the [General settings](https://docs.catalyst.zoho.com/en/getting-started/set-up-a-catalyst-project/general-settings/) of your project, and the org ID is part of the [console URL](https://docs.catalyst.zoho.com/en/getting-started/catalyst-organizations/).

   ```bash
   catalyst init --org YOUR_ORG_ID -p YOUR_PROJECT_ID -ni
   ```

2. In the console, open **CloudScale > Data Store** and create the table `TeamLinks`:

   | Column | Type | Mandatory | Unique |
   | --- | --- | --- | --- |
   | `url_key` | Var Char | yes | **yes** |
   | `write_token` | Var Char | yes | no |
   | `link_url` | Text | yes | no |
   | `link_title` | Var Char | yes | no |
   | `created_ms` | BigInt | yes | no |

   In the table's [Scopes & Permissions](https://docs.catalyst.zoho.com/en/cloud-scale/help/data-store/scopes-and-permissions/), clear every permission of the **App User** role. The app uses admin scope and doesn't need them.

3. Deploy. The CLI prints the app's URL.

   ```bash
   catalyst deploy --only appsail:links-app
   ```

4. Open the URL and add a link. The token is `API_TOKEN` in `app/app-config.json`.

| Setting | Needed | What it's for |
| --- | --- | --- |
| `API_TOKEN` | Yes | Adds and deletes links. At least 32 characters. `npm run setup` makes one. |
| `SITE_TITLE` | No | The heading of the page. |

If `API_TOKEN` is missing or too short, the app still starts. It logs a warning, and nobody can add or delete links.

## The API

```bash
APP=https://YOUR_APP_URL
TOKEN=your-api-token

curl $APP/health
curl "$APP/api/links?page=1"
curl -X POST $APP/api/links -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"url":"https://example.com","title":"Team wiki"}'
curl -X DELETE $APP/api/links/ID -H "Authorization: Bearer $TOKEN"
```

Adding an address that's already there answers 409 with the existing link. Other errors look like `{"error":"bad_request","message":"title is empty"}`.

## Things that can catch you out

- **On Node 20, npm quietly installs an old SDK.** `npm install @zcatalyst/auth` gives you 0.0.4 instead of 1.0.1, because the 1.x packages ask for Node 22 or later. This repo pins exact versions and uses the `node24` stack.
- **Anyone can read the links.** Only adding and deleting needs the token, and everyone with the token has the same rights.
- **An app that needs `Content-Length` refuses every POST.** AppSail forwarded bodies without it. Measured on 25 December 2026 in the Development environment.
- **The start command doesn't run in a shell.** `node index.js` works. To use a variable in the command, wrap it as `sh -c '...'` ([docs](https://docs.catalyst.zoho.com/en/serverless/help/appsail/appsail-configurations/#startup-commands)).
- **Some variable names are refused.** With `API_KEY`, the deploy fails with "environment_variables must not contain reserved keywords". So did `CATALYST_TEST` and `X_ZOHO_TEST`. `API_TOKEN`, `OPENAI_API_KEY`, `PORT`, `NODE_ENV` and `DATABASE_URL` were accepted. Measured on 25 December 2026 in the Development environment.
- **Change settings in `app-config.json`.** A deploy replaced the whole set of variables with the ones in that file, so don't count on an edit in the console to last. The exception is an empty `"env_variables": {}`: the CLI doesn't send it, and the old values stay. To remove the last secret, deploy with one harmless variable instead. Measured on the same day.
- **`url_key` has to be unique.** It stops two people from adding the same address at the same moment. A check followed by an insert would not.
- **The SDK can send a write twice.** It tries again when the connection breaks. `write_token` shows whether the row that's already there is your own.
- **Two people who add the same page with different addresses get two links.** `example.com` and `www.example.com` are different to this app.
- **`LIMIT` in ZCQL counts from 1.** The first page starts at row 1, not 0.
- **Logs are in the console** under **DevOps > Logs**, with **Log Type** set to **Application** ([docs](https://docs.catalyst.zoho.com/en/faq/serverless/appsail-execution-failed/)). Look there first when the app doesn't start.

## When not to use this

- You only need a few small endpoints. A Catalyst [function](https://docs.catalyst.zoho.com/en/serverless/help/functions/introduction/) is less to look after.
- You need long-lived connections, or requests that take longer than the default 30 seconds.
- Your app needs system packages. Look at [custom runtimes](https://docs.catalyst.zoho.com/en/serverless/help/appsail/custom-runtimes/container-registry-services/), but the Catalyst SDK [isn't available there](https://docs.catalyst.zoho.com/en/serverless/help/appsail/implement-catalyst-sdk/).

## Limits

Limits of Catalyst itself that this repo mentions are defaults or what one test project showed, not fixed ceilings. Catalyst support can raise soft limits on request: write to support@zohocatalyst.com with your project, the limit and the number you need. See [Catalyst limits and how to raise them](https://github.com/srinathpasupathi/catalyst-examples/blob/main/limits.md).

## Related examples

- [catalyst-crud-quickstart](https://github.com/srinathpasupathi/catalyst-crud-quickstart): start here: the smallest REST API with a database
- [catalyst-django-starter](https://github.com/srinathpasupathi/catalyst-django-starter): deploy a Django app, or move your own
- [catalyst-flask-starter](https://github.com/srinathpasupathi/catalyst-flask-starter): deploy a Flask app, or move your own
- [catalyst-spring-boot-starter](https://github.com/srinathpasupathi/catalyst-spring-boot-starter): deploy a Spring Boot app, or move your own

All examples, sorted by what you want to build: [catalyst-examples](https://github.com/srinathpasupathi/catalyst-examples).

## License

[MIT](LICENSE)
