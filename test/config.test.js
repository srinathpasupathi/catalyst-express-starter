'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// Node 20 can install 0.0.x of these packages without an error.
test('the lockfile has 1.x of every @zcatalyst package', () => {
  const found = Object.entries(JSON.parse(read('app/package-lock.json')).packages)
    .filter(([name]) => name.includes('node_modules/@zcatalyst/'));
  assert.ok(found.length >= 2);
  for (const [name, { version }] of found) assert.match(version, /^1\./, name);
});

test('dependencies are pinned to exact versions', () => {
  for (const version of Object.values(JSON.parse(read('app/package.json')).dependencies)) assert.match(version, /^\d+\.\d+\.\d+$/);
});

test('every SDK call names its scope and gets the app', () => {
  const code = read('app/store.js');
  assert.match(code, /zcAuth\.init\(req, \{ scope: 'admin' \}\)/);
  assert.equal(code.match(/zcAuth\.init\(/g).length, 1);
  assert.deepEqual(code.match(/new Datastore\([^)]*\)/g), ['new Datastore(app)']);
});

test('the README has every column of schema.json', () => {
  const readme = read('README.md');
  for (const [table, columns] of Object.entries(JSON.parse(read('schema.json')))) {
    assert.ok(readme.includes(`\`${table}\``));
    for (const [name, { type, unique }] of Object.entries(columns)) {
      assert.ok(readme.includes(`| \`${name}\` | ${type} | yes | ${unique ? '**yes**' : 'no'} |`), name);
    }
  }
});

test('names and settings match between the config files and the README', () => {
  const [{ name, source }] = JSON.parse(read('catalyst.json')).appsail;
  const example = JSON.parse(read('app/app-config.example.json'));
  const readme = read('README.md');
  assert.equal(source, 'app');
  assert.ok(readme.includes(`catalyst deploy --only appsail:${name}`));
  for (const setting of Object.keys(example.env_variables)) assert.ok(readme.includes(`| \`${setting}\` |`), setting);
});
