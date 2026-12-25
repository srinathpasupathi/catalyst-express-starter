'use strict';

// The only file that talks to Catalyst.
const { zcAuth } = require('@zcatalyst/auth');
const { Datastore } = require('@zcatalyst/datastore');
const { ApiError } = require('./errors');

const TABLE = 'TeamLinks';
const COLUMNS = 'ROWID, link_url, link_title, created_ms, write_token';
// SDK calls have no timeout of their own, and AppSail ends a request after 30 seconds.
const TIMEOUT_MS = 10_000;

// Data Store returns numbers as text.
const toLink = (row) => ({
  id: String(row.ROWID),
  url: row.link_url,
  title: row.link_title,
  createdMs: Number(row.created_ms),
  writeToken: row.write_token,
});

function inTime(promise, ms = TIMEOUT_MS) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new ApiError(504, 'timeout', 'Data Store took too long. Try again.')), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// Call this once per request. The SDK reads the headers that Catalyst adds to each request, so
// a client made at startup would have no credentials.
async function createStore(req) {
  // Admin scope, because readers don't sign in and writers use our own token. app.js checks
  // that token before any write.
  const app = await zcAuth.init(req, { scope: 'admin' });
  // Always pass the app to the service class, so calls run with the scope you chose.
  const datastore = new Datastore(app);

  async function select(rest) {
    const rows = await inTime(datastore.executeZCQLQuery(`SELECT ${COLUMNS} FROM ${TABLE} ${rest}`));
    return (rows || []).map((row) => toLink(row[TABLE]));
  }

  return {
    // LIMIT start,count. The first row is number 1.
    newest: ({ start, count }) => select(`ORDER BY created_ms DESC LIMIT ${Number(start)},${Number(count)}`),
    async findByKey(key) {
      // ZCQL has no bound parameters. Addresses and titles never go into a query, and this key
      // may only hold hex digits.
      if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('Refused to put this value in a query');
      return (await select(`WHERE url_key = '${key}' LIMIT 1,1`))[0] || null;
    },
    async insert({ key, writeToken, url, title, createdMs }) {
      return toLink(await inTime(datastore.table(TABLE).insertRow({
        url_key: key,
        write_token: writeToken,
        link_url: url,
        link_title: title,
        created_ms: createdMs,
      })));
    },
    remove: (id) => inTime(datastore.table(TABLE).deleteRow(id)),
  };
}

module.exports = { createStore, inTime };
