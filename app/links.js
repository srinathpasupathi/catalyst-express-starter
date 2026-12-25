'use strict';

// The rules for links. No Express and no Catalyst in here.
const crypto = require('node:crypto');
const { ApiError } = require('./errors');

const LIMITS = { url: 2000, title: 120, page: 50, lastPage: 1000 };
const bad = (message) => new ApiError(400, 'bad_request', message);

function parseLink(input) {
  if (input === null || typeof input !== 'object') throw bad('Send a JSON object with url and title');
  if (typeof input.url !== 'string' || typeof input.title !== 'string') throw bad('url and title must be text');
  const url = URL.parse(input.url.trim());
  // Only web links. A javascript: link would run in the visitor's browser.
  if (!url || !['http:', 'https:'].includes(url.protocol)) throw bad('url must start with http:// or https://');
  if (url.username || url.password) throw bad('url must not hold a user name or password');
  if (url.href.length > LIMITS.url) throw bad(`url is longer than ${LIMITS.url} characters`);
  const title = input.title.toWellFormed().replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (!title) throw bad('title is empty');
  if (title.length > LIMITS.title) throw bad(`title is longer than ${LIMITS.title} characters`);
  return { url: url.href, title };
}

function parsePage(value) {
  if (value === undefined) return 1;
  if (typeof value !== 'string' || !/^[1-9]\d{0,3}$/.test(value) || Number(value) > LIMITS.lastPage) {
    throw bad(`page must be a number from 1 to ${LIMITS.lastPage}`);
  }
  return Number(value);
}

const publicLink = ({ writeToken, ...link }) => link;

async function listLinks(store, page) {
  // One more than a page, to know if there is a next one.
  const rows = await store.newest({ start: (page - 1) * LIMITS.page + 1, count: LIMITS.page + 1 });
  return { links: rows.slice(0, LIMITS.page).map(publicLink), nextPage: rows.length > LIMITS.page ? page + 1 : null };
}

// Two people can add the same address at the same moment. The unique column lets one insert
// through and refuses the other.
async function addLink(store, input) {
  const { url, title } = parseLink(input);
  const key = crypto.createHash('sha256').update(url).digest('hex');
  const writeToken = crypto.randomBytes(16).toString('hex');
  try {
    return { created: true, link: publicLink(await store.insert({ key, writeToken, url, title, createdMs: Date.now() })) };
  } catch (err) {
    if (err?.code !== 'DUPLICATE_VALUE') throw err;
  }
  // The SDK sends a write again when the connection breaks, so the duplicate can be our own
  // row. The random token in the row tells the two cases apart.
  const existing = await store.findByKey(key);
  if (!existing) throw new ApiError(409, 'conflict', 'This link was just changed. Try again.');
  return { created: existing.writeToken === writeToken, link: publicLink(existing) };
}

async function deleteLink(store, id) {
  if (!/^\d{1,19}$/.test(id)) throw new ApiError(404, 'not_found', 'No such link');
  try {
    await store.remove(id);
  } catch (err) {
    if (err?.code === 'INVALID_ID' || err?.statusCode === 404) throw new ApiError(404, 'not_found', 'No such link');
    throw err;
  }
}

module.exports = { LIMITS, addLink, deleteLink, listLinks, parseLink, parsePage };
