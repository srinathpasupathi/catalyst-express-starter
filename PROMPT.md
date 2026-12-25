# The prompts

## Deploy this app

Open this folder in your coding agent and paste this:

```text
Deploy this Express app to my own Catalyst by Zoho project.

Read README.md and AGENTS.md first and follow them. Then:

1. Check that I have Node.js 22 or later and the Catalyst CLI, and that I'm logged in. If I'm not, ask me to run `catalyst login` myself.
2. Run `npm run setup` and `npm test`. Stop if a test fails.
3. Ask me for my Catalyst org ID and project ID. Don't guess them or pick a project for me. Link the folder with `catalyst init` as in the README, and check that catalyst.json still names links-app.
4. Tell me exactly how to create the TeamLinks table, with every column, type and setting, and how to clear the App User permissions. Wait until I say it's done.
5. Show me the project you will deploy to and wait for my yes. Then run `catalyst deploy --only appsail:links-app`.
6. Call /health, add a link, add the same link again (it should answer 409), and delete it. Read the token from app/app-config.json, and don't print it in chat.

Don't weaken the token check to get past an error. If something in the README turns out to be wrong, tell me.
```

## Move your own Express app

Open your own app in your coding agent, with this repo next to it, and paste this:

```text
Prepare this Express app for Catalyst AppSail. Use the folder catalyst-express-starter as the example.

1. Read its README.md ("Move your own app") and AGENTS.md.
2. Go through the 11 rows of the checklist. For each one, show me the files and lines in my app that are affected, or say that nothing is.
3. List everything that writes to disk or keeps state in memory. Suggest where each should go, and wait for my answer.
4. Make the changes. If a variable is called API_KEY, or starts with CATALYST_ or X_ZOHO_, rename it and tell me. Keep my routes and answers the same, and keep the app working on my machine.
5. Run my tests. Start the app with X_ZOHO_CATALYST_LISTEN_PORT=9000, and send it a POST with `Transfer-Encoding: chunked`.

Don't deploy. Don't put secrets in files that git tracks.
```
