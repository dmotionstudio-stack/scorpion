import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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
