'use strict';

// The real Express app and the real Catalyst SDK, against the fake Data Store API.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { startFakeCatalyst, catalystHeaders } = require('../dev/fake-catalyst');
const { createApp } = require('../app/app');
const { readConfig } = require('../app/config');
const { createStore, inTime } = require('../app/store');

const TOKEN = 'test-token-0123456789-0123456789-0123456789';
const real = { log: console.log, error: console.error };
let fake;
let server;
let base;
let lines;

const listen = (env) => new Promise((resolve) => {
  const s = createApp({ config: readConfig(env), createStore }).listen(0, '127.0.0.1', () => resolve(s));
});
const stop = (s) => new Promise((resolve) => { s.close(resolve); s.closeAllConnections(); });

before(async () => {
  fake = await startFakeCatalyst(require('../schema.json'));
  server = await listen({ API_TOKEN: TOKEN, SITE_TITLE: 'Our links' });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  Object.assign(console, real);
  await stop(server);
  await fake.stop();
});
beforeEach(() => {
  fake.tables.TeamLinks.rows.length = 0;
  fake.queries.length = 0;
  fake.calls.length = 0;
  fake.intercept = null;
  lines = [];
  console.log = (line) => lines.push(line);
  console.error = (line) => lines.push(line);
});

async function call(method, path, body, headers = {}, at = base) {
  const res = await fetch(at + path, {
    method,
    headers: { ...catalystHeaders, authorization: `Bearer ${TOKEN}`, ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}
const rows = () => fake.tables.TeamLinks.rows;
const isInsert = (c) => c.method === 'POST' && c.url.endsWith('/row');

// Sends the body in chunks and without Content-Length, as AppSail does.
const chunked = (parts) => new Promise((resolve, reject) => {
  const headers = { ...catalystHeaders, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const req = http.request(`${base}/api/links`, { method: 'POST', headers }, (res) => { res.resume(); resolve(res.statusCode); });
  req.on('error', reject);
  assert.equal(req.getHeader('content-length'), undefined);
  for (const part of parts) req.write(part);
  req.end();
});

test('adds, lists and deletes a link', async () => {
  const added = await call('POST', '/api/links', { url: 'https://example.com/Wiki', title: ' Team wiki ' });
  assert.equal(added.status, 201);
  assert.deepEqual(Object.keys(added.body.link).sort(), ['createdMs', 'id', 'title', 'url']);
  assert.equal(added.body.link.title, 'Team wiki');
  const listed = await call('GET', '/api/links', undefined, { authorization: '' });
  assert.deepEqual(listed.body, { links: [added.body.link], nextPage: null });
  assert.equal((await call('DELETE', `/api/links/${added.body.link.id}`)).status, 204);
  assert.equal((await call('DELETE', `/api/links/${added.body.link.id}`)).status, 404);
  assert.equal(rows().length, 0);
});

test('reads a chunked body without Content-Length, and still limits its size', async () => {
  assert.equal(await chunked(['{"url":"https://example.com/a",', '"title":"A"}']), 201);
  assert.equal(await chunked(['{"title":"', 'x'.repeat(6000), 'x'.repeat(6000), '"}']), 413);
  assert.equal(rows().length, 1);
});

test('pages through all links without a gap or a repeat', async () => {
  for (let i = 0; i < 120; i++) rows().push({ ROWID: String(i), link_url: `https://example.com/${i}`, link_title: String(i), created_ms: i, write_token: 'secret' });
  const seen = [];
  for (let page = 1; page; ) {
    const { body } = await call('GET', `/api/links?page=${page}`);
    seen.push(...body.links.map((l) => Number(l.id)));
    page = body.nextPage;
  }
  assert.deepEqual(seen, Array.from({ length: 120 }, (_, i) => 119 - i));
  for (const page of ['0', '-1', 'x', '1001', '1;DROP', '']) assert.equal((await call('GET', `/api/links?page=${page}`)).status, 400, page);
  assert.equal((await call('GET', '/api/links?page=1&page=2')).status, 400);
});

test('writes need the token, reads do not', async () => {
  const link = { url: 'https://example.com', title: 'x' };
  for (const authorization of ['', 'Bearer wrong', `Bearer ${TOKEN}x`, TOKEN, `Basic ${TOKEN}`]) {
    const res = await call('POST', '/api/links', link, { authorization });
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('www-authenticate'), 'Bearer');
    assert.equal((await call('DELETE', '/api/links/1', undefined, { authorization })).status, 401);
  }
  assert.equal(fake.calls.length, 0);
});

test('without a usable token the app runs, but nobody can write', async () => {
  for (const env of [{}, { API_TOKEN: 'replace-me' }]) {
    const s = await listen(env);
    const at = `http://127.0.0.1:${s.address().port}`;
    const authorization = `Bearer ${env.API_TOKEN ?? ''}`;
    assert.equal((await call('POST', '/api/links', { url: 'https://example.com', title: 'x' }, { authorization }, at)).status, 503);
    assert.equal((await call('GET', '/api/links', undefined, {}, at)).status, 200);
    assert.deepEqual((await call('GET', '/health', undefined, {}, at)).body, { ok: true, configured: false });
    await stop(s);
  }
});

test('refuses bad links', async () => {
  const good = { url: 'https://example.com', title: 'x' };
  const bad = [
    { ...good, url: 'javascript:alert(1)' }, { ...good, url: 'data:text/html,x' }, { ...good, url: 'example.com' },
    { ...good, url: 'https://user:pass@example.com' }, { ...good, url: `https://example.com/${'x'.repeat(2000)}` },
    { ...good, url: 5 }, { ...good, title: '' }, { ...good, title: ' \n ' }, { ...good, title: 'x'.repeat(121) }, { url: good.url }, [],
    '{', 'null',
  ];
  for (const body of bad) assert.equal((await call('POST', '/api/links', body)).status, 400, JSON.stringify(body));
  assert.equal((await call('POST', '/api/links', 'x', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await call('DELETE', '/api/links/abc')).status, 404);
  assert.equal((await call('DELETE', '/api/links/%E0%A4%A')).status, 400);
  assert.equal((await call('POST', '/api/links', '{}', { 'content-type': 'application/json; charset=nope' })).status, 415);
  assert.ok(!lines.some((line) => JSON.parse(line).level === 'error'));
  assert.equal(rows().length, 0);
});

test('titles and addresses never go into a query', async () => {
  const link = { url: "https://example.com/?q='%20OR%201=1", title: "it's '; DELETE FROM TeamLinks" };
  assert.equal((await call('POST', '/api/links', link)).body.link.title, link.title);
  await call('POST', '/api/links', link);
  await call('GET', '/api/links');
  assert.ok(fake.queries.length >= 2);
  assert.ok(fake.queries.every((q) => !/OR|DELETE|example/.test(q.replace('ORDER', ''))), fake.queries.join('\n'));
});

test('20 people add the same address at once: one link, one 201', async () => {
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => call('POST', '/api/links', { url: 'https://EXAMPLE.com', title: `by ${i}` })));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 19);
  assert.equal(new Set(results.map((r) => r.body.link.id)).size, 1);
  assert.equal(rows().length, 1);
});

test('an insert whose answer got lost is reported as added, not as a duplicate', async () => {
  let dropped = 0;
  fake.intercept = (c) => (isInsert(c) && dropped++ === 0 ? 'drop' : null);
  assert.equal((await call('POST', '/api/links', { url: 'https://example.com', title: 'x' })).status, 201);
  assert.ok(fake.calls.filter(isInsert).length >= 2, 'the SDK sent the insert again');
  assert.equal(rows().length, 1);
});

test('uses the credentials of each request, not of an earlier one', async () => {
  await call('GET', '/api/links', undefined, { 'x-zc-admin-cred-token': 'first' });
  await call('GET', '/api/links', undefined, { 'x-zc-admin-cred-token': 'second' });
  assert.deepEqual(fake.calls.map((c) => /first|second/.exec(c.headers.authorization)?.[0]), ['first', 'second']);
});

test('answers 503 when Data Store is busy and hides other errors', async () => {
  fake.intercept = () => ({ status: 429, data: { error_code: 'TOO_MANY_REQUESTS', message: 'busy' } });
  const busy = await call('GET', '/api/links');
  assert.equal(busy.status, 503);
  assert.equal(busy.headers.get('retry-after'), '1');
  fake.intercept = () => ({ status: 500, data: { error_code: 'INTERNAL', message: 'inner detail' } });
  const broken = await call('GET', '/api/links');
  assert.equal(broken.status, 500);
  assert.ok(!JSON.stringify(broken.body).includes('inner detail'));
});

test('gives up on a call that never answers', async () => {
  await assert.rejects(inTime(new Promise(() => {}), 20), { status: 504 });
});

test('logs one JSON line per request, without tokens, headers or query strings', async () => {
  await call('POST', '/api/links?private=abc', { url: 'https://example.com', title: 'x' });
  fake.intercept = () => ({ status: 500, data: { error_code: 'INTERNAL', message: 'x' } });
  await call('GET', '/api/links');
  // A request that didn't come through Catalyst makes zcAuth.init fail.
  assert.equal((await fetch(`${base}/api/links`, { headers: { 'x-private': 'abc' } })).status, 500);
  await call('GET', '/health');
  await new Promise(setImmediate);
  const parsed = lines.map((line) => JSON.parse(line));
  assert.deepEqual(parsed.filter((l) => l.message === 'request').map((l) => [l.method, l.path, l.status]),
    [['POST', '/api/links', 201], ['GET', '/api/links', 500], ['GET', '/api/links', 500]]);
  assert.equal(parsed.filter((l) => l.level === 'error').length, 2);
  assert.ok(!/abc|test-token|fake-admin-token/.test(lines.join('\n')), lines.join('\n'));
});

test('health does not touch Data Store', async () => {
  fake.intercept = () => ({ status: 500, data: {} });
  assert.deepEqual((await call('GET', '/health')).body, { ok: true, configured: true });
  assert.equal(fake.calls.length, 0);
});

test('serves the page, the title and a JSON 404', async () => {
  assert.match((await call('GET', '/')).body, /<h1 id="title">/);
  assert.equal((await call('GET', '/api/site')).body.title, 'Our links');
  assert.equal((await call('GET', '/api/nope')).status, 404);
  for (const file of ['/app-config.json', '/index.js', '/../app-config.json']) assert.equal((await call('GET', file)).status, 404);
});
