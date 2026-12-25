'use strict';

// A small in-memory stand-in for the Catalyst Data Store API. The real SDK talks to it in
// `npm run dev` and in the tests. It knows only the queries this repo uses and answers 400
// to anything else. It isn't an official emulator and proves nothing about the real service.
const http = require('node:http');

function select(sql, tables) {
  const m = /^SELECT ([\w, ]+) FROM (\w+)(?: WHERE (\w+) = '([^']*)')?(?: ORDER BY (\w+) DESC)? LIMIT (\d+),(\d+)$/.exec(sql);
  if (!m || !tables[m[2]]) throw new Error(`Unknown query: ${sql}`);
  const [, columns, table, column, value, order, start, count] = m;
  if (Number(count) > 300) throw new Error('LIMIT is over 300');
  let rows = tables[table].rows;
  // On the live service, = ignores upper and lower case.
  if (column) rows = rows.filter((row) => String(row[column]).toLowerCase() === value.toLowerCase());
  if (order) rows = [...rows].sort((a, b) => Number(b[order]) - Number(a[order]));
  // LIMIT counts from 1, and 0 means the same as 1.
  const from = Math.max(Number(start), 1) - 1;
  return rows.slice(from, from + Number(count))
    .map((row) => ({ [table]: Object.fromEntries(columns.split(', ').map((c) => [c, String(row[c])])) }));
}

async function startFakeCatalyst(schema) {
  const tables = Object.fromEntries(Object.keys(schema).map((name) => [name, { columns: schema[name], rows: [] }]));
  // intercept(call): return { status, data } to answer something else, 'drop' to do the
  // work and then cut the connection, or 'hang' to never answer.
  const fake = { tables, queries: [], calls: [], intercept: null };
  let nextId = 1000;

  function handle(call) {
    if (call.url.endsWith('/query')) {
      fake.queries.push(call.body.query);
      return { status: 200, data: select(call.body.query, tables) };
    }
    const [, name, id] = /\/table\/(\w+)\/row(?:\/(\d+))?$/.exec(call.url) || [];
    const table = tables[name];
    if (table && call.method === 'DELETE' && id) {
      const index = table.rows.findIndex((r) => r.ROWID === id);
      if (index < 0) return { status: 404, data: { error_code: 'INVALID_ID', message: 'No such row' } };
      return { status: 200, data: table.rows.splice(index, 1)[0] };
    }
    if (!table || call.method !== 'POST' || id) return { status: 404, data: { error_code: 'INVALID_ID', message: 'No such table' } };
    const row = call.body[0];
    for (const column of Object.keys(row)) if (!table.columns[column]) return { status: 400, data: { error_code: 'INVALID_INPUT', message: `No column ${column}` } };
    for (const [column, { mandatory, unique }] of Object.entries(table.columns)) {
      if (mandatory && (row[column] ?? '') === '') return { status: 400, data: { error_code: 'MANDATORY_MISSING', message: `${column} is empty` } };
      if (unique && table.rows.some((r) => r[column] === row[column])) return { status: 409, data: { error_code: 'DUPLICATE_VALUE', message: 'Duplicate value' } };
    }
    const saved = { ...row, ROWID: String(nextId++) };
    table.rows.push(saved);
    return { status: 200, data: [Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, String(v)]))] };
  }

  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const call = { method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : undefined };
    fake.calls.push(call);
    const other = fake.intercept?.(call);
    let answer = other;
    if (!other || other === 'drop') {
      try {
        answer = handle(call);
      } catch (err) {
        answer = { status: 400, data: { error_code: 'INVALID_QUERY', message: err.message } };
      }
    }
    if (other === 'hang') return;
    if (other === 'drop') return req.socket.resetAndDestroy();
    res.writeHead(answer.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: answer.status < 300 ? 'success' : 'failure', data: answer.data }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  // The SDK reads its API address from this variable.
  process.env.X_ZOHO_CATALYST_CONSOLE_URL = `http://127.0.0.1:${server.address().port}`;
  fake.stop = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  return fake;
}

// Headers that Catalyst adds to a request before it reaches the app. Values are made up.
const catalystHeaders = {
  'x-zc-projectid': '1',
  'x-zc-project-key': 'local',
  'x-zc-environment': 'Development',
  'x-zc-admin-cred-type': 'token',
  'x-zc-admin-cred-token': 'fake-admin-token',
  'x-zc-user-type': 'admin',
};

module.exports = { startFakeCatalyst, catalystHeaders };
