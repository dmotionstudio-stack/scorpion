import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

// scorpion-os-base: Windows programs (Wine) as a package in the update repository, so an install from an older image gets them
// through Software Updater. The package is built in the cloud (needs dpkg-deb); what can be checked here is checked here.
const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

test('the package depends on Wine and packages the files that are also in the image, from one copy', () => {
  const build = read('os/base/build-base-deb.sh');
  assert.match(build, /Package: scorpion-os-base/);
  const depends = /^Depends: (.*)$/m.exec(build)[1].split(',').map((s) => s.trim());
  for (const p of ['wine', 'wine64', 'libwine', 'winetricks', 'cabextract']) assert.ok(depends.includes(p), p);
  assert.ok(!depends.some((p) => p.includes(':i386')), 'the 32-bit half is added after the install, not as a dependency');
  for (const f of ['usr/bin/scorpion-windows', 'usr/share/applications/scorpion-windows.desktop', 'etc/xdg/mimeapps.list']) {
    assert.ok(build.includes(`rootfs/${f}`), f);
    assert.ok(fs.existsSync(path.join(root, 'os/rootfs', f)), f);
  }
  assert.match(build, /1\.0\.\$\(date -u \+%Y%m%d%H%M%S\)/); // newest build always wins
});

test('32-bit Wine is added by a one-time service after dpkg is done, and never blocks or fails the update', () => {
  assert.match(read('os/base/postinst'), /systemctl start --no-block scorpion-wine32\.service/);
  assert.match(read('os/base/postinst'), /\/run\/systemd\/system/); // not in a chroot (the image build)
  assert.match(read('os/base/scorpion-wine32.service'), /ExecStart=\/usr\/lib\/scorpion-os\/enable-wine32/);
  const s = read('os/base/enable-wine32');
  assert.match(s, /dpkg --add-architecture i386/);
  assert.match(s, /wine32:i386/);
  assert.match(s, /DPkg::Lock::Timeout/); // waits for the update that started it
  assert.match(s, /wine32-done/); // runs once
  for (const f of ['postinst', 'enable-wine32', 'build-base-deb.sh']) assert.ok(!fs.readFileSync(path.join(root, 'os/base', f), 'utf8').includes('\r'), f);
});

test('both workflows make the scorpion package depend on it and build it next to it; the image installs both', () => {
  for (const n of ['linux-update.yml', 'scorpion-os.yml']) {
    const w = yaml.load(read(`.github/workflows/${n}`));
    const stamp = w.jobs['linux-app'].steps.find((s) => /Stamp/.test(s.name || ''));
    assert.match(stamp.run, /Depends: scorpion-os-base/, n);
    assert.match(stamp.run, /build-base-deb\.sh release/, n);
  }
  const build = read('os/build-iso.sh');
  assert.match(build, /scorpion-os-base_\*_amd64\.deb/);
  assert.match(build, /\/tmp\/scorpion\.deb "\$\{BASE_DEBS\[@\]\}"/);
  assert.ok(yaml.load(read('.github/workflows/linux-update.yml')).on.push.paths.includes('os/base/**'));
});
