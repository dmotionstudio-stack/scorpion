import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const cal = 'os/rootfs/etc/calamares';

test('no telemetry package is in the image, and any that sneaks in is purged', () => {
  const pkgs = read('os/config/packages.list');
  // These Ubuntu phone-home packages must never be requested.
  for (const p of ['ubuntu-report', 'popularity-contest', 'whoopsie', 'apport']) {
    assert.doesNotMatch(pkgs, new RegExp(`^${p}$`, 'm'), `${p} must not be installed`);
  }
  const sh = read('os/build-iso.sh');
  // Belt-and-suspenders: purge them in the chroot even if a dependency pulls one.
  assert.match(sh, /apt-get purge -y ubuntu-report popularity-contest apport whoopsie/, 'telemetry packages should be purged');
  assert.match(sh, /motd-news\.timer/, 'the motd news fetch should be disabled');
});

test('the installer never reaches the network', () => {
  const welcome = read(`${cal}/modules/welcome.conf`);
  assert.match(welcome, /geoip:\s*\n\s*style:\s*none/, 'no geoip lookup');
  assert.doesNotMatch(welcome, /ubuntu\.com/, 'no phone-home URL');
  assert.doesNotMatch(welcome, /check:\s*\[[^\]]*internet/, 'no internet check');
  const locale = read(`${cal}/modules/locale.conf`);
  assert.match(locale, /geoip:\s*\n\s*style:\s*none/, 'locale must not geolocate either');
});

test('the privacy promise is stated where the user acknowledges it', () => {
  const html = read(`${cal}/branding/scorpion/disclaimer.html`);
  assert.match(html, /No account/i);
  assert.match(html, /advertising ID/i);
  assert.match(html, /tracking/i);
  assert.match(html, /sends no usage data/i);
  assert.match(html, /updates and drivers/i, 'it must say what does go online');
  assert.doesNotMatch(html, /only security updates/i);
});
