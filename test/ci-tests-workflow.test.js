import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

// The tests run on every push to main and every pull request, on all three systems, so a failure shows before a version is tagged.
const root = path.resolve(import.meta.dirname, '..');
const w = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8'));

test('the tests run on every push to main and on pull requests, on Windows, macOS and Linux', () => {
  assert.deepEqual(w.on.push.branches, ['main']);
  assert.ok('pull_request' in w.on);
  const job = w.jobs.test;
  assert.deepEqual([...job.strategy.matrix.os].sort(), ['macos-latest', 'ubuntu-latest', 'windows-latest']);
  assert.equal(job.strategy['fail-fast'], false, 'one system failing does not hide the others');
  const runs = job.steps.map((s) => s.run).filter(Boolean);
  assert.deepEqual(runs, ['npm ci', 'npm test']);
  assert.equal(w.permissions.contents, 'read', 'it only reads the code');
});

test('the same Node version as the release build', () => {
  const release = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8'));
  const nodeOf = (steps) => steps.find((s) => String(s.uses).startsWith('actions/setup-node'))?.with?.['node-version'];
  assert.equal(nodeOf(w.jobs.test.steps), nodeOf(release.jobs.build.steps));
});
