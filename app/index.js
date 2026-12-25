'use strict';

const { createApp } = require('./app');
const { readConfig } = require('./config');
const { createStore } = require('./store');
const { log } = require('./log');

// AppSail tells the app which port to use. PORT and 9000 are for other places.
const port = Number(process.env.X_ZOHO_CATALYST_LISTEN_PORT || process.env.PORT || 9000);
const STOP_AFTER_MS = 8_000;

const config = readConfig(process.env);
for (const problem of config.problems) log('warn', problem);

// No host here, so the app listens on all interfaces. Listen first and load slow things later:
// AppSail gives an app 10 seconds to open its port.
const server = createApp({ config, createStore }).listen(port, (err) => {
  if (err) {
    log('error', 'could not listen', { port, code: err.code });
    process.exit(1);
  }
  log('info', 'listening', { port: server.address().port });
});

// Stop taking new requests, let the running ones finish, then exit. Treat this as a courtesy:
// an instance can also disappear without a signal, so never keep unsaved data in memory.
let stopping = false;
function stop(signal) {
  if (stopping) return;
  stopping = true;
  log('info', 'stopping', { signal });
  server.close(() => {
    log('info', 'stopped');
    process.exit(0);
  });
  // A browser keeps its connection open after the answer. Close those too, or we wait for them.
  setInterval(() => server.closeIdleConnections(), 100).unref();
  setTimeout(() => {
    log('warn', 'stopped with requests still running');
    process.exit(1);
  }, STOP_AFTER_MS).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
