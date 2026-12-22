// Scorpion's own updates on Windows and macOS, from its GitHub releases:
// a check 2 minutes after start when one is due, then whenever the interval the
// user chose (every N days, weeks or months; Settings → General → Updates, which
// can also turn it off; Check now always works) has passed since the last one,
// a notification when a version is available and when it needs a restart, and
// the state Settings shows. Windows (installed) and a Developer-ID-signed Mac copy: electron-updater downloads the new installer in
// the background (checked against the release's latest.yml) and it installs
// when Scorpion quits, or now with "Restart and update". macOS (the disk
// copies signed with an Apple Developer ID, docs/signing-mac.md, update the same
// way from the release's zip and latest-mac.yml; an unsigned Mac copy can't
// replace itself) and portable copies: Scorpion says a new version is out and
// opens its download.
// Scorpion Voice (Windows and every Mac copy) first tries to update inside itself: only the new code, under 1 MB, no installer (code-update.js).
// Scorpion OS updates the app with the system (updates.js).

export const REPO = { owner: 'dmotionstudio-stack', repo: 'scorpion' };
const FIRST_CHECK = 2 * 60_000;
const TICK = 30 * 60_000; // how often it asks whether a look is due (the interval itself is days, weeks or months)
const DAY = 24 * 3600_000;
export const UNITS = { days: DAY, weeks: 7 * DAY, months: 30 * DAY };

// How long between looks for a new version, from the settings (appUpdateEvery: a number, appUpdateUnit: days, weeks or months).
export function updateIntervalMs(settings = {}) {
  const n = Math.round(Number(settings.appUpdateEvery));
  const unit = UNITS[settings.appUpdateUnit] ? settings.appUpdateUnit : 'days';
  return (Number.isFinite(n) && n >= 1 ? Math.min(n, 99) : 1) * UNITS[unit];
}
// A look is due when none was made yet, the interval has passed, or the clock was set back.
export const isCheckDue = (last, now, intervalMs) => !last || last > now || now - last >= intervalMs;

// "0.1.12" > "0.1.9"; a leading v and anything after a dash are ignored.
export function isNewer(candidate, current) {
  const parts = (v) => String(v || '').replace(/^v/i, '').split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

// From GitHub's latest release, the file this computer should download:
// the Mac's disk image for its processor, or the Windows installer.
export function pickDownload(release, { platform, arch }) {
  const assets = release?.assets || [];
  const named = (test) => assets.find((a) => test(a.name.toLowerCase()))?.browser_download_url;
  if (platform === 'darwin') {
    const arm = (n) => /arm64|apple-silicon/.test(n);
    return named((n) => n.endsWith('.dmg') && (arch === 'arm64' ? arm(n) : !arm(n))) || release?.html_url || null;
  }
  if (platform === 'win32') return named((n) => n.endsWith('.exe')) || release?.html_url || null;
  return release?.html_url || null;
}

// Scorpion Voice (the lite build) has its own releases (tags scorpion-voice-v<version>, never GitHub's "latest" one, which is
// Scorpion's): the newest of them, from the list of releases. { version, tag, release } or null.
export const VOICE_TAG_PREFIX = 'scorpion-voice-v';
export function pickVoiceRelease(list) {
  const found = (Array.isArray(list) ? list : []).find((r) => r && !r.draft && !r.prerelease && new RegExp(`^${VOICE_TAG_PREFIX}[\\d.]+$`).test(String(r.tag_name || '')));
  return found ? { version: String(found.tag_name).slice(VOICE_TAG_PREFIX.length), tag: found.tag_name, release: found } : null;
}

// What electron-updater says while it downloads: with the installer's block map it fetches only the parts that changed ("Full: 160 MB, To
// download: 8 MB (5%)"), and when that cannot be done it says it falls back to the whole file. { full, download, percent } | { full: true } | null.
export function parseUpdaterLog(message) {
  const m = /Full: ([\d.,]+ ?\w+), To download: ([\d.,]+ ?\w+) \((\d+)%\)/.exec(String(message || ''));
  if (m) return { full: m[1], download: m[2], percent: Number(m[3]) };
  if (/fallback to full download/i.test(String(message || ''))) return { whole: true };
  return null;
}
const deltaNote = (d) => (d?.download ? ` (only the changes: ${d.download} of ${d.full})` : d?.whole ? ' (the whole file)' : '');

// One line for the state, as Settings shows it.
export function appUpdateLine(u = {}) {
  if (!u.supported) return '';
  const name = u.name || 'Scorpion';
  if (u.error) return u.error;
  if (u.ready) return `${name} ${u.available?.version} is ready${deltaNote(u.delta)}. It ${u.inside ? 'is used' : 'installs'} when ${name} restarts.`;
  if (u.downloading) return `Downloading ${name} ${u.available?.version}… ${u.progress ?? 0}%${deltaNote(u.delta)}`;
  if (u.checking) return 'Looking for a new version…';
  if (u.available) return `${name} ${u.available.version} is out (you have ${u.current}).`;
  if (u.lastCheck) return `${name} ${u.current} is the newest.`;
  return `${name} ${u.current}`;
}

// deps: { version, platform, arch, packaged, portable, getSettings, send(channel, payload),
//         openExternal(url), notify({ title, body, onClick }), fetchJson(url),
//         saveSettings(patch) (keeps when it last looked),
//         macSigned() (macOS: resolves true when this copy carries a Developer ID signature) }
export function createAppUpdates({ voice = false, log = () => {}, version, platform = process.platform, arch = process.arch, packaged, portable, getSettings, saveSettings = () => {}, send, openExternal, notify, fetchJson, macSigned = async () => false, code = null, relaunch = () => {} }) {
  const supported = packaged && (platform === 'win32' || platform === 'darwin') && !process.env.SCORPION_NO_UPDATES;
  // Windows (installed) and a Developer-ID-signed Mac copy: Scorpion installs its updates itself.
  let installs = supported && platform === 'win32' && !portable;
  let macKnown = false;
  const brand = voice ? 'Scorpion Voice' : 'Scorpion';
  let inside = false; // the version that is ready was put together inside the app (code-update.js): a restart is all it takes
  const U = { name: brand, inside: Boolean(voice && code), supported, installs, current: version, checking: false, downloading: false, progress: null, delta: null, ready: false, available: null, lastCheck: null, error: null };
  const view = () => ({ ...U, line: appUpdateLine(U) });
  const changed = () => send('app:updates', view());
  let updater = null;
  let told = ''; // the version last announced, so each is said once
  let timer = 0;

  async function nsis() {
    if (updater) return updater;
    const mod = await import('electron-updater');
    updater = mod.autoUpdater || mod.default.autoUpdater;
    updater.autoDownload = false; // Scorpion starts the download (check below)
    updater.autoInstallOnAppQuit = true;
    // Its own log (one line per step) goes to the app's updater.log, and what it says about the size of the download shows in Settings.
    updater.logger = {
      info: (m) => { log('info', m); const d = parseUpdaterLog(m); if (d) { U.delta = d; changed(); } },
      warn: (m) => log('warn', m),
      error: (m) => { log('error', m); const d = parseUpdaterLog(m); if (d) { U.delta = d; changed(); } },
    };
    updater.on('download-progress', (p) => { U.progress = Math.round(p.percent || 0); changed(); });
    updater.on('update-downloaded', (info) => {
      U.downloading = false; U.progress = null; U.ready = true;
      U.available = { version: info.version, url: null };
      changed();
      announce(`${brand} ${info.version} is ready`, `Restart ${brand} to finish installing it. Click to restart now.`, restart);
    });
    updater.on('error', (err) => { U.downloading = false; U.checking = false; U.error = friendly(err); changed(); });
    return updater;
  }

  function announce(title, body, onClick) {
    if (told === title || getSettings().appUpdateNotify === false) return;
    told = title;
    notify({ title, body, onClick });
  }

  // Scorpion Voice: only the new code, put in place inside the app. false: this release has none that fits, or it did not work; the usual way then.
  async function updateInside({ version: next, release }) {
    if (!code) return false;
    try {
      const pack = await code.find(release, next);
      if (!pack) { log('info', `no in-app update to ${next} for this copy`); return false; }
      const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
      const whole = (release.assets || []).find((a) => a.browser_download_url === pickDownload(release, { platform, arch }))?.size;
      U.available = { version: next, url: null };
      U.delta = whole ? { download: mb(pack.size), full: mb(whole) } : null;
      U.checking = false; U.downloading = true; U.progress = 0; changed();
      await code.stage(pack, (p) => { U.progress = p; changed(); });
      log('info', `in-app update to ${next} is ready (${pack.size} bytes)`);
      inside = true; U.ready = true;
      announce(`${brand} ${next} is ready`, `Restart ${brand} to use it. Click to restart now.`, restart);
      return true;
    } catch (err) {
      log('error', `in-app update to ${next}: ${err?.message || err}`);
      U.available = null; U.delta = null;
      return false;
    } finally { U.downloading = false; U.progress = null; }
  }

  async function check({ quiet = false } = {}) {
    if (!supported || U.checking || U.downloading) return view();
    U.checking = true; U.error = null; changed();
    try {
      if (platform === 'darwin' && !portable && !macKnown) {
        macKnown = true;
        installs = await Promise.resolve().then(macSigned).then(Boolean, () => false);
        U.installs = installs;
      }
      // Scorpion Voice: the newest of its own releases (a Windows copy then updates from that release's files).
      const voiceRel = voice ? pickVoiceRelease(await fetchJson(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}/releases?per_page=30`)) : null;
      if (voice && (!voiceRel || !isNewer(voiceRel.version, version))) {
        U.lastCheck = Date.now();
        saveSettings({ appUpdateChecked: U.lastCheck });
        U.available = null;
      } else if (voiceRel && quiet && code?.refused?.(voiceRel.version)) {
        U.available = null; // it did not start on this computer: its installer is not fetched by itself either, only when you press Check now
      } else if (voiceRel && U.ready && U.available?.version === voiceRel.version) {
        U.lastCheck = Date.now(); // already here, waiting for the restart
        saveSettings({ appUpdateChecked: U.lastCheck });
      } else if (voiceRel && await updateInside(voiceRel)) {
        U.lastCheck = Date.now();
        saveSettings({ appUpdateChecked: U.lastCheck });
      } else if (installs) {
        const up = await nsis();
        // One range at a time: GitHub's download servers answer a request for several ranges at once with 501, and the update then fell back to the whole file.
        if (voice) up.setFeedURL({ provider: 'generic', url: `https://github.com/${REPO.owner}/${REPO.repo}/releases/download/${voiceRel.tag}`, useMultipleRangeRequest: false });
        const result = await up.checkForUpdates();
        const info = result?.updateInfo;
        U.lastCheck = Date.now();
        saveSettings({ appUpdateChecked: U.lastCheck });
        if (info && isNewer(info.version, version)) {
          U.available = { version: info.version, url: null };
          if (quiet && !U.ready) announce(`${brand} ${info.version} is available`, 'It is downloading in the background. You will be told when to restart.');
          if (!U.ready) {
            U.downloading = true; U.progress = 0; U.delta = null;
            // Downloads in the background; 'update-downloaded' says when it's in.
            up.downloadUpdate().catch((err) => { U.downloading = false; U.error = friendly(err); changed(); });
          }
        } else U.available = null;
      } else {
        const release = voice ? voiceRel.release : await fetchJson(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}/releases/latest`);
        U.lastCheck = Date.now();
        saveSettings({ appUpdateChecked: U.lastCheck });
        const latest = voice ? voiceRel.version : String(release?.tag_name || '').replace(/^v/i, '');
        if (latest && isNewer(latest, version)) {
          U.available = { version: latest, url: pickDownload(release, { platform, arch }) };
          if (quiet) announce(`${brand} ${latest} is out`, 'Click to download it.', download);
        } else U.available = null;
      }
    } catch (err) {
      // A quiet check offline just tries again later.
      if (!quiet) U.error = friendly(err);
    } finally {
      U.checking = false; changed();
    }
    return view();
  }

  // An update inside the app: start again. Windows and signed Mac copies: quit and install now (Scorpion starts again afterwards).
  function restart() {
    if (U.ready && inside) { setImmediate(relaunch); return view(); }
    if (!updater || !U.ready) return view();
    setImmediate(() => updater.quitAndInstall(true, true));
    return view();
  }
  // Unsigned macOS and portable copies: the new version's download, in the browser.
  function download() {
    if (U.available?.url) openExternal(U.available.url);
    return view();
  }

  function start() {
    if (!supported) return;
    clearTimeout(timer);
    // Often enough to notice that a day, week or month has passed (also across restarts: the last look is in the settings).
    const loop = (wait) => {
      timer = setTimeout(async () => {
        const s = getSettings();
        if (s.appUpdates !== false && isCheckDue(s.appUpdateChecked, Date.now(), updateIntervalMs(s))) await check({ quiet: true });
        loop(TICK);
      }, wait);
    };
    loop(FIRST_CHECK);
  }

  return { view, check, restart, download, start };
}

function friendly(err) {
  const m = String(err?.message || err || '');
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ERR_INTERNET|net::/i.test(m)) return "Couldn't reach GitHub. Check the internet connection.";
  // A release made before Scorpion updated itself has no latest.yml.
  if (/404/.test(m)) return "GitHub's newest release doesn't carry an update for this copy yet.";
  return m.split('\n')[0].slice(0, 160) || 'The update check failed.';
}
