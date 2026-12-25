'use strict';

// Runs the real app on this machine, with a fake Data Store. Links live in memory and are
// gone when you stop it.
const http = require('node:http');
const { startFakeCatalyst, catalystHeaders } = require('./fake-catalyst');
const { createApp } = require('../app/app');
const { readConfig } = require('../app/config');
const { createStore } = require('../app/store');

const TOKEN = 'local-token-only-for-npm-run-dev-0000';

async function main() {
  await startFakeCatalyst(require('../schema.json'));
  const app = createApp({ config: readConfig({ API_TOKEN: TOKEN, SITE_TITLE: process.env.SITE_TITLE }), createStore });
  const port = Number(process.env.PORT || 9000);
  http.createServer((req, res) => {
    // Catalyst adds these to every request. Locally, this line does it.
    Object.assign(req.headers, catalystHeaders);
    app(req, res);
  }).listen(port, '127.0.0.1', () => console.log(`Open http://127.0.0.1:${port}. The API token is ${TOKEN}`));
}

main();
