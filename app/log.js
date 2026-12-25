'use strict';

// One JSON object per line on stdout or stderr. AppSail collects both.
function log(level, message, fields = {}) {
  const line = JSON.stringify({ level, message, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}

// Only these fields. An SDK error is a plain object, not an Error, and can hold request headers.
const describeError = (err) => ({
  code: err?.code,
  statusCode: err?.statusCode,
  detail: String(err?.message ?? 'unknown').slice(0, 300),
});

module.exports = { log, describeError };
