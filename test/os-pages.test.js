import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cleanPrefs, DEFAULTS } from '../src/main/os-prefs.js';
import { accountName, dropDefaults, emptyOldBin, exampleOf, KINDS, parseKeyboards, parsePeople, regionsFor, setDefaults, typeOfEnding } from '../src/main/os-pages.js';
import { formValue, PAGES, sizeText, waitText } from '../src/renderer/os-pages.js';
import { SPINE } from '../src/renderer/os-settings-core.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const LIB = 'os/rootfs/usr/lib/scorpion-os';
const PY = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 8))']).status === 0);
// Runs Python with one of Scorpion OS's scripts loaded as `m`.
function py(script, code, env = {}) {
  const file = new URL(`../${LIB}/${script}`, import.meta.url);
  const load = `import sys,importlib.machinery as a,importlib.util as u\nsys.dont_write_bytecode=True\nl=a.SourceFileLoader('m',sys.argv[1])\nm=u.module_from_spec(u.spec_from_loader('m',l))\nl.exec_module(m)\n`;
  const r = spawnSync(PY, ['-c', load + code, process.platform === 'win32' ? file.pathname.slice(1) : file.pathname], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.replace(/\r\n/g, '\n').trim();
}

test('choices about the session: only known ones are kept', () => {
  assert.deepEqual(cleanPrefs(null), DEFAULTS);
  const p = cleanPrefs({ lock: 300, screen: 7, lid: 'explode', powerKey: 'sleep', keyboards: ['us', 'fr(bepo)'], language: 'fr_FR.UTF-8', region: '$(reboot)', repeat: 900, numlock: true, other: 1 });
  assert.deepEqual([p.lock, p.screen, p.lid, p.powerKey, p.keyboards, p.language, p.region, p.repeat, p.numlock, 'other' in p], [300, 900, 'sleep', 'sleep', ['us', 'fr(bepo)'], 'fr_FR.UTF-8', null, null, true, false]);
  assert.deepEqual(cleanPrefs({ keyboards: ['us', 'us'] }).keyboards, []);
  assert.deepEqual(cleanPrefs({ keyboards: ['us;rm'] }).keyboards, []);
});

test('the session reads the same choices, and nothing typed into the file reaches a shell', { skip: !PY }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'prefs-'));
  const shared = path.join(home, 'shared');
  try {
    fs.mkdirSync(path.join(home, 'scorpion-os'), { recursive: true });
    fs.mkdirSync(shared);
    fs.writeFileSync(path.join(shared, 'rc.xml'), read('os/rootfs/usr/share/scorpion/labwc/rc.xml'));
    fs.writeFileSync(path.join(shared, 'menu.xml'), 'menu');
    const save = (o) => fs.writeFileSync(path.join(home, 'scorpion-os', 'session.json'), JSON.stringify(o));
    const ask = (code) => py('scorpion-session-config', code, { XDG_CONFIG_HOME: home, SCORPION_LABWC: shared });
    assert.equal(ask('print(m.env(m.load()), m.labwc(m.load()) == m.SHARED)'), '{} True');
    save({ language: 'fr_FR.UTF-8', region: 'en_US.UTF-8; reboot', keyboards: ['us', 'fr(bepo)', 'x y'], repeat: 45, numlock: true, lock: '1; reboot', screen: 300 });
    const env = JSON.parse(ask('import json; print(json.dumps(m.env(m.load())))'));
    assert.deepEqual(env, { LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr_FR:fr', XKB_DEFAULT_LAYOUT: 'us,fr', XKB_DEFAULT_VARIANT: ',bepo', XKB_DEFAULT_OPTIONS: 'grp:win_space_toggle' });
    assert.match(ask('sys.argv[1]="idle"; m.main()'), /^LOCK=600\nSCREEN=300\n/);
    const dir = ask('print(m.labwc(m.load()))');
    const rc = fs.readFileSync(path.join(dir, 'rc.xml'), 'utf8');
    assert.match(rc, /<keyboard>\s+<numlock>on<\/numlock>\s+<repeatRate>45<\/repeatRate>/);
    assert.match(fs.readFileSync(path.join(dir, 'environment'), 'utf8'), /XKB_DEFAULT_LAYOUT=us,fr\r?\n/);
    assert.ok(fs.existsSync(path.join(dir, 'menu.xml')));
  } finally { fs.rmSync(home, { recursive: true }); }
});

test('the same first choices in the app and in the session', { skip: !PY }, () => {
  const theirs = JSON.parse(py('scorpion-session-config', 'import json; print(json.dumps(m.DEFAULTS))'));
  for (const [k, v] of Object.entries(theirs)) assert.deepEqual(DEFAULTS[k], v, k);
});

test('the lid and the button are only taken from the system where something else was chosen, and the saver gives the old mode back', { skip: !PY }, () => {
  assert.equal(py('scorpion-power', `
print(m.held_back({"lid": "sleep", "powerKey": "shutdown"}), m.held_back({"lid": "lock", "powerKey": "ask"}))
mode = ["balanced"]
s = m.Saver(lambda: mode[0], lambda v: mode.__setitem__(0, v))
seen = []
for plugged, level in ((False, 50), (False, 19), (False, 15), (True, 15), (True, 80)):
    s.look(plugged, level); seen.append(mode[0])
print(seen)
import tempfile, os
kept = os.path.join(tempfile.mkdtemp(), "state", "power-before")
mode[0] = "balanced"
get, put = lambda: mode[0], lambda v: mode.__setitem__(0, v)
m.Saver(get, put, kept).look(False, 15)
again = m.Saver(get, put, kept)  # started again meanwhile
again.look(False, 14); again.look(True, 14)
print(mode[0], os.path.exists(kept))
print([m.held_back({"lid": "sleep", "powerKey": k}, True) for k in ("ask", "sleep", "nothing", "shutdown")])`), "[] ['handle-lid-switch', 'handle-power-key']\n['balanced', 'power-saver', 'power-saver', 'balanced', 'balanced']\nbalanced False\n[[], ['handle-power-key'], ['handle-power-key'], []]");
});

test('the administrator\'s helper refuses what is not a person, a language or one of its words', { skip: !PY || process.platform === 'win32' }, () => {
  py('scorpion-admin', `
import os
os.geteuid = lambda: 0
def refused(*a):
    try: m.main(list(a))
    except SystemExit as e: return bool(e.code)
    return False
assert all(refused(*a) for a in ((), ("rm",), ("person-add", "Root", "admin", "x"), ("person-add", "guest", "normal", "x"), ("person-add", "ann", "king", "x"), ("person-add", "ann", "normal", "a:b"), ("person-remove", "root"), ("person-remove", "../x"), ("autologin", "root"), ("autologin", "a\\nb"), ("guest", "maybe"), ("language", "fr_FR.UTF-8; reboot"), ("language", "fr_FR.UTF-8", "more")))`);
});

test('the helper asks for an administrator, and passwords never go on a command line', () => {
  const policy = read('os/rootfs/usr/share/polkit-1/actions/ai.scorpion.admin.policy');
  assert.match(policy, /<allow_any>auth_admin<\/allow_any>/);
  assert.match(policy, /exec\.path">\/usr\/lib\/scorpion-os\/scorpion-admin</);
  assert.doesNotMatch(policy, />yes</);
  assert.doesNotMatch(read(`${LIB}/scorpion-admin`), /run\("locale-gen"/); // it would erase the language in use while it works
  assert.match(read('src/main/os-pages.js'), /'person-add'[^\n]*\{ input: goodPassword\(password\) \}/);
  assert.match(read(`${LIB}/scorpion-lock`), /nopasswdlogin && exit 0/);
  assert.match(read('os/config/packages.list'), /^accountsservice$/m);
  assert.match(read('os/rootfs/usr/lib/systemd/user/scorpion-session.target'), /scorpion-power\.service/);
});

test('the people on this computer, and an account name from a person\'s name', () => {
  const passwd = 'root:x:0:0:root:/root:/bin/bash\nann:x:1000:1000:Ann Lee,,,:/home/ann:/bin/bash\nbo:x:1001:1001::/home/bo:/bin/bash\nnobody:x:65534:65534:nobody:/:/usr/sbin/nologin\n';
  assert.deepEqual(parsePeople(passwd, 'adm:x:4:ann\nsudo:x:27:ann\n').map((p) => [p.name, p.full, p.admin]), [['ann', 'Ann Lee', true], ['bo', 'bo', false]]);
  assert.deepEqual([accountName("Zoé O'Neil"), accountName('Ann', ['ann', 'ann2']), accountName('李'), accountName('Guest')], ['zoe', 'ann3', 'person', 'guest2']);
});

test('default apps: one kind changes, the rest of the file stays, and a reset only forgets these', () => {
  const before = '[Added Associations]\nimage/png=gimp.desktop;\n\n[Default Applications]\nimage/png=old.desktop\ntext/plain=ed.desktop\n\n[Other]\na=b\n';
  const after = setDefaults(before, ['image/png', 'image/gif'], 'eog.desktop');
  assert.match(after, /\[Default Applications\]\ntext\/plain=ed\.desktop\nimage\/png=eog\.desktop;\nimage\/gif=eog\.desktop;\n\n\[Other\]\na=b/);
  assert.match(after, /image\/png=gimp\.desktop;/);
  assert.equal(setDefaults('', ['a/b'], 'x.desktop'), '[Default Applications]\na/b=x.desktop;\n');
  assert.equal(dropDefaults(after).includes('eog.desktop'), false);
  assert.match(dropDefaults(after), /gimp[\s\S]*\[Other\]\na=b/);
  const globs = '# x\n50:image/png:*.png\n50:text/x-c:*.C\n80:application/x-compressed-tar:*.tar.gz\n';
  assert.deepEqual(['.PNG', 'png', 'tar.gz', 'nope', ''].map((e) => typeOfEnding(globs, e)), ['image/png', 'image/png', 'application/x-compressed-tar', null, null]);
  assert.equal(new Set(KINDS.flatMap(([, , t]) => t)).size, KINDS.flatMap(([, , t]) => t).length);
});

test('regions and keyboards come from the system\'s own lists', () => {
  const supported = 'br_FR.UTF-8 UTF-8\nen_US.UTF-8 UTF-8\nen_CA.UTF-8 UTF-8\nfr_CA.UTF-8 UTF-8\nfr_FR.UTF-8 UTF-8\nfr_FR ISO-8859-1\nde_DE@euro ISO-8859-15\n';
  assert.deepEqual(regionsFor(supported, 'fr_FR.UTF-8'), [['fr_CA.UTF-8', 'Canada'], ['fr_FR.UTF-8', 'France'], ['en_US.UTF-8', 'United States']]);
  assert.equal(regionsFor(supported).find(([, n]) => n === 'France')[0], 'fr_FR.UTF-8');
  assert.deepEqual([regionsFor('bhb_IN.UTF-8 UTF-8\nen_IN UTF-8\nhi_IN UTF-8\n', 'en_GB.UTF-8')[0][0], regionsFor('bhb_IN.UTF-8 UTF-8\nhi_IN UTF-8\n')[0][0]], ['en_IN.UTF-8', 'hi_IN.UTF-8']);
  assert.match(exampleOf('en_US.UTF-8'), /Thursday, December 31, 2026 · 2:25.PM · \$1,234\.50/);
  const lst = '! model\n  pc105 Generic\n\n! layout\n  us              English (US)\n  fr              French\n\n! variant\n  bepo            fr: French (BEPO)\n\n! option\n  grp             Switching\n';
  assert.deepEqual(parseKeyboards(lst), [['us', 'English (US)'], ['fr', 'French'], ['fr(bepo)', 'French (BEPO)']]);
});

test('only old things leave the Recycle Bin by themselves, and only when asked to', () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-'));
  try {
    for (const d of ['files', 'info']) fs.mkdirSync(path.join(bin, d));
    const put = (name, when) => { fs.writeFileSync(path.join(bin, 'files', name), ''); fs.writeFileSync(path.join(bin, 'info', `${name}.trashinfo`), `[Trash Info]\nPath=/x\n${when ? `DeletionDate=${when}\n` : ''}`); };
    put('old.txt', '2026-01-01T10:00:00'); put('new.txt', '2026-03-01T10:00:00'); put('undated.txt', '');
    const now = Date.parse('2026-03-10T10:00:00');
    assert.equal(emptyOldBin(0, bin, now), 0);
    assert.equal(emptyOldBin(30, bin, now), 1);
    assert.deepEqual(fs.readdirSync(path.join(bin, 'files')).sort(), ['new.txt', 'undated.txt']);
    assert.equal(fs.readdirSync(path.join(bin, 'info')).length, 2);
  } finally { fs.rmSync(bin, { recursive: true }); }
});

test('the pages draw, with every name made safe', () => {
  const bad = '<img src=x onerror=alert(1)>';
  const p = cleanPrefs({});
  const drawn = {
    network: PAGES.network({
      wifi: { adapter: true, on: true, networks: [{ ssid: bad, signal: 72, secure: true, connected: false }], connected: null, known: [] },
      active: { uuid: 'u1', name: bad, kind: 'wifi', ip: '192.168.1.5', gateway: '192.168.1.1', dns: '1.1.1.1' },
      ip: { method4: 'manual', address4: '192.168.1.5', prefix4: '24', gateway4: '192.168.1.1', dns4: '1.1.1.1', method6: 'auto', address6: '', prefix6: '', gateway6: '', dns6: '' },
      saved: [{ uuid: 'u1', name: bad, kind: 'wifi', autoconnect: true, active: true }],
      vpn: [{ uuid: 'v1', name: bad, vtype: 'OpenVPN', active: false }],
      hotspot: { on: false, ssid: bad }, proxy: { mode: 'manual', host: bad, port: 8080, ignore: '' }, trying: null,
    }, { form: '' }),
    display: PAGES.display({ brightness: { level: 70 }, canScreens: true, outputs: [
      { name: 'eDP-1', label: bad, on: true, scale: 1, transform: 'normal', w: 1920, h: 1080, refresh: 60, modes: [{ w: 1920, h: 1080, refresh: 60 }, { w: 1280, h: 720, refresh: 60 }] },
      { name: 'HDMI-1', label: 'Dell', on: false, scale: 1.5, transform: '90', w: 0, h: 0, refresh: 0, modes: [{ w: 2560, h: 1440, refresh: 59.951 }] }] }),
    accounts: PAGES.accounts({ me: { full: bad, admin: true }, others: [{ name: 'bo', full: bad }], live: false }, { form: 'add' }),
    power: PAGES.power({ battery: { battery: 82, charging: false, profile: 'balanced' }, lid: true, prefs: p }),
    defaults: PAGES.defaults({ kinds: [{ id: 'web', label: 'Web browser', now: 'f.desktop', apps: [{ id: 'f.desktop', name: bad }] }], found: { ending: bad, type: 'a/b', now: null, apps: [{ id: 'f.desktop', name: bad }] } }),
    language: PAGES.language({ languages: [['en_US.UTF-8', 'English']], language: 'en_US.UTF-8', region: 'en_US.UTF-8', regions: [['en_US.UTF-8', 'United States']], example: bad, keyboards: ['us', 'fr'], all: [['us', 'English (US)'], ['fr', bad], ['de', 'German']], repeat: 30, numlock: true }),
    storage: PAGES.storage({ total: 100e9, used: 40e9, apps: 10e9, models: 5e9, bin: 1e9, files: 20e9, system: 4e9, free: { bin: 1e9, cache: 0, packages: 2e8 }, drives: [{ id: '/dev/sdb1', name: bad, size: 32e9, free: 12e9, mount: `/media/${bad}` }], binDays: 30 }, { form: 'clean' }),
    backup: PAGES.backup({ has: true, live: false, drives: [{ id: '/dev/sdb1', name: bad, size: 64e9, free: 20e9, mount: '/media/usb', last: { date: '2027-01-01T10:00:00Z', files: 12, bytes: 3e9 } }, { id: '/dev/sdc1', name: 'Empty', size: 16e9, free: 16e9, mount: '/media/e', last: null }] }),
    sound: PAGES.sound({ sink: { level: 40, muted: false }, source: { level: 85, muted: true }, outputs: [{ id: 46, name: bad, active: true }, { id: 47, name: 'USB Headset', active: false }], inputs: [{ id: 48, name: bad, active: true }], apps: [{ index: 9, name: bad, level: 50, muted: false }], cards: [{ card: 'alsa_card.x', label: bad, active: 'off', profiles: [{ id: 'off', name: 'Off' }, { id: 'output:analog-stereo', name: bad }] }] }, { micTest: true }),
    disks: PAGES.disks({ filesystems: [['exfat', 'exFAT'], ['ext4', 'Ext4']], disks: [
      { dev: '/dev/nvme0n1', name: bad, size: 500e9, removable: false, system: true, partitions: [{ dev: '/dev/nvme0n1p1', name: 'nvme0n1p1', label: '', fstype: 'ext4', size: 499e9, mount: '/', free: 0 }] },
      { dev: '/dev/sdb', name: bad, size: 32e9, removable: true, system: false, partitions: [{ dev: '/dev/sdb1', name: 'sdb1', label: bad, fstype: 'exfat', size: 32e9, mount: `/media/${bad}`, free: 12e9 }] },
    ] }, { form: '' }),
    devices: PAGES.devices({ adapter: bad, on: true, discoverable: false, devices: [{ mac: '00:1A:7D:DA:71:13', name: bad, type: 'Headphones', paired: true, connected: true, battery: 80 }], nearby: [{ mac: '4C:B9:9A:2E:01:7F', name: bad, type: 'Phone', paired: false, connected: false }], scanning: true, pairing: { mac: '4C:B9:9A:2E:01:7F', name: bad, prompt: { kind: 'confirm', value: '428193' } }, pairResult: null, receive: false }),
    printers: PAGES.printers({ printers: [{ name: 'P', label: bad, info: bad, location: '', state: 'idle', default: true }], jobs: [{ id: 'P-1', num: 1, printer: 'P', printerLabel: bad, user: 'me', size: 2048, when: 'now' }], scan: { resolution: 300, format: 'pdf' }, foundPrinters: [{ uri: 'ipp://h/p', scheme: 'ipp', label: bad }], foundScanners: [{ id: 'airscan:e0', label: bad }] }),
  };
  for (const [id, html] of Object.entries(drawn)) {
    assert.ok(!html.includes('<img src=x'), id);
    assert.ok(!/undefined|NaN|\[object/.test(html), id);
    assert.equal((html.match(/<div/g) || []).length, (html.match(/<\/div>/g) || []).length, id);
  }
  assert.match(drawn.accounts, /data-confirm="Remove /);
  assert.doesNotMatch(PAGES.accounts({ me: { full: 'Me' }, others: [], live: true }, {}), /data-show|"guest"/);
  assert.match(drawn.storage, /value="bin">/); // what can't be undone is never ticked at first
  assert.deepEqual(Object.keys(drawn).sort(), SPINE.flatMap((s) => s.sections).filter((id) => PAGES[id]).sort());
  for (const id of Object.keys(drawn)) assert.match(read('src/renderer/index.html'), new RegExp(`data-os-panel="${id}"`));
  assert.deepEqual([waitText(0), waitText(60), waitText(3600), sizeText(0), sizeText(5), sizeText(2.5e9)], ['Never', '1 minute', '1 hour', '0 MB', 'less than 1 MB', '2.5 GB']);
});

test('forms: two different passwords are refused, and only what was ticked goes', () => {
  assert.ok(formValue('password', [['current', 'a'], ['next', 'abcd'], ['again', 'abce']]).problem);
  assert.deepEqual(formValue('add', [['full', 'Bo'], ['password', 'abcd'], ['again', 'abcd']]).value, { full: 'Bo', password: 'abcd', isAdmin: false });
  assert.deepEqual(formValue('clean', [['what', 'cache'], ['what', 'bin']]).value, { what: ['cache', 'bin'] });
  assert.ok(formValue('clean', []).problem);
});

test('the computer\'s power button asks in the start menu', () => {
  assert.match(read('os/rootfs/usr/share/scorpion/labwc/rc.xml'), /key="XF86PowerOff"><action name="Execute" command="\/usr\/lib\/scorpion-os\/scorpion-power key"/);
  assert.match(read('src/main/main.js'), /\['quick', 'notify', 'power'\]/);
  assert.deepEqual([...read('src/renderer/start.html').matchAll(/data-power="(\w+)"/g)].map((m) => m[1]), ['lock', 'sleep', 'signout', 'restart', 'shutdown']);
});

test("the guest's files go on being erased until the guest account is gone", { skip: !PY || process.platform === 'win32' }, () => {
  assert.equal(py('scorpion-admin', `
import types
log, busy = [], [0]
m.pwd = types.SimpleNamespace(getpwnam=lambda n: types.SimpleNamespace(pw_uid=1005, pw_gecos="Guest"))
m.forget = lambda p: log.append("forget")
m.run = lambda *a, **k: log.append(a[0])
m.subprocess = types.SimpleNamespace(run=lambda *a, **k: types.SimpleNamespace(returncode=busy[0]), DEVNULL=None)
try: m.guest("off")
except SystemExit: log.append("stopped")
busy[0] = 1
m.guest("off")
print(log)`), "['stopped', 'userdel', 'forget']");
});
