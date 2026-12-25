'use strict';

// Makes app/app-config.json with a new random token, unless you already have one.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const folder = path.join(__dirname, '../app');
const target = path.join(folder, 'app-config.json');

if (fs.existsSync(target)) {
  console.log('Kept your app/app-config.json.');
} else {
  const config = JSON.parse(fs.readFileSync(path.join(folder, 'app-config.example.json'), 'utf8'));
  config.env_variables.API_TOKEN = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(target, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  console.log('Wrote app/app-config.json with a new API_TOKEN. Git ignores this file.');
}
