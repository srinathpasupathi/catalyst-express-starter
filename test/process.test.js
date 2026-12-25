'use strict';

// Starts app/index.js the way AppSail does, as its own process.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const { startFakeCatalyst, catalystHeaders } = require('../dev/fake-catalyst');

let fake;
before(async () => { fake = await startFakeCatalyst(require('../schema.json')); });
after(() => fake.stop());

async function start(t, env = {}) {
  const child = spawn(process.execPath, ['index.js'], {
    cwd: path.join(__dirname, '../app'),
    env: { PATH: process.env.PATH, X_ZOHO_CATALYST_CONSOLE_URL: process.env.X_ZOHO_CATALYST_CONSOLE_URL, X_ZOHO_CATALYST_LISTEN_PORT: '0', ...env },
  });
  t.after(() => child.kill('SIGKILL'));
  const app = { child, lines: [] };
  app.exit = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
  app.port = await new Promise((resolve, reject) => {
    child.on('exit', () => reject(new Error(`exited early: ${JSON.stringify(app.lines)}`)));
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (data) => {
        for (const line of String(data).trim().split('\n')) {
          const entry = JSON.parse(line);
          app.lines.push(entry);
          if (entry.message === 'listening') resolve(entry.port);
        }
      });
    }
  });
  return app;
}

test('uses the AppSail port before PORT', async (t) => {
  // 0 means any free port. If the app used PORT instead, it would try to open port 1.
  const app = await start(t, { X_ZOHO_CATALYST_LISTEN_PORT: '0', PORT: '1' });
  assert.notEqual(app.port, 1);
  assert.equal((await fetch(`http://127.0.0.1:${app.port}/health`)).status, 200);
});

test('starts without any configuration and says what is missing', async (t) => {
  const app = await start(t);
  assert.ok(app.lines.some((l) => l.level === 'warn' && l.message.includes('API_TOKEN')));
});

test('SIGTERM lets a running request finish, refuses new ones and exits with 0', async (t) => {
  let release;
  let reached;
  const inDatabase = new Promise((resolve) => { reached = resolve; });
  // A proxy in front of the fake API that holds the query until release() is called.
  const upstream = new URL(process.env.X_ZOHO_CATALYST_CONSOLE_URL);
  const slow = http.createServer((req, res) => {
    reached();
    release = () => req.pipe(http.request({ host: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    }));
  });
  await new Promise((resolve) => slow.listen(0, '127.0.0.1', resolve));
  t.after(() => { slow.close(); slow.closeAllConnections(); });

  const app = await start(t, { X_ZOHO_CATALYST_CONSOLE_URL: `http://127.0.0.1:${slow.address().port}` });
  const url = `http://127.0.0.1:${app.port}`;
  const running = fetch(`${url}/api/links`, { headers: catalystHeaders });
  await inDatabase;
  app.child.kill('SIGTERM');
  while (!app.lines.some((l) => l.message === 'stopping')) await new Promise((resolve) => setTimeout(resolve, 10));
  await assert.rejects(fetch(`${url}/health`, { headers: { connection: 'close' } }));
  release();
  const res = await running;
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).links, []);
  assert.deepEqual(await app.exit, { code: 0, signal: null });
  assert.equal(app.lines.at(-1).message, 'stopped');
});
