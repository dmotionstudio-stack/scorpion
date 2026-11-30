import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// A release is built from package.json: its version must be the one in the release notes (0.1.80 was tagged with the version still at 0.1.78,
// so the installers were named 0.1.78 and the publish step refused them).
const root = path.resolve(import.meta.dirname, '..');

test('package.json, the lock file and the newest release notes name the same version', () => {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
  const newest = fs.readdirSync(path.join(root, 'docs', 'releases')).filter((f) => /^v\d+\.\d+\.\d+\.md$/.test(f))
    .map((f) => f.slice(1, -3)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
  assert.equal(newest, version, 'the newest release notes are for this version');
});
