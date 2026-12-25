'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const { ApiError } = require('./errors');
const { addLink, deleteLink, listLinks, parsePage } = require('./links');
const { log, describeError } = require('./log');

const digest = (value) => crypto.createHash('sha256').update(value).digest();

// createStore(req) makes the Data Store client for one request. Tests can pass their own.
function createApp({ config, createStore }) {
  const app = express();
  app.disable('x-powered-by');

  // One log line per request. The path only: a query string can hold private values.
  app.use((req, res, next) => {
    const start = Date.now();
    const { path: url } = req; // routers change req.path later
    res.on('finish', () => {
      if (url !== '/health') log('info', 'request', { method: req.method, path: url, status: res.statusCode, ms: Date.now() - start });
    });
    next();
  });

  // Says that the process is up. It doesn't call Data Store, so a slow database can't make a
  // healthy app look dead.
  app.get('/health', (req, res) => res.set('Cache-Control', 'no-store').json({ ok: true, configured: config.problems.length === 0 }));

  app.use(express.static(path.join(__dirname, 'public')));

  function requireToken(req, res, next) {
    if (!config.apiToken) throw new ApiError(503, 'not_configured', 'The server has no usable API_TOKEN');
    const given = /^Bearer +(\S+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    if (!crypto.timingSafeEqual(digest(given), digest(config.apiToken))) {
      res.set('WWW-Authenticate', 'Bearer');
      throw new ApiError(401, 'unauthorized', 'Wrong or missing token');
    }
    next();
  }

  const api = express.Router();
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  api.get('/site', (req, res) => res.json({ title: config.siteTitle }));

  api.get('/links', async (req, res) => {
    const page = parsePage(req.query.page);
    res.json(await listLinks(await createStore(req), page));
  });

  // AppSail sends request bodies in chunks, without a Content-Length header. express.json()
  // reads those too, and counts the bytes while it reads.
  api.post('/links', requireToken, express.json({ limit: '10kb' }), async (req, res) => {
    if (!req.body) throw new ApiError(415, 'unsupported_type', 'Send JSON with Content-Type: application/json');
    const { created, link } = await addLink(await createStore(req), req.body);
    if (!created) return res.status(409).json({ error: 'exists', message: 'This link is already in the list', link });
    res.status(201).json({ link });
  });

  api.delete('/links/:id', requireToken, async (req, res) => {
    await deleteLink(await createStore(req), req.params.id);
    res.status(204).end();
  });

  app.use('/api', api);
  app.use((req, res) => res.status(404).json({ error: 'not_found', message: 'Not found' }));

  // Express 5 also sends rejected promises from the routes above to this handler.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof ApiError) return res.status(err.status).json({ error: err.code, message: err.message });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'too_large', message: 'Request is too large' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_request', message: 'Body is not valid JSON' });
    // Express and its body reader mark other bad requests, for example a broken address, this way.
    if (err instanceof Error && err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'bad_request', message: 'The server could not read this request' });
    log('error', 'request failed', describeError(err));
    if (err?.statusCode === 429) return res.status(503).set('Retry-After', '1').json({ error: 'busy', message: 'Busy, try again in a moment' });
    res.status(500).json({ error: 'internal', message: 'Something went wrong' });
  });

  return app;
}

module.exports = { createApp };
