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
  assert.deepEqual([...job.strategy.matrix.os].sort(), ['macos-15-intel', 'ubuntu-latest', 'windows-latest'], 'not macos-latest: those machines are often all taken');
  assert.equal(job.strategy['fail-fast'], false, 'one system failing does not hide the others');
  const runs = job.steps.map((s) => s.run).filter(Boolean);
  assert.deepEqual(runs, ['npm ci', 'npm test']);
  assert.equal(w.permissions.contents, 'read', 'it only reads the code');
  assert.ok(job['timeout-minutes'] >= 45, "room for GitHub's slow Mac machines (a 20-minute limit cancelled a run)");
});

test('the same Node version as the release build', () => {
  const release = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8'));
  const nodeOf = (steps) => steps.find((s) => String(s.uses).startsWith('actions/setup-node'))?.with?.['node-version'];
  assert.equal(nodeOf(w.jobs.test.steps), nodeOf(release.jobs.build.steps));
});

test("every workflow uses GitHub's own actions at versions that run on Node 24 (the Node 20 ones are being retired)", () => {
  const MIN = { checkout: 5, 'setup-node': 5, 'upload-artifact': 6, 'download-artifact': 7, cache: 5, 'upload-pages-artifact': 4, 'deploy-pages': 4 };
  const dir = path.join(root, '.github/workflows');
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.yml'))) {
    for (const [, name, v] of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/uses:\s*actions\/([\w-]+)@v(\d+)/g)) {
      if (MIN[name]) assert.ok(Number(v) >= MIN[name], `${f}: actions/${name}@v${v} is older than v${MIN[name]}`);
    }
  }
});

test('on Linux the CUDA add-on of onnxruntime-node is skipped, as in the Linux builds (its download is gone)', () => {
  assert.equal(w.jobs.test.env.ONNXRUNTIME_NODE_INSTALL_CUDA, 'skip');
  const linux = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/linux-update.yml'), 'utf8'));
  const ci = linux.jobs['linux-app'].steps.find((s) => s.run === 'npm ci');
  assert.equal(ci.env.ONNXRUNTIME_NODE_INSTALL_CUDA, 'skip');
});

test("the website's deploy tries 3 times, as Cloudflare's API sometimes answers 504 for a moment (0.1.92)", () => {
  const site = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/website.yml'), 'utf8'));
  const deploy = site.jobs.deploy.steps.find((s) => s.name === 'Deploy');
  assert.match(deploy.run, /for try in 1 2 3; do/);
  assert.match(deploy.run, /npx --yes wrangler@4 deploy 2>&1 \| tee deploy\.log; then exit 0; fi/);
  assert.match(deploy.run, /echo "::error title=Deploy failed::\$\{msg\}"\n\s*exit 1/);
});
