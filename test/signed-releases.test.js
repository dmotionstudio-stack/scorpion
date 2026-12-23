import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import yaml from 'js-yaml';

// Signed checksums for every release (installers and the OS image), served publicly with a page that says how to check them, and a Lite
// image (no built-in model) that the Complete and Lifetime editions download too.
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const load = (n) => yaml.load(read(`.github/workflows/${n}`));
const bash = (process.env.PATH || '').split(path.delimiter).flatMap((d) => ['bash.exe', 'bash'].map((n) => path.join(d, n))).find((p) => fs.existsSync(p));

test('the signing script signs each file, and without the key signs nothing and does not fail the release', { skip: !bash }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sign-'));
  const file = path.join(dir, 'SHA256SUMS');
  fs.writeFileSync(file, 'abc  file\n');
  const unix = (p) => p.split(String.fromCharCode(92)).join('/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
  const env = { ...process.env }; delete env.APT_SIGNING_KEY;
  const r = spawnSync(bash, [path.join(root, 'scripts/sign-checksums.sh'), unix(file)], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /not signed|Not signed/i);
  assert.ok(!fs.existsSync(`${file}.asc`));
  assert.equal(spawnSync(bash, ['-n', path.join(root, 'scripts/sign-checksums.sh')]).status, 0);
});

test('a release signs the installers checksums and attaches them (also copied to R2); the OS workflow signs the image checksum', () => {
  const pub = load('release.yml').jobs.publish.steps;
  const step = pub.find((s) => s.name === 'Publish the release');
  assert.ok(step.env.APT_SIGNING_KEY);
  assert.match(step.run, /sha256sum \*\.exe \*\.dmg \*\.zip > SHA256SUMS/);
  assert.match(step.run, /sign-checksums\.sh dist\/SHA256SUMS/);
  assert.match(step.run, /dist\/SHA256SUMS\* --title/); // attached (the .asc only when there is one)
  assert.match(pub.find((s) => /Copy the installers/.test(s.name)).run, /SHA256SUMS\.asc/);
  const r2 = load('scorpion-os.yml').jobs['publish-r2'].steps;
  const sign = r2.find((s) => s.name === 'Sign the checksum');
  assert.ok(sign.env.APT_SIGNING_KEY);
  assert.match(sign.run, /sign-checksums\.sh out\/\*\.sha256/);
  assert.match(r2.find((s) => s.name === 'Upload').run, /out\/\*\.sha256\.asc/);
});

test('the public key on the site is the one in the OS, and the page names its fingerprint', () => {
  assert.equal(read('website/scorpion.asc'), read('os/rootfs/etc/apt/keyrings/scorpion.asc'));
  const page = read('website/verify.html');
  assert.match(page, /B877 3FEF A9EA F3C1 7AD1 70EA 466E E54B 849C DE26/);
  assert.match(page, /gpg --verify/);
  assert.match(page, /Get-FileHash/);
});

test('/checksums serves only checksum files and their signatures, from the bucket', async () => {
  const { GET } = await import('../website/api/checksums.js');
  const store = { 'os/scorpion-os-0.1-amd64.iso.sha256': 'abc  scorpion-os-0.1-amd64.iso\n', '0.1.72/SHA256SUMS': 'def  Scorpion.exe\n', '0.1.72/Scorpion Setup 0.1.72.exe': 'BINARY' };
  const env = { DOWNLOADS: { get: async (k) => (k in store ? { text: async () => store[k] } : null) } };
  const get = (p) => GET(new Request(`https://x.test${p}`), env);
  assert.equal((await get('/checksums/os/scorpion-os-0.1-amd64.iso.sha256')).status, 200);
  assert.match(await (await get('/checksums/0.1.72/SHA256SUMS')).text(), /def/);
  store['0.1.72/SHA256SUMS-linux'] = 'fed  scorpion_0.1.72_amd64.deb\n';
  assert.match(await (await get('/checksums/0.1.72/SHA256SUMS-linux')).text(), /fed/);
  assert.equal((await get('/checksums/0.1.72/SHA256SUMS-other')).status, 404);
  assert.equal((await get('/checksums/0.1.72/Scorpion%20Setup%200.1.72.exe')).status, 404); // never an installer
  assert.equal((await get('/checksums/other/SHA256SUMS')).status, 404);
  assert.equal((await get('/checksums/os/..%2Fsecret.sha256')).status, 404);
  assert.equal((await get('/checksums/0.1.99/SHA256SUMS')).status, 404); // not there
});

test('Lite: a smaller image without the models, in the workflow and the build', () => {
  const w = load('scorpion-os.yml');
  assert.deepEqual(w.on.workflow_dispatch.inputs.variant.options, ['full', 'lite']);
  assert.match(w.env.SCORPION_MODEL, /variant == 'lite' && 'none'/);
  assert.match(w.env.SCORPION_OS_VARIANT, /^\$\{\{ inputs\.variant \|\|.*\|\| 'full' \}\}$/);
  assert.match(read('os/build-iso.sh'), /scorpion-os-\$VERSION\$\(\[ "\$VARIANT" = lite \] && echo -lite( \|\| true)?\)-amd64\.iso/);
});

// The Linux fingerprints, run for real with a folder standing in for the bucket (a pretend aws and gpg first on the PATH).
const hasSha = Boolean(bash) && spawnSync(bash, ['-c', 'command -v sha256sum awk']).status === 0;
test('the Linux packages get a signed list that keeps earlier builds, and a failing bucket never shortens it', { skip: !hasSha }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linux-sums-'));
  const unix = (p) => p.split(String.fromCharCode(92)).join('/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
  const bin = path.join(dir, 'bin');
  const bucket = path.join(dir, 'bucket');
  fs.mkdirSync(bin);
  fs.mkdirSync(path.join(bucket, '1.2.3'), { recursive: true });
  fs.writeFileSync(path.join(bin, 'aws'), `#!/usr/bin/env bash
at() { case "$1" in s3://b/*) echo "$FAKE/\${1#s3://b/}";; *) echo "$1";; esac; }
if [ "$1" = s3 ]; then case "$3" in *"\${FAIL_GET:-none}") exit 1;; esac; cp "$(at "$3")" "$(at "$4")"; exit; fi
[ -z "\${FAIL_LIST:-}" ] || exit 1
p="$6"; [ -e "$FAKE/$p" ] && echo 1 || echo 0
`);
  fs.writeFileSync(path.join(bin, 'gpg'), `#!/usr/bin/env bash
while [ "$#" -gt 0 ]; do [ "$1" = -o ] && { echo signed > "$2"; exit; }; shift; done; cat > /dev/null
`);
  for (const f of ['aws', 'gpg']) fs.chmodSync(path.join(bin, f), 0o755);
  const run = (args, extra = {}) => spawnSync(bash, ['-c', 'PATH="$BIN:$PATH"; bash "$SCRIPT" "$@"', 'x', ...args], {
    encoding: 'utf8', input: '',
    env: { ...process.env, BIN: unix(bin), SCRIPT: unix(path.join(root, 'scripts/linux-checksums.sh')), FAKE: unix(bucket), R2_BUCKET: 'b', R2_ENDPOINT: 'https://x.test', APT_SIGNING_KEY: 'key', RETRY_SECONDS: '0', ...extra },
  });
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  const at = (n) => path.join(bucket, '1.2.3', n);
  const lines = () => fs.readFileSync(at('SHA256SUMS-linux'), 'utf8').trim().split('\n');
  const build = (deb, img) => { fs.writeFileSync(path.join(dir, 'a.deb'), deb); fs.writeFileSync(path.join(dir, 'a.AppImage'), img); return ['1.2.3', unix(path.join(dir, 'a.deb')), unix(path.join(dir, 'a.AppImage'))]; };

  assert.equal(run(['1.2.3'], { APT_SIGNING_KEY: '' }).status, 0);
  assert.equal(run(['1.2.3']).status, 0); // no packages there: nothing to say
  assert.ok(!fs.existsSync(at('SHA256SUMS-linux')));

  let r = run(build('deb one', 'img one'));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lines(), [`${sha('deb one')}  scorpion_1.2.3_amd64.deb`, `${sha('img one')}  Scorpion-1.2.3.AppImage`]);
  assert.ok(fs.existsSync(at('SHA256SUMS-linux.asc')));

  r = run(build('deb two', 'img one')); // built again
  assert.equal(r.status, 0, r.stderr);
  assert.equal(lines().length, 3);
  assert.ok(lines().some((l) => l.startsWith(sha('deb one'))) && lines()[0].startsWith(sha('deb two')));

  const before = lines();
  assert.notEqual(run(build('deb three', 'img three'), { FAIL_LIST: '1' }).status, 0);
  assert.notEqual(run(build('deb three', 'img three'), { FAIL_GET: 'SHA256SUMS-linux' }).status, 0);
  assert.deepEqual(lines(), before, 'the bucket could not be read, so the list was left alone');

  fs.rmSync(at('SHA256SUMS-linux')); // packages from before there were lists
  fs.writeFileSync(at('scorpion_1.2.3_amd64.deb'), 'old deb');
  fs.writeFileSync(at('Scorpion-1.2.3.AppImage'), 'old img');
  r = run(['1.2.3']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lines().map((l) => l.slice(0, 64)), [sha('old deb'), sha('old img')]);
  fs.writeFileSync(at('scorpion_1.2.3_amd64.deb'), 'changed');
  assert.equal(run(['1.2.3']).status, 0);
  assert.ok(lines()[0].startsWith(sha('old deb')), 'a list that exists is never made again from the bucket');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the Linux workflow publishes the fingerprints before the packages, and for the version the website sells', () => {
  const step = load('linux-update.yml').jobs['linux-r2'].steps.find((s) => s.name === 'Upload');
  assert.ok(step.env.APT_SIGNING_KEY);
  assert.ok(step.run.indexOf('linux-checksums.sh "$v" app/scorpion_*.deb') > 0);
  assert.ok(step.run.indexOf('linux-checksums.sh "$v"') < step.run.indexOf('for f in app/scorpion_*.deb'));
  assert.doesNotMatch(step.run, /in app\/\*\.deb/, 'scorpion-os-base is in that folder too');
  assert.match(step.run, /linux-checksums\.sh "\$sold"/);
  assert.match(read('website/data/catalog.js'), /^export const CURRENT_VERSION = '\d+\.\d+\.\d+';/m);
});

test('a Scorpion Voice release signs its list before publishing it, and attaches the signature', () => {
  const step = load('voice-release.yml').jobs.publish.steps.find((s) => s.name === 'Publish the release');
  assert.ok(step.env.APT_SIGNING_KEY);
  const at = (s) => step.run.indexOf(s);
  assert.ok(at('> SHA256SUMS)') < at('sign-checksums.sh dist/SHA256SUMS') && at('sign-checksums.sh') < at('gh release'));
  assert.equal(step.run.match(/dist\/SHA256SUMS\* --/g).length, 2, 'both when made and when replaced');
});

test('older Scorpion Voice lists are signed only when they say what GitHub recorded for every file', async () => {
  const { signAll, unsigned } = await import('../scripts/sign-voice-lists.mjs');
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  const release = (tag, list, extra = []) => ({ tag_name: tag, draft: false, assets: [{ name: 'V.exe', digest: `sha256:${a}` }, { name: 'SHA256SUMS', browser_download_url: list }, ...extra] });
  const releases = [
    release('scorpion-voice-v1.0.1', `${a}  V.exe\n`),
    release('scorpion-voice-v1.0.2', `${b}  V.exe\n`), // another file than the one uploaded
    release('scorpion-voice-v1.0.3', `${a}  V.exe\n${b}  gone.dmg\n`), // a file that is not there
    release('scorpion-voice-v1.0.4', ''),
    release('scorpion-voice-v1.0.5', `${a} *V.exe\n`),
    release('scorpion-voice-v1.0.6', 'x', [{ name: 'SHA256SUMS.asc' }]), // signed already
    { ...release('scorpion-voice-v1.0.7', 'x'), draft: true },
    release('v1.0.1', 'x'), // Scorpion's own
  ];
  assert.equal(unsigned(releases).length, 5);
  const signed = [];
  const failed = await signAll(releases, { read: async (u) => u, sign: (tag) => signed.push(tag), log: () => {} });
  assert.deepEqual(signed, ['scorpion-voice-v1.0.1', 'scorpion-voice-v1.0.5']);
  assert.deepEqual(failed, ['scorpion-voice-v1.0.2', 'scorpion-voice-v1.0.3', 'scorpion-voice-v1.0.4']);
  const w = load('sign-voice-lists.yml');
  assert.deepEqual(w.on.push.branches, ['main']);
  assert.match(w.jobs.sign.if, /refs\/heads\/main/);
});
