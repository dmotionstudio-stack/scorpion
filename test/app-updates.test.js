import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewer, pickDownload, appUpdateLine, createAppUpdates } from '../src/main/app-updates.js';

test('versions: numbers compared part by part', () => {
  assert.equal(isNewer('0.1.12', '0.1.9'), true);
  assert.equal(isNewer('v0.2.0', '0.1.12'), true);
  assert.equal(isNewer('0.1.11', '0.1.11'), false);
  assert.equal(isNewer('0.1.10', '0.1.11'), false);
  assert.equal(isNewer('1.0', '0.9.9'), true);
  assert.equal(isNewer('0.1.12-beta', '0.1.12'), false);
  assert.equal(isNewer('', '0.1.0'), false);
});

const RELEASE = {
  html_url: 'https://github.com/dmotionstudio-stack/scorpion/releases/tag/v0.1.12',
  assets: [
    { name: 'Scorpion-Setup-0.1.12.exe', browser_download_url: 'https://x/win.exe' },
    { name: 'Scorpion-Setup-0.1.12.exe.blockmap', browser_download_url: 'https://x/win.exe.blockmap' },
    { name: 'latest.yml', browser_download_url: 'https://x/latest.yml' },
    { name: 'Scorpion-0.1.12-arm64.dmg', browser_download_url: 'https://x/arm.dmg' },
    { name: 'Scorpion-0.1.12.dmg', browser_download_url: 'https://x/intel.dmg' },
  ],
};

test('the download for this computer', () => {
  assert.equal(pickDownload(RELEASE, { platform: 'darwin', arch: 'arm64' }), 'https://x/arm.dmg');
  assert.equal(pickDownload(RELEASE, { platform: 'darwin', arch: 'x64' }), 'https://x/intel.dmg');
  assert.equal(pickDownload(RELEASE, { platform: 'win32', arch: 'x64' }), 'https://x/win.exe');
  // Nothing that fits: the release's page.
  assert.equal(pickDownload({ ...RELEASE, assets: [] }, { platform: 'darwin', arch: 'arm64' }), RELEASE.html_url);
});

test("the state's line", () => {
  assert.equal(appUpdateLine({ supported: false }), '');
  assert.equal(appUpdateLine({ supported: true, current: '0.1.11' }), 'Scorpion 0.1.11');
  assert.equal(appUpdateLine({ supported: true, current: '0.1.11', lastCheck: 1 }), 'Scorpion 0.1.11 is the newest.');
  assert.equal(appUpdateLine({ supported: true, current: '0.1.11', available: { version: '0.1.12' } }), 'Scorpion 0.1.12 is out (you have 0.1.11).');
  assert.equal(appUpdateLine({ supported: true, current: '0.1.11', available: { version: '0.1.12' }, downloading: true, progress: 40 }), 'Downloading Scorpion 0.1.12… 40%');
  assert.equal(appUpdateLine({ supported: true, current: '0.1.11', available: { version: '0.1.12' }, ready: true }), 'Scorpion 0.1.12 is ready. It installs when Scorpion restarts.');
});

// macOS (and portable copies): the release from GitHub's API, a notice once, the download opened.
function mac(over = {}) {
  const sent = [];
  const opened = [];
  const notices = [];
  const u = createAppUpdates({
    version: '0.1.11', platform: 'darwin', arch: 'arm64', packaged: true, portable: false,
    getSettings: () => ({}), send: (c, p) => sent.push(p), openExternal: (url) => opened.push(url),
    notify: (n) => notices.push(n), fetchJson: async () => ({ ...RELEASE, tag_name: 'v0.1.12' }), ...over,
  });
  return { u, sent, opened, notices };
}

test('macOS: a newer release is found, said once, and its disk image opened', async () => {
  const { u, opened, notices } = mac();
  const v = await u.check({ quiet: true });
  assert.equal(v.supported, true);
  assert.equal(v.installs, false);
  assert.deepEqual(v.available, { version: '0.1.12', url: 'https://x/arm.dmg' });
  await u.check({ quiet: true });
  assert.equal(notices.length, 1);
  assert.equal(notices[0].title, 'Scorpion 0.1.12 is out');
  u.download();
  assert.deepEqual(opened, ['https://x/arm.dmg']);
});

test('up to date, offline, and not where it applies', async () => {
  const same = await mac({ fetchJson: async () => ({ ...RELEASE, tag_name: 'v0.1.11' }) }).u.check();
  assert.equal(same.available, null);
  assert.equal(same.line, 'Scorpion 0.1.11 is the newest.');
  const offline = mac({ fetchJson: async () => { throw new Error('getaddrinfo ENOTFOUND api.github.com'); } }).u;
  assert.equal((await offline.check({ quiet: true })).error, null); // a quiet check says nothing
  assert.match((await offline.check()).error, /Couldn't reach GitHub/);
  assert.equal(mac({ packaged: false }).u.view().supported, false); // running from the source
  assert.equal(mac({ platform: 'linux' }).u.view().supported, false); // Scorpion OS: with the system
  // A portable Windows copy points at the installer instead of installing.
  const portable = mac({ platform: 'win32', arch: 'x64', portable: true }).u;
  assert.equal(portable.view().installs, false);
  assert.equal((await portable.check()).available.url, 'https://x/win.exe');
});

test('macOS: a copy signed with a Developer ID updates itself; an unsigned one, or one that cannot tell, downloads', async () => {
  const signed = mac({ macSigned: async () => true });
  const v = await signed.u.check({ quiet: true }); // electron-updater has no feed to read here: the error is swallowed
  assert.equal(v.installs, true);
  assert.equal(signed.opened.length, 0);
  for (const macSigned of [async () => false, async () => { throw new Error('no codesign'); }]) {
    const m = mac({ macSigned });
    assert.equal((await m.u.check({ quiet: true })).installs, false);
    assert.equal(m.u.view().available.url, 'https://x/arm.dmg');
  }
  // A portable copy never installs, signed or not.
  const portable = mac({ portable: true, macSigned: async () => true });
  assert.equal((await portable.u.check({ quiet: true })).installs, false);
});

// ---- Scorpion Voice: its own releases (tag scorpion-voice-v<version>), never GitHub's "latest" one ----
import { pickVoiceRelease } from '../src/main/app-updates.js';

const VOICE_LIST = [
  { tag_name: 'v0.1.120', assets: [] }, // Scorpion's own, newer: not Voice's
  { tag_name: 'scorpion-voice-v0.1.112', draft: true, assets: [] },
  { tag_name: 'scorpion-voice-v0.1.111', html_url: 'https://github.com/o/r/releases/tag/scorpion-voice-v0.1.111', assets: [
    { name: 'Scorpion-Voice-Setup-0.1.111.exe', browser_download_url: 'https://x/voice.exe' },
    { name: 'Scorpion-Voice-0.1.111-arm64.dmg', browser_download_url: 'https://x/voice-arm.dmg' },
    { name: 'Scorpion-Voice-0.1.111-x64.dmg', browser_download_url: 'https://x/voice-x64.dmg' },
  ] },
  { tag_name: 'scorpion-voice-v0.1.110', assets: [] },
];

test('Scorpion Voice: the newest published Voice release, not Scorpion\'s, not a draft', () => {
  const r = pickVoiceRelease(VOICE_LIST);
  assert.equal(r.version, '0.1.111');
  assert.equal(r.tag, 'scorpion-voice-v0.1.111');
  assert.equal(pickVoiceRelease([{ tag_name: 'v0.1.120' }]), null);
  assert.equal(pickVoiceRelease([]), null);
  assert.equal(pickVoiceRelease(undefined), null);
  assert.equal(pickVoiceRelease([{ tag_name: 'scorpion-voice-vnext' }]), null);
});

test('Scorpion Voice on a Mac: a newer Voice release is announced as Scorpion Voice, with the right disk image', async () => {
  const asked = [];
  const sent = [];
  const notices = [];
  const opened = [];
  const u = createAppUpdates({
    voice: true, version: '0.1.110', platform: 'darwin', arch: 'x64', packaged: true, portable: false,
    getSettings: () => ({}), send: (c, p) => sent.push(p), openExternal: (url) => opened.push(url),
    notify: (n) => notices.push(n), fetchJson: async (url) => { asked.push(url); return VOICE_LIST; },
  });
  const v = await u.check({ quiet: true });
  assert.match(asked[0], /\/releases\?per_page=30$/, 'the list, never /releases/latest (that is Scorpion\'s)');
  assert.equal(v.name, 'Scorpion Voice');
  assert.deepEqual(v.available, { version: '0.1.111', url: 'https://x/voice-x64.dmg' });
  assert.equal(notices[0].title, 'Scorpion Voice 0.1.111 is out');
  assert.equal(v.line, 'Scorpion Voice 0.1.111 is out (you have 0.1.110).');
  u.download();
  assert.deepEqual(opened, ['https://x/voice-x64.dmg']);
});

test('Scorpion Voice: up to date, or only Scorpion has a newer version', async () => {
  const mk = (list, version = '0.1.111') => createAppUpdates({
    voice: true, version, platform: 'darwin', arch: 'arm64', packaged: true, portable: false,
    getSettings: () => ({}), send() {}, openExternal() {}, notify() {}, fetchJson: async () => list,
  });
  const same = await mk(VOICE_LIST).check();
  assert.equal(same.available, null);
  assert.equal(same.line, 'Scorpion Voice 0.1.111 is the newest.');
  assert.equal((await mk([{ tag_name: 'v0.1.200', assets: [] }], '0.1.110').check()).available, null, 'Scorpion\'s newer release is not an update for Voice');
});

test('Scorpion Voice on Windows updates from its own release, and the app runs the updater for the lite build too', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/main/app-updates.js', import.meta.url), 'utf8');
  assert.match(src, /up\.setFeedURL\(\{ provider: 'generic', url: `https:\/\/github\.com\/\$\{REPO\.owner\}\/\$\{REPO\.repo\}\/releases\/download\/\$\{voiceRel\.tag\}`, useMultipleRangeRequest: false \}\)/);
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /\} else \{ \/\/ Scorpion Voice \(lite\) updates from its own releases/);
  assert.match(main, /voice: LITE,/);
  assert.doesNotMatch(main, /else if \(!LITE\) \{ \/\/ a lite copy has no updater yet/);
});

// ---- the update downloads only what changed, and Settings says so ----
import { parseUpdaterLog } from '../src/main/app-updates.js';

test('the updater log: a differential download is read, and so is a fall back to the whole file', () => {
  assert.deepEqual(parseUpdaterLog('Full: 158.76 MB, To download: 8.13 MB (5%)'), { full: '158.76 MB', download: '8.13 MB', percent: 5 });
  assert.deepEqual(parseUpdaterLog('Cannot download differentially, fallback to full download: Error: x'), { whole: true });
  assert.equal(parseUpdaterLog('Checking for update'), null);
  assert.equal(parseUpdaterLog(undefined), null);
});

test('Settings says how much the update downloads', () => {
  const base = { supported: true, name: 'Scorpion Voice', current: '0.1.113', available: { version: '0.1.114' } };
  assert.equal(appUpdateLine({ ...base, downloading: true, progress: 40, delta: { full: '158 MB', download: '8 MB', percent: 5 } }),
    'Downloading Scorpion Voice 0.1.114… 40% (only the changes: 8 MB of 158 MB)');
  assert.equal(appUpdateLine({ ...base, ready: true, delta: { whole: true } }), 'Scorpion Voice 0.1.114 is ready (the whole file). It installs when Scorpion Voice restarts.');
  assert.equal(appUpdateLine({ ...base, downloading: true, progress: 3 }), 'Downloading Scorpion Voice 0.1.114… 3%');
});
