import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import yaml from 'js-yaml';

// Scorpion OS gets new versions of Scorpion from its apt repository on GitHub Pages. Every release has to reach it, and each package has to be
// newer than the one before, whichever workflow built it.
const root = path.resolve(import.meta.dirname, '..');
const load = (n) => yaml.load(fs.readFileSync(path.join(root, '.github/workflows', n), 'utf8'));

test('a release publishes the update repository by itself, from main (which the github-pages environment allows), without building the ISO', () => {
  const w = load('linux-update.yml');
  assert.deepEqual(w.on.push.branches, ['main']);
  assert.ok(w.on.push.paths.includes('package.json')); // every release bumps the version there
  assert.ok(!w.on.push.tags, 'a tag is refused unless the environment has a tag rule');
  assert.deepEqual(Object.keys(w.jobs), ['linux-app', 'linux-r2', 'apt-repo']);
  const repo = w.jobs['apt-repo'];
  assert.equal(repo.needs, 'linux-app');
  assert.equal(repo.environment.name, 'github-pages');
  assert.equal(repo.permissions.pages, 'write');
  assert.ok(repo.steps.some((s) => String(s.uses).startsWith('actions/deploy-pages')));
  assert.ok(repo.steps.some((s) => /make-repo\.sh/.test(s.run || '')));
  assert.ok(repo.steps.some((s) => s.env?.APT_SIGNING_KEY));
});

test('the OS workflow publishes the repository only when run by hand from main (a tag is refused by the environment)', () => {
  const w = load('scorpion-os.yml');
  assert.match(w.jobs['apt-repo'].if, /workflow_dispatch/);
  assert.ok(!/event_name == 'push'/.test(w.jobs['apt-repo'].if));
});

test('the image build keeps downloaded packages between builds, outside the image', () => {
  const w = load('scorpion-os.yml');
  const iso = w.jobs.iso.steps;
  const cache = iso.find((s) => String(s.uses).startsWith('actions/cache') && s.with.path === '/mnt/apt-cache');
  assert.match(cache.with.key, /hashFiles/);
  assert.ok(iso.find((s) => /Build the ISO/.test(s.name)).run.includes('APT_CACHE=/mnt/apt-cache'));
  const build = fs.readFileSync(path.join(root, 'os/build-iso.sh'), 'utf8');
  assert.match(build, /--cache-dir=/);
  assert.ok(build.includes('mount_in --bind "$APT_CACHE/archives" "$CHROOT/var/cache/apt/archives"'));
  assert.ok(build.includes('[ -n "${APT_CACHE:-}" ] || in_chroot apt-get clean')); // not emptied while it is the cache
});

test('the boot test checks the system itself: Wine runs a program, the base package, the apps, and the update repository', () => {
  const steps = fs.readFileSync(path.join(root, 'os/rootfs/usr/lib/scorpion-os/boot-test-steps'), 'utf8');
  for (const s of ['WINE-OK', 'BASE-OK', 'APPS-OK', 'UPDATES-OK', 'UPDATES-NONET', 'EXTRAS-DONE']) assert.ok(steps.includes(s), s);
  assert.ok(steps.indexOf('EXTRAS-DONE') < steps.indexOf('say STEPS-DONE'));
  const test = fs.readFileSync(path.join(root, 'os/test/boot-test.mjs'), 'utf8');
  for (const s of ['SCORPION-WINE-', 'SCORPION-BASE-', 'SCORPION-APPS-', 'SCORPION-UPDATES-', 'SCORPION-EXTRAS-DONE']) assert.ok(test.includes(s), s);
});

test('every package is stamped with its build time, so the newest always wins (two workflows build them)', () => {
  for (const n of ['linux-update.yml', 'scorpion-os.yml']) {
    const stamp = load(n).jobs['linux-app'].steps.find((s) => /Stamp/.test(s.name || ''));
    assert.match(stamp.run, /date -u \+%Y%m%d%H%M%S/, n);
    assert.ok(!/run_number/.test(stamp.run), `${n}: a run number would restart at 1 in each workflow`);
  }
  // Debian compares the numbers in a version: a later time is always the larger number.
  const v = (t) => Number(t);
  assert.ok(v('20261128120000') > v('20261127101500'));
  assert.ok(v('20261128120000') > 3); // and any old run-number version
});

test('a fresh OS image is built by itself every week, but only when worth it, and copied to R2 once it has booted', () => {
  const w = load('scorpion-os.yml');
  assert.ok(w.on.schedule[0].cron.split(' ')[4] === '0'); // Sundays
  assert.equal(w.jobs['linux-app'].needs, 'gate');
  assert.match(w.jobs['linux-app'].if, /needs\.gate\.outputs\.build == 'true'/);
  const decide = w.jobs.gate.steps.find((s) => s.id === 'decide').run;
  assert.match(decide, /!= schedule/); // a tag or a manual run always builds
  assert.match(decide, /-- os package\.json src/); // changes since the last good build
  assert.match(decide, /-ge 28/); // or Ubuntu's updates have waited four weeks
  assert.match(w.jobs['publish-r2'].if, /github\.event_name == 'schedule'/);
  // A test build (publish turned off) must not replace the image buyers download, or change the website.
  assert.match(w.jobs['publish-r2'].if, /\(github\.event_name == 'workflow_dispatch' && inputs\.publish\)/);
  assert.deepEqual(w.jobs['publish-r2'].needs, ['iso', 'boot-test']);
  assert.equal(w.jobs['apt-repo'].if.includes('schedule'), false); // only by hand
});

test('the Linux packages go to R2 under the names the store sells, with every release', () => {
  const w = load('linux-update.yml');
  const upload = w.jobs['linux-r2'].steps.find((s) => s.name === 'Upload').run;
  assert.equal(w.jobs['linux-r2'].needs, 'linux-app');
  assert.match(upload, /scorpion_\$\{v\}_amd64\.deb/);
  assert.match(upload, /Scorpion-\$v\.AppImage/);
  assert.ok(w.jobs['linux-r2'].steps.every((s) => !s.run || /R2|aws|echo/.test(s.run)));
});

test('a tag os-lite-v… builds the Lite image (no models) and copies it to R2, like the run-by-hand option', () => {
  const w = load('scorpion-os.yml');
  assert.ok(w.on.push.tags.includes('os-lite-v*'));
  assert.ok(!'os-lite-v0.1.1'.startsWith('os-v')); // the full image's tag pattern does not catch it
  assert.match(w.env.SCORPION_OS_VARIANT, /startsWith\(github\.ref_name, 'os-lite-v'\) && 'lite'/);
  assert.match(w.env.SCORPION_MODEL, /startsWith\(github\.ref_name, 'os-lite-v'\) && 'none'/);
  assert.match(w.jobs['publish-r2'].if, /refs\/tags\/os-lite-v/);
});

test('the image build is given the scorpion package itself, not the first .deb in the folder (scorpion-os-base sorts before it)', () => {
  const run = load('scorpion-os.yml').jobs.iso.steps.find((s) => /Build the ISO/.test(s.name)).run;
  assert.match(run, /build-iso\.sh app\/scorpion_\*\.deb/);
  assert.ok(!/build-iso\.sh app\/\*\.deb/.test(run));
});

test('in the R2 job the checkout comes before the image is downloaded (a checkout cleans the folder, and deleted the image)', () => {
  const steps = load('scorpion-os.yml').jobs['publish-r2'].steps;
  const at = (re) => steps.findIndex((s) => re.test(String(s.uses || s.name)));
  assert.ok(at(/actions\/checkout/) < at(/download-artifact/));
  assert.ok(at(/download-artifact/) < at(/Sign the checksum/));
  assert.ok(at(/Sign the checksum/) < at(/^Upload$/));
});

test('the image name line of the build works under set -e for the full image and the Lite one (it ended the script for the full image)', () => {
  const bash = (process.env.PATH || '').split(path.delimiter).flatMap((d) => ['bash.exe', 'bash'].map((n) => path.join(d, n))).find((p) => fs.existsSync(p));
  if (!bash) return;
  const line = fs.readFileSync(path.join(root, 'os/build-iso.sh'), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10)).split(String.fromCharCode(10)).find((l) => l.startsWith('ISO="'));
  for (const [variant, name] of [['full', 'scorpion-os-0.1-amd64.iso'], ['lite', 'scorpion-os-0.1-lite-amd64.iso']]) {
    const r = spawnSync(bash, ['-c', `set -e; OUT=out; VERSION=0.1; VARIANT=${variant}; ${line}; echo "reached $ISO"`], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${variant}: ${r.stderr}`);
    assert.equal(r.stdout.trim(), `reached out/${name}`);
  }
});
