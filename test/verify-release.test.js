// The check after every release: the GitHub release, its update files, the checksums on R2 and the website's version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { expectedAssets, assetProblems, ymlVersion, parseSums, sumsProblems, siteVersion, installers, fromR2 } from '../scripts/verify-release.mjs';

const root = path.resolve(import.meta.dirname, '..');
const H = (c) => c.repeat(64);

test('every release must carry the 12 files of 0.1.88: installers, Mac update zips, update files and signed checksums', () => {
  const list = expectedAssets('0.1.88');
  assert.equal(list.length, 12);
  for (const n of ['Scorpion-Setup-0.1.88.exe', 'latest.yml', 'Scorpion-0.1.88-arm64.dmg', 'Scorpion-0.1.88.dmg', 'latest-mac.yml', 'SHA256SUMS', 'SHA256SUMS.asc']) assert.ok(list.includes(n), n);
  const all = list.map((name) => ({ name, size: 10 }));
  assert.deepEqual(assetProblems(all, '0.1.88'), []);
  assert.deepEqual(assetProblems(all.filter((a) => a.name !== 'latest.yml'), '0.1.88'), ['missing from the GitHub release: latest.yml']);
  assert.deepEqual(assetProblems(all.map((a) => (a.name === 'SHA256SUMS' ? { ...a, size: 0 } : a)), '0.1.88'), ['empty on the GitHub release: SHA256SUMS']);
  assert.equal(assetProblems([], '0.1.88').length, 12);
});

test('the update files must name this version, or installed copies would not update', () => {
  assert.equal(ymlVersion('version: 0.1.88\nfiles:\n  - url: Scorpion-Setup-0.1.88.exe\n'), '0.1.88');
  assert.equal(ymlVersion("version: '0.1.88'\n"), '0.1.88');
  assert.equal(ymlVersion('files: []'), null);
});

test('the checksums on GitHub and on R2 must list every installer and agree', () => {
  const v = '0.1.88';
  const sums = installers(v).map((f, i) => `${H(String(i))}  ${f}`).join('\n');
  assert.equal(parseSums(sums).size, 5);
  assert.deepEqual(sumsProblems(sums, sums, v), []);
  const changed = sums.replace(H('0'), H('f'));
  assert.deepEqual(sumsProblems(sums, changed, v), [`GitHub and R2 disagree on the checksum of Scorpion-Setup-${v}.exe`]);
  const short = sums.split('\n').slice(1).join('\n');
  assert.deepEqual(sumsProblems(sums, short, v), [`SHA256SUMS on R2 does not list Scorpion-Setup-${v}.exe`]);
});

test("the website's version is read from its catalog", () => {
  assert.equal(siteVersion("export const CURRENT_VERSION = '0.1.88';"), '0.1.88');
  assert.equal(siteVersion('nothing here'), null);
});

test('it runs after every Release run that succeeded, and by hand for any version', () => {
  const w = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/verify-release.yml'), 'utf8'));
  assert.deepEqual(w.on.workflow_run.workflows, ['Release']);
  assert.deepEqual(w.on.workflow_run.types, ['completed']);
  assert.ok(w.on.workflow_dispatch.inputs.version);
  const job = w.jobs.check;
  assert.match(job.if, /workflow_run\.conclusion == 'success'/);
  assert.ok(job.steps.some((s) => /node scripts\/verify-release\.mjs/.test(s.run || '')));
  const release = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8'));
  assert.equal(release.name, 'Release', 'the name the check waits for');
});

test("from GitHub's servers the checksums come straight out of R2, and through the website a 403 is tried again", async () => {
  const dir = fs.mkdtempSync(path.join(import.meta.dirname, '.tmp-r2-'));
  try {
    fs.writeFileSync(path.join(dir, 'SHA256SUMS'), 'the sums');
    const wait = async () => {};
    assert.equal(await fromR2('0.1.90', 'SHA256SUMS', { r2Dir: dir, wait, fetchText: () => { throw new Error('no website'); } }), 'the sums');
    await assert.rejects(fromR2('0.1.90', 'SHA256SUMS.asc', { r2Dir: dir, wait }), /not in the bucket under 0\.1\.90\//);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  let tries = 0;
  const flaky = async (url) => { tries += 1; if (tries < 3) throw new Error(url + ': 403'); return 'ok'; };
  assert.equal(await fromR2('0.1.90', 'SHA256SUMS', { wait: async () => {}, fetchText: flaky }), 'ok');
  assert.equal(tries, 3);
  const w = yaml.load(fs.readFileSync(path.join(root, '.github/workflows/verify-release.yml'), 'utf8'));
  const copy = w.jobs.check.steps.find((st) => st.name === 'Copy the checksums out of R2');
  assert.ok(copy.run.includes('aws s3 cp "s3://$R2_BUCKET/$v/$n"'));
  assert.match(copy.run, /R2_DIR=/);
  assert.equal(copy.env.AWS_ACCESS_KEY_ID, '${{ secrets.R2_ACCESS_KEY_ID }}');
});
