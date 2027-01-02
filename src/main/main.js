import { app, WebContentsView, BrowserWindow, screen, ipcMain, dialog, protocol, net, shell, Notification, Tray, Menu, nativeImage, session, systemPreferences, powerMonitor, safeStorage, desktopCapturer, globalShortcut, clipboard } from 'electron';
import { textMenuTemplate } from './text-menu.js';
import { applyOsFonts } from './os-fonts.js';
import { applyOsFrames } from './os-frames.js';
import { PAGE_TITLES, pageOf } from '../renderer/pages-core.js';
import { addRecent } from '../renderer/start-core.js';
import { TAIL_CHOICES, TAIL_SWITCHES, tailOptions } from '../renderer/tail-core.js';
import { cleanGroups, groupOf, setGroup, freeGroupNames } from '../renderer/taskbar-core.js';
import { createClock } from './clock.js';
import { createDevServers, localUrlFrom, isLocalUrl, webUrlFrom } from './devserver.js';
import { createCommandSessions } from './command-session.js';
import * as siteServer from './site-server.js';
import { createMods } from './mods.js';
import { createPreview } from './preview.js';
import { SCAN_SCRIPT, describe as describePage } from './agent-browser.js';
import { createDrives, driveLabel } from './drives.js';
import { osPage, emptyOldBin, restoreScreens, restoreNightlight, restoreBtReceive } from './os-pages.js';
import { downloadFile, fetchJson, humanSize } from './fetcher.js';
import { recommend, replyTokens } from './speed.js';
import { idleDue } from './idle-unload.js';
import { NEW_KINDS, createItem } from './new-items.js';
import { emptyTrash, restoreFromTrash } from './trash.js';
import { createAppWindows } from './app-windows.js';
import { cleanContacts } from '../renderer/contacts-core.js';
import { ORB_ICON, folderSvg, contactsSvg } from '../renderer/scorpion-icons.js';
import { findNames } from './find-names.js';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFile as execFileCb } from 'node:child_process';
import * as appStore from './app-store.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as store from './store.js';
import { desktopSwitchItem } from './power-menu.js';
import * as models from './models.js';
import * as engine from './engine-client.js';
import * as rag from './rag.js';
import * as memory from './memory.js';
import * as agents from './agents.js';
import * as scheduler from './scheduler.js';
import * as voice from './voice.js';
import * as faces from './faces.js';
import * as insights from './face-insights.js';
import * as lock from './lock.js';
import * as library from './library.js';
import * as voiceCopy from './voice-copy.js';
import { initVision, installVision, uninstallVision, visionStatus } from './vision.js';
import { initMediaModels, installMediaModels, uninstallMediaModels, mediaModelStatus, setLowCpu } from './media-models.js';
import { Readable } from 'node:stream';
import * as gestures from './gestures.js';
import * as skills from './skills.js';
import * as persona from './persona.js';
import { summarizeIfLong, needsSummary, SUMMARY_NOW, IDLE_SUMMARY_MS, dream, dreamDue, dreamState } from './consolidate.js';
import * as remote from './remote.js';
import * as secrets from './secrets.js';
import * as mcp from './mcp.js';
import { SECTOOLS } from './sectools.js';
// Security tools are a local build only: in a released build SECTOOLS is false,
// decepticon.js is left out of the package, and this import never runs.
const decepticon = SECTOOLS ? await import('./decepticon.js') : null;
import * as workspaces from './workspaces.js';
import { recentActivity } from './activity.js';
import * as desktop from './shell.js';
import * as winHelper from './win-helper.js';
import { windowChanges, shouldFill } from './window-watch.js';
import { startShellApi, shellEvent } from './shell-api.js';
import winctl from './system.js';
import { parseHosts } from './ssh-hosts.js';
import { uiZoom } from './ui-scale.js';
import { createUpdates } from './updates.js';
import { createAppUpdates } from './app-updates.js';
import { createDictation } from './dictation.js';
import { createOrbPet } from './orb-pet.js';
import { createOrbFloat } from './orb-float.js';
import { floatWanted } from '../shared/orb-float.js';
import { installerOpen } from '../renderer/tail-core.js';
import { listFolder } from './files-list.js';
import { scanForModels, commonFolders, wholeComputerRoots, isGguf } from './model-scan.js';
import * as appFrame from './orb-frame.js';
import * as appIcons from './app-icons.js';
import { startKeyWatch, stopKeyWatch } from './key-watch.js';
import { createAgentBrowser, browserTools } from './agent-browser.js';
import { createMusic, scanFolder } from './music.js';
import { TelegramBot, pairingCode } from './telegram.js';
import { createRemoteControl, APPROVE_MS } from './remote-control.js';
import { windowsInput, macInput } from './remote-input.js';
import { createControlOverlay } from './control-overlay.js';
import { createListenGlow } from './listen-glow.js';
import { createCodeUpdates, healthyCode } from './code-update.js';
import { createRest } from '../shared/rest.js';
import * as mouseControl from './mouse-control.js';
import * as screenControl from './screen-control.js';
import { spotOf } from '../shared/voice-mouse.js';
import { createVoiceBrowser } from './voice-browser.js';
import { answerLocal } from './local-files.js';
import { research, saveNew, REPORT_FOLDER } from './research.js';
import { webSearch, readWebpage } from './web.js';
import { describeSettings, settingPatch, hideSecrets, findModel, describeModels } from './self-settings.js';
import * as macControl from './mac-control.js';
import { TOOLS, fileSystemRoots } from './tools.js';
import { applyEvent } from '../shared/events.js';
import { stepTitle } from '../shared/steps.js';
import { findIntent, MAIN_CONTROLS } from '../shared/intents.js';
import { asksOnline } from '../shared/online-ask.js';
import { createDaily } from './daily.js';
import { LITE, LITE_DEFAULTS } from './flavor.js';
import { createPcLoad } from './pc-load.js';
import { compactBounds, expandedBounds, resizedBounds, keepInside, sizeFor } from '../shared/lite-window.js';
import { buildFunctions, buildSystemPrompt, withDocumentContext, withConversationRecall, wantsRecall, isFactualQuestion, thinkingFor, createLoopGuard } from './agent.js';
import { tidyGuide } from './file-tidy.js';
import { currentPlan, nextRound, roundMark, endNote } from './plan-runner.js';
import { raceAbort } from './abort-race.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..', '..');
const RENDERER_DIR = path.join(APP_ROOT, 'src', 'renderer');
const SHARED_DIR = path.join(APP_ROOT, 'src', 'shared');
const THREE_BUILD = path.join(APP_ROOT, 'node_modules', 'three', 'build');
// The orb's few Three.js add-ons are vendored (installers drop node_modules
// "examples" folders); test/orb.test.js keeps them in step with three.
const THREE_ADDONS = path.join(APP_ROOT, 'src', 'vendor', 'three-addons');
// Hand tracking for Interact's gestures: MediaPipe's vision bundle and the one
// WebAssembly build Chromium needs (with SIMD; the others aren't packaged).
const MEDIAPIPE = path.join(APP_ROOT, 'node_modules', '@mediapipe', 'tasks-vision');
const MEDIAPIPE_FILES = new Set(['vision_bundle.mjs', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm']);
const VENDOR = {
  'marked.js': path.join(APP_ROOT, 'node_modules', 'marked', 'lib', 'marked.esm.js'),
  'purify.js': path.join(APP_ROOT, 'node_modules', 'dompurify', 'dist', 'purify.es.mjs'),
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'scorpion', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// Portable mode: a "scorpion-data" folder holds everything (models, chats,
// memory), so Scorpion can run from a USB stick and leave nothing on the
// computer. SCORPION_DATA_DIR overrides it (used for testing).
// The app used to be called Kenzo; its data folders are picked up and moved
// over once, so chats, memory, settings and models survive the rename.
const exeDir = path.dirname(process.execPath);
const portableDir = portableCandidates().find((d) => fs.existsSync(d));

// Where a portable data folder can be: next to Scorpion.exe or one folder up
// (the USB layout keeps the Windows app in its own folder beside the shared
// data). On a Mac, next to Scorpion.app or one folder up; and when Scorpion
// runs from a disk image opened from a USB stick, at the root of the stick.
function portableCandidates() {
  const dirs = [path.join(exeDir, 'scorpion-data'), path.join(exeDir, 'kenzo-data'), path.join(exeDir, '..', 'scorpion-data')];
  if (process.platform === 'darwin') {
    const bundleParent = path.resolve(exeDir, '../../..');
    dirs.push(path.join(bundleParent, 'scorpion-data'), path.join(bundleParent, '..', 'scorpion-data'));
    // Only when running from a disk image, never from Applications.
    if (exeDir.startsWith('/Volumes/')) {
      let volumes = [];
      try { volumes = fs.readdirSync('/Volumes'); } catch { /* no volumes */ }
      for (const v of volumes) dirs.push(path.join('/Volumes', v, 'scorpion-data'));
    }
  }
  return dirs;
}
if (process.env.SCORPION_DATA_DIR) app.setPath('userData', path.resolve(process.env.SCORPION_DATA_DIR));
else if (app.isPackaged && portableDir) {
  app.setPath('userData', portableDir);
  // Chromium caches also go in the portable folder instead of AppData.
  app.setPath('sessionData', path.join(portableDir, 'session'));
} else {
  store.migrateFromKenzo(app.getPath('userData'), path.join(app.getPath('appData'), 'Kenzo'));
}

// Scorpion OS's session: Scorpion's windows go through XWayland (X11), where
// they can be placed and kept on top (the rail).
if (process.platform === 'linux' && process.env.XDG_SESSION_DESKTOP === 'scorpion') app.commandLine.appendSwitch('ozone-platform', 'x11');
// Without a graphics card (a virtual machine), WebGL falls back to Chromium's
// software renderer, so the orb still draws (slower).
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-unsafe-swiftshader');

// A second start (a shortcut like scorpion --orb or --osd) only hands its
// arguments to the running Scorpion and quits: it must not start anything
// (on Scorpion OS its shell API would take over the host's connection file).
// The hand-over is done when the lock call returns; on Linux app.quit() at
// this point leaves the process waiting forever, so it simply exits.
const primary = app.requestSingleInstanceLock();
if (!primary) process.exit(0);
// Covered by other windows, Scorpion still counts as on screen, so hand
// tracking (which replaces the mouse) keeps running; only minimized pauses it.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

let win = null;
let tray = null;
let quitting = false;
let lastSpeechFile = null; // the audio file made last in Settings (voicecopy:open)
let leaving = false; // before-quit has begun (the windows hiding then isn't "away")
const startHidden = process.argv.includes('--hidden');
// Started at sign-in to open the orb (Settings → General → When I sign in).
const startOrb = process.argv.includes('--orb');

// What Scorpion does when you sign in: nothing, start in the tray, or open the orb.
const LOGIN_ARGS = { tray: ['--hidden'], orb: ['--orb'] };
function loginStart() {
  for (const [mode, args] of Object.entries(LOGIN_ARGS)) if (app.getLoginItemSettings({ args }).openAtLogin) return mode;
  return 'off';
}
function setLoginStart(mode) {
  const current = loginStart();
  if (current !== 'off' && current !== mode) app.setLoginItemSettings({ openAtLogin: false, args: LOGIN_ARGS[current] });
  if (LOGIN_ARGS[mode]) app.setLoginItemSettings({ openAtLogin: true, args: LOGIN_ARGS[mode] });
  return loginStart();
}
// Started by Windows at sign-in as this account's desktop (Settings → Desktop).
// --shell: Scorpion is the desktop (Windows' Winlogon shell, or Scorpion OS's session).
const shellLaunch = process.argv.includes('--shell') && (process.platform === 'win32' || process.platform === 'linux');
// Scorpion OS's session: a normal desktop, with Scorpion as its assistant (the orb in the corner) rather than the screen itself.
const OS_DESKTOP = shellLaunch && process.platform === 'linux' && process.env.XDG_SESSION_DESKTOP === 'scorpion';
// A fresh account names no Downloads or Documents folder, so both came out as Home: each gets its own.
if (OS_DESKTOP) for (const [name, folder] of [['downloads', 'Downloads'], ['documents', 'Documents']]) {
  if (app.getPath(name) !== app.getPath('home')) continue;
  const own = path.join(app.getPath('home'), folder);
  fs.mkdirSync(own, { recursive: true });
  app.setPath(name, own);
}
const running = new Map(); // threadId -> AbortController
let lastModelUse = Date.now(); // when the chat model last answered or loaded (for the idle unload)
// The chats being answered right now, as they are in memory: the answer so far is not in the saved file yet, so opening such a chat
// again (after Home or another chat) must read this one, or the answer would seem to vanish.
const liveThreads = new Map();
const approvals = new Map(); // approval id -> resolve(true, false, 'always', 'chat' or 'unrestricted')
const approvalThreads = new Map(); // approval id -> the chat it was asked in

// The on-screen display (Scorpion OS's shell host shows it): a level just changed.
async function showOsd(kind = 'volume') {
  if (process.platform !== 'linux' || !winctl.levelOf) return;
  const level = await winctl.levelOf(kind === 'brightness' ? 'brightness' : 'volume').catch(() => null);
  if (level) send('shell:osd', { kind: kind === 'brightness' ? 'brightness' : 'volume', ...level });
}

// Every IPC handler by channel (registered with h): the native shell host
// calls the shell's own ones over shell-api.js.
const handlers = {};

function send(channel, payload) {
  shellEvent(channel, payload); // the native shell host's pages (only the shell's own events)
  // Scorpion OS: a theme changed any other way (a voice request, say) reaches the window frames too.
  if (channel === 'settings:changed' && desktop.hosted()) { try { applyOsFrames(payload); } catch (err) { console.error('window frames:', err.message); } }
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  if (PAGE_EVENTS.test(channel)) for (const w of pageWins.values()) w.webContents.send(channel, payload);
  // The taskbar follows the theme too.
  if (channel === 'settings:changed') for (const w of BrowserWindow.getAllWindows()) if (w !== win && !w.isDestroyed()) w.webContents.send(channel, payload);
}

function serveApp() {
  protocol.handle('scorpion', (request) => {
    const { pathname } = new URL(request.url);
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
    let file;
    if (rel.startsWith('library/thumb/')) {
      const thumb = library.thumbPath(rel.slice('library/thumb/'.length));
      return thumb && fs.existsSync(thumb) ? net.fetch(pathToFileURL(thumb).toString()) : new Response('Not found', { status: 404 });
    }
    if (rel.startsWith('media/')) return serveMedia(request, rel.split('/')[1]);
    if (rel.startsWith('mods/') && rel.endsWith('.js')) { // a mod's renderer.js (mods.js)
      const code = mods?.script(rel.slice('mods/'.length, -'.js'.length));
      return code ? new Response(code, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' } }) : new Response('Not found', { status: 404 });
    }
    if (rel.startsWith('vendor/three/')) {
      // Three.js is a set of ES modules: its build, plus the add-ons the orb uses.
      const sub = rel.slice('vendor/three/'.length);
      const build = /^build\/(three\.(module|core)\.js)$/.exec(sub);
      const addon = /^examples\/jsm\/((controls|postprocessing|shaders)\/\w+\.js)$/.exec(sub);
      file = build ? path.join(THREE_BUILD, build[1]) : addon ? path.join(THREE_ADDONS, addon[1]) : null;
    } else if (rel.startsWith('vendor/mediapipe/')) {
      const sub = rel.slice('vendor/mediapipe/'.length);
      file = MEDIAPIPE_FILES.has(sub) ? path.join(MEDIAPIPE, sub) : null;
    } else if (rel.startsWith('vendor/')) file = VENDOR[rel.slice('vendor/'.length)];
    else if (rel === `gestures/${gestures.MODEL_FILE}`) {
      file = gestures.modelPath();
      if (file && !fs.existsSync(file)) file = null;
    }
    else if (rel.startsWith('shared/')) {
      file = path.join(SHARED_DIR, rel.slice('shared/'.length));
      if (path.relative(SHARED_DIR, file).startsWith('..')) file = null;
    } else {
      file = path.join(RENDERER_DIR, rel);
      if (path.relative(RENDERER_DIR, file).startsWith('..')) file = null;
    }
    if (!file) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

// Glass sidebar: Windows 11 acrylic or macOS vibrancy shows the desktop through
// the window, blurred. Other systems (and "off") get an in-app frosted look.
function nativeGlassSupported() {
  if (process.platform === 'darwin') return true;
  if (process.platform !== 'win32') return false;
  return Number(os.release().split('.')[2] || 0) >= 22000; // Windows 11
}

function glassMode() {
  if (['native', 'css', 'off'].includes(process.env.SCORPION_GLASS)) return process.env.SCORPION_GLASS; // testing
  const pref = store.getSettings().glass;
  if (LITE || pref === 'off') return 'off'; // Scorpion Voice: the orb floats by itself, no glass behind it
  return nativeGlassSupported() ? 'native' : 'css';
}

function applyGlass() {
  if (!win || win.isDestroyed()) return;
  if (LITE) { win.setBackgroundMaterial?.('none'); win.setBackgroundColor('#00000000'); return; }
  const native = glassMode() === 'native';
  if (process.platform === 'win32') {
    win.setBackgroundMaterial?.(native ? 'acrylic' : 'none');
    win.setBackgroundColor(native ? '#00000000' : themeBg());
  } else if (process.platform === 'darwin') {
    win.setVibrancy(native ? 'sidebar' : null);
    win.setBackgroundColor(native ? '#00000000' : themeBg());
  }
}

const pcLoad = createPcLoad(); // Home's "This computer" panel
// Window background per theme, so nothing flashes before the page paints.
const THEME_BG = { control: '#04181a', launchpad: '#080c16', horizon: '#15102a', canvas: '#0b0e1c', classic: '#0e0d0b', hellfire: '#0f0807', bloodmoon: '#0d0709', smoke: '#101214', molten: '#100c08', bone: '#f3eee3', clean: '#ffffff' };
const themeBg = () => THEME_BG[store.getSettings().theme] || THEME_BG.classic;

// Scorpion Voice: the window stays hidden until the page has turned itself into the small orb (lite:ready), so the whole Scorpion screen never
// shows for a moment at launch (it did on a Mac); a few seconds is the most it waits.
let liteShow = () => {};
let appWindows = null; // Scorpion OS: folder windows (app-windows.js)
const AI_APP = 'scorpion-orb'; // Scorpion AI's entry on the desktop, in Start and on the tail (the id older pins have)
const CONTACTS_APP = 'scorpion-contacts'; // the built-in Contacts app's entry in Start and on the tail
const ownIcon = (kind) => `data:image/svg+xml;base64,${Buffer.from(kind === 'orb' ? ORB_ICON : kind === 'contacts' ? contactsSvg() : folderSvg()).toString('base64')}`;
// Scorpion OS always starts on the desktop, just installed too (the welcome waits until Scorpion is first opened); only a set lock shows Scorpion's window.
const startsOnDesktop = () => OS_DESKTOP && !lock.lockEnabled();
// Scorpion OS: while Scorpion's window (the orb) is in use, the shell's tail and tray sit behind it rather than over it.
function sayBehind() {
  const ours = [win, ...(appWindows?.all() || [])];
  send('shell:behind', ours.some((w) => w && !w.isDestroyed() && w.isVisible() && !w.isMinimized() && w.isFocused()));
}

// Scorpion OS: Scorpion's own windows reopen at the size and place you last left
// them (store winBounds), unless "Open apps full screen" is on. Bounds are clamped
// to a visible work area so a window never opens off-screen or larger than the screen.
function clampBounds(b) {
  if (!b || typeof b !== 'object') return null;
  const { x, y, width, height } = b;
  if (![x, y, width, height].every(Number.isFinite) || width < 200 || height < 150) return null;
  const area = screen.getDisplayMatching({ x, y, width, height }).workArea;
  const w = Math.min(width, area.width);
  const h = Math.min(height, area.height);
  return {
    x: Math.round(Math.min(Math.max(x, area.x), area.x + area.width - w)),
    y: Math.round(Math.min(Math.max(y, area.y), area.y + area.height - h)),
    width: Math.round(w), height: Math.round(h),
  };
}
const savedWinBounds = (key) => (store.getSettings().appsFull === false ? clampBounds(store.getSettings().winBounds?.[key]) : null);
function rememberWinBounds(w, key) {
  let t = 0;
  const save = () => {
    if (!w || w.isDestroyed() || w.isMinimized() || w.isMaximized() || w.isFullScreen()) return;
    store.updateSettings({ winBounds: { ...(store.getSettings().winBounds || {}), [key]: w.getBounds() } });
  };
  const queue = () => { clearTimeout(t); t = setTimeout(save, 600); };
  w.on('resize', queue);
  w.on('move', queue);
  w.on('close', () => { clearTimeout(t); save(); });
}

function createWindow() {
  const native = glassMode() === 'native';
  const saved = (OS_DESKTOP && !LITE) ? savedWinBounds('ai') : null;
  navReady = false;
  // On Scorpion OS it opens windowed at this size the first time, then reopens at the size you last left it (savedWinBounds('ai')); "Open apps full screen" (Settings) brings back filling the screen.
  const room = OS_DESKTOP ? screen.getPrimaryDisplay().workAreaSize : null;
  win = new BrowserWindow({
    width: saved?.width ?? (room ? Math.round(room.width * 0.72) : 1280),
    height: saved?.height ?? (room ? Math.round(room.height * 0.78) : 840),
    ...(saved ? { x: saved.x, y: saved.y } : {}),
    // Small enough to sit beside other windows (the sidebar tucks away when narrow: app.js).
    minWidth: 480,
    minHeight: 360,
    title: OS_DESKTOP ? 'Scorpion AI' : 'Scorpion',
    show: false,
    backgroundColor: native ? '#00000000' : themeBg(),
    ...(native && process.platform === 'win32' ? { backgroundMaterial: 'acrylic' } : {}),
    ...(native && process.platform === 'darwin' ? { vibrancy: 'sidebar', visualEffectState: 'active' } : {}),
    autoHideMenuBar: true,
    icon: path.join(APP_ROOT, 'resources', LITE ? 'icon-voice.png' : 'icon.png'), // Scorpion Voice has its own logo (the blue orb)
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    // Scorpion Voice (lite): a small orb in the corner of the screen, above other windows; Settings opens it up (lite:window).
    ...(LITE ? { ...compactBounds(screen.getPrimaryDisplay().workArea, sizeFor(store.getSettings().orbSize)), minWidth: 0, minHeight: 0, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, backgroundColor: '#00000000', backgroundMaterial: 'none', vibrancy: undefined } : {}),
  });
  // Scorpion is offline: never navigate the app window anywhere else; open
  // external links (e.g. in rendered Markdown) in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openLink(url); // Scorpion's own browser
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('scorpion://')) e.preventDefault();
  });
  win.webContents.on('did-start-loading', () => { navReady = false; orbFloat?.report({ on: false }); appFrame.setPanel(null).catch(() => {}); });
  // Right-click on text (the chat box, a message, a field): copy, paste, spelling.
  // Places with their own menu (taskbar, desktop, apps) stop the event first.
  win.webContents.on('context-menu', (_e, params) => {
    const wc = win.webContents;
    const template = textMenuTemplate(params, {
      openLink: (url) => { openLink(url); },
      copyText: (t) => clipboard.writeText(t),
      replaceWord: (w) => wc.replaceMisspelling(w),
      addWord: (w) => wc.session.addWordToSpellCheckerDictionary(w),
    });
    if (template.length) Menu.buildFromTemplate(template).popup({ window: win });
  });
  let lastEsc = 0;
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { e.preventDefault(); setFullMode(!fullMode); return; }
    if (input.key !== 'Escape' || !fullMode) return;
    if (input.control) { e.preventDefault(); setFullMode(false); return; }
    const now = Date.now();
    if (now - lastEsc < 450) { lastEsc = 0; setFullMode(false); } else lastEsc = now;
  });
  // The window manager can end full screen itself (Scorpion OS, when another
  // window takes focus): then full mode is over too.
  win.on('leave-full-screen', () => { if (fullMode) setFullMode(false); });
  win.on('focus', () => {
    if (!fullMode) return;
    win.setAlwaysOnTop(true, 'screen-saver');
    if (appFrame.framed()) appFrame.raise().catch(() => {});
    desktop.raiseTaskbar();
  });
  // Another app in use: Scorpion stops pinning itself on top, so that app can
  // come in front (keeping it on top regardless made the two fight: flicker).
  win.on('blur', () => { if (fullMode) win.setAlwaysOnTop(false); });
  // Minimized or in the tray: Scorpion's rail floats on the Windows desktop.
  const away = (on) => { if (!LITE) desktop.setAway(on && !leaving); }; // Scorpion Voice never floats a taskbar rail
  win.on('minimize', () => away(true));
  win.on('hide', () => away(true));
  win.on('restore', () => away(false));
  win.on('show', () => away(false));
  for (const e of ['minimize', 'hide', 'restore', 'show']) win.on(e, () => { if (e === 'restore' || e === 'show') { floatDismissed = false; wasOpened = true; } floatSync(); });
  win.on('focus', () => floatSync()); // Scorpion OS: the desktop in use, or an app
  win.on('blur', () => floatSync());
  win.on('closed', () => orbFloat?.stop()); // a small orb left behind would keep Scorpion running
  if (OS_DESKTOP) for (const e of ['show', 'hide', 'minimize', 'restore', 'focus', 'blur', 'closed']) win.on(e, sayBehind);
  if (OS_DESKTOP && !LITE) rememberWinBounds(win, 'ai'); // reopen at the size you last left it
  win.on('closed', () => orbPet?.stop());
  if (OS_DESKTOP) win.on('page-title-updated', (e) => e.preventDefault()); // Scorpion AI, whatever page it shows
  win.loadURL('scorpion://app/index.html');
  if (LITE && !startHidden && !process.env.SCORPION_SCREENSHOT) {
    let shown = false;
    const w = win;
    liteShow = () => { if (shown || w.isDestroyed()) return; shown = true; w.show(); };
    w.once('ready-to-show', () => setTimeout(liteShow, 4000));
  } else if (startsOnDesktop()) {
    // Scorpion OS starts on the desktop: the window opens when asked for (the first start and a set lock still show it).
  } else if (!startHidden || process.env.SCORPION_SCREENSHOT) win.once('ready-to-show', () => win.show());
  else away(true);

  // With scheduled agents on, closing the window keeps Scorpion running in the tray.
  win.on('close', (e) => {
    // Scorpion Voice: closing the small orb hides it in the tray (Quit is in the tray's menu).
    // Opened up for Settings, closing it goes back to the orb.
    if (LITE && !quitting && !leaving) { e.preventDefault(); if (win.isResizable()) send('lite:back'); else { win.hide(); ensureTray(); } return; }
    // As the Windows desktop, closing Scorpion's window only hides it (the
    // taskbar's Scorpion button brings it back).
    // On Scorpion OS too: the shell and the schedules live as long as this window does.
    if (!quitting && (desktop.shellMode() === 'shell' || OS_DESKTOP)) { e.preventDefault(); win.hide(); return; }
    if (quitting || !keepsRunning()) return;
    e.preventDefault();
    win.hide();
    ensureTray();
  });

  // Smoke test: SCORPION_SCREENSHOT=out.png [SCORPION_VIEW=models] npm start
  if (process.env.SCORPION_SCREENSHOT) {
    win.webContents.on('console-message', (e) => console.log(`[renderer] ${e.message}`));
    win.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 1500)); // let the app finish opening its first chat
      if (process.env.SCORPION_VIEW) await win.webContents.executeJavaScript(`document.querySelector('[data-view="${process.env.SCORPION_VIEW}"]')?.click()`);
      await new Promise((r) => setTimeout(r, Number(process.env.SCORPION_SCREENSHOT_DELAY) || 2500));
      fs.writeFileSync(process.env.SCORPION_SCREENSHOT, (await win.webContents.capturePage()).toPNG());
      app.quit();
    });
  }
}

// Full mode: Scorpion fills the screen over every other window, with no title
// bar or window buttons. Ctrl+Esc, or Esc twice, leaves it; F11 comes back.
// Apps opened inside the orb stay above it (orb-frame.js); an app brought to
// the front opens the orb so it lands inside it.
let fullMode = false;
let fullWatch = 0;
function setFullMode(on) {
  if (!win || win.isDestroyed() || LITE) return false; // Scorpion Voice is a small orb: it never goes full screen
  fullMode = Boolean(on);
  if (fullMode) { if (!win.isVisible()) win.show(); if (win.isMinimized()) win.restore(); }
  win.setFullScreen(fullMode);
  win.setAlwaysOnTop(fullMode && win.isFocused(), 'screen-saver');
  if (fullMode) win.focus();
  desktop.raiseTaskbar();
  sendTaskbarInset();
  // The exit keys, wherever the keyboard is (key-watch.js); Ctrl+Esc then
  // doesn't open the Start menu.
  // Windows' keyboard hook; on Scorpion OS the session's own keys do this (labwc rc.xml).
  if (fullMode && process.platform === 'win32') startKeyWatch(() => setFullMode(false)); else stopKeyWatch();
  clearInterval(fullWatch);
  let beat = 0;
  fullWatch = fullMode && process.platform === 'win32' ? setInterval(() => { if (currentPerf() !== 'light' || beat++ % 2) pullAppsIntoOrb(); }, 1000) : 0;
  send('fullmode:changed', fullMode);
  return fullMode;
}
// Full mode's desktop background (Settings → General → Full screen): the
// picture on the Windows desktop, or one of the user's own, shrunk to the
// screen and sent to the page as a data URL (kept while the file is unchanged).
let wallCache = { key: '', url: null };
function systemWallpaper() {
  if (process.platform !== 'win32') return Promise.resolve(null);
  // Windows keeps a copy of the current picture (slideshows and Spotlight included).
  const copy = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
  if (fs.existsSync(copy)) return Promise.resolve(copy);
  return new Promise((resolve) => {
    execFileCb('reg', ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'], { windowsHide: true, timeout: 5000 }, (err, out) => {
      const m = !err && /WallPaper\s+REG_SZ\s+(.+)/i.exec(String(out));
      resolve(m ? m[1].trim() : null);
    });
  });
}
// A picture shrunk for the page, kept while its file is unchanged.
async function pictureUrl(file) {
  if (!file || !fs.existsSync(file)) return null;
  const st = fs.statSync(file);
  const key = `${file}|${st.mtimeMs}|${st.size}`;
  if (wallCache.key === key) return wallCache.url;
  const img = nativeImage.createFromBuffer(await fs.promises.readFile(file));
  if (img.isEmpty()) return null;
  const want = Math.round(screen.getPrimaryDisplay().size.width * 1.5);
  const fit = img.getSize().width > want ? img.resize({ width: want, quality: 'good' }) : img;
  wallCache = { key, url: `data:image/jpeg;base64,${fit.toJPEG(84).toString('base64')}` };
  return wallCache.url;
}
// The desktop's background: on Windows the picture Windows shows; on
// Scorpion OS the one chosen in Scorpion (or none: the theme's colours).
const desktopBackground = async () => pictureUrl(process.platform === 'win32' ? await systemWallpaper() : store.getSettings().background);
async function desktopWallpaper() {
  const pick = store.getSettings().fullWallpaper ?? 'system';
  if (pick === 'none' || pick === 'theme') return null;
  if (pick === 'system') return desktopBackground();
  return pictureUrl(pick);
}

// The desktop background (Settings → Windows and taskbar, or right-click the
// taskbar → Desktop background): pictures added to Scorpion's own list, one
// of them set as the desktop's background. Small pictures of them for the
// list are made once per file.
const thumbs = new Map(); // path|mtime → data URL
async function backgroundList() {
  const s = store.getSettings();
  const list = [];
  for (const file of s.backgrounds || []) {
    let thumb = null;
    try {
      const key = `${file}|${fs.statSync(file).mtimeMs}`;
      thumb = thumbs.get(key);
      if (!thumb) {
        const img = nativeImage.createFromBuffer(await fs.promises.readFile(file));
        if (!img.isEmpty()) thumbs.set(key, thumb = `data:image/jpeg;base64,${img.resize({ width: 240, quality: 'good' }).toJPEG(78).toString('base64')}`);
      }
    } catch { /* moved or gone: listed without a picture */ }
    list.push({ path: file, name: path.basename(file).replace(/\.[^.]+$/, ''), thumb, current: file === s.background, missing: !fs.existsSync(file) });
  }
  return list;
}
async function addBackgrounds() {
  const r = await dialog.showOpenDialog(win && !win.isDestroyed() && win.isVisible() ? win : undefined, { title: 'Add pictures for the desktop background', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }] });
  if (r.canceled || !r.filePaths.length) return backgroundList();
  const have = store.getSettings().backgrounds || [];
  const added = r.filePaths.filter((p) => !have.includes(p));
  store.updateSettings({ backgrounds: [...have, ...added] });
  // The first one added becomes the background straight away.
  if (added[0]) await setBackground(added[0]).catch((err) => console.error('desktop background:', err.message));
  send('settings:changed', store.getSettings());
  return backgroundList();
}
async function setBackground(file) {
  if (!file || !fs.existsSync(file)) throw new Error('That picture is no longer there.');
  await winctl.setDesktopBackground(file);
  const have = store.getSettings().backgrounds || [];
  store.updateSettings({ background: file, backgrounds: have.includes(file) ? have : [...have, file] });
  wallCache = { key: '', url: null }; // full mode and Scorpion OS's desktop show the new one
  send('settings:changed', store.getSettings());
  return backgroundList();
}
// The next picture in the list.
function nextBackground() {
  const s = store.getSettings();
  const list = (s.backgrounds || []).filter((p) => fs.existsSync(p));
  if (!list.length) return addBackgrounds();
  return setBackground(list[(list.indexOf(s.background) + 1) % list.length]);
}
// The Desktop background menu (the taskbar's right-click menu, and Scorpion OS's desktop).
function backgroundMenu(item) {
  const s = store.getSettings();
  const list = (s.backgrounds || []).filter((p) => fs.existsSync(p));
  return [
    ...list.map((p) => ({ label: path.basename(p).replace(/\.[^.]+$/, ''), type: 'radio', checked: p === s.background, click: () => setBackground(p).catch((err) => console.error('desktop background:', err.message)) })),
    ...(list.length ? [{ type: 'separator' }] : []),
    ...(list.length > 1 ? [item('Next background', () => nextBackground())] : []),
    item('Add pictures…', () => addBackgrounds()),
    item('Desktop background settings…', () => showView('settings', { section: 'layout' })),
  ];
}

// In full mode Scorpion's screens stop short of its taskbar (which stays on
// top): above the bar, or left of the edge rail.
// On Scorpion OS Scorpion's window always stops at the rail (labwc doesn't shrink it).
// (Screen pixels from the shell; the page is zoomed, so its own pixels are smaller.)
const taskbarInset = () => {
  if (!((fullMode || process.platform === 'linux') && desktop.shellMode())) return { top: 0, right: 0, bottom: 0, left: 0 };
  const z = currentZoom();
  return Object.fromEntries(Object.entries(desktop.taskbarInsets()).map(([edge, px]) => [edge, Math.round(px / z)]));
};
function sendTaskbarInset() { send('layout:taskbar', taskbarInset()); }

// Full mode covers everything, so an app the user brings to the front (from
// Apps, Files, a voice request…) opens the orb and is framed inside it.
let pulling = false;
let pendingFrame = null; // the app to put inside the orb once its panel exists
async function pullAppsIntoOrb() {
  if (LITE || pulling || !fullMode || appFrame.hasPanel()) return;
  if (win?.isMinimized()) return; // out of the way: apps stay normal windows
  pulling = true;
  try {
    const fg = await appFrame.foregroundApp();
    // Open the orb behind the app (no focus taken), then frame that app
    // as soon as the orb's panel is there.
    if (fg && navReady) { pendingFrame = fg.hwnd; send('nav:view', { view: 'orb' }); }
  } catch { /* next time */ } finally { pulling = false; }
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  floatSync(); // the floating voice ends before Scorpion is told which screen to open
}

// The floating voice (orb-float.js): on while Scorpion is minimized or in the tray. As the desktop of Scorpion OS it cannot be
// minimized: there it is on while apps are open and one of them is in use.
let orbFloat = null;
let floatDismissed = false; // hidden with its ✕: until Scorpion was opened again
let wasOpened = false; // Scorpion OS: its window was on the screen since signing in
let appsOpen = false;
let installing = false; // Scorpion OS's installer is open
function floatSync({ again = false } = {}) {
  if (!orbFloat || !navReady || !win || win.isDestroyed()) return;
  // On Scorpion OS's desktop Scorpion AI is an app like the others: it covers nothing, and is away once it was opened and then put away.
  const covers = !OS_DESKTOP && process.platform === 'linux' && desktop.shellMode() === 'shell';
  const hidden = win.isMinimized() || !win.isVisible();
  const on = floatWanted({ lite: LITE, enabled: store.getSettings().orbFloat !== false, leaving: leaving || quitting, dismissed: floatDismissed, hidden: hidden && (!OS_DESKTOP || wasOpened), covers, appsOpen, focused: win.isFocused() });
  // A hidden window is slowed down to one beat a second: too slow to listen and talk. (As the desktop it never is: shell.js.)
  if (desktop.shellMode() !== 'shell') win.webContents.setBackgroundThrottling(!on);
  orbFloat.set(on, { hidden, again });
}

// Brings Scorpion forward on one of its screens (the taskbar's buttons, folders
// opened while Scorpion is the desktop).
// Until the page says it is ready (after the lock screen), the request waits.
let navReady = false;
let pendingNav = null;
// A folder: its own window on Scorpion OS; elsewhere Scorpion's Files screen.
// A picture for the person's account, cut to a square.
async function pickFace() {
  const on = BrowserWindow.getFocusedWindow();
  const r = await dialog.showOpenDialog(...(on ? [on] : []), { title: 'Choose your picture', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const img = nativeImage.createFromBuffer(await fs.promises.readFile(r.filePaths[0]));
  if (img.isEmpty()) throw new Error("That picture can't be opened.");
  const { width, height } = img.getSize();
  const side = Math.min(width, height);
  return img.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side }).resize({ width: 256, height: 256, quality: 'best' }).toPNG();
}
// A file to send over Bluetooth (Settings → Devices): its path, or null if the person closed the picker.
async function pickFile() {
  const on = BrowserWindow.getFocusedWindow();
  const r = await dialog.showOpenDialog(...(on ? [on] : []), { title: 'Choose a file to send', properties: ['openFile'] });
  return r.canceled ? null : (r.filePaths[0] || null);
}

// A VPN file to import on the Network page (OpenVPN .ovpn or WireGuard .conf).
async function pickVpn() {
  const on = BrowserWindow.getFocusedWindow();
  const r = await dialog.showOpenDialog(...(on ? [on] : []), { title: 'Import a VPN', properties: ['openFile'], filters: [{ name: 'VPN files', extensions: ['ovpn', 'conf', 'config', 'wg'] }] });
  return r.canceled ? null : r.filePaths[0] || null;
}
function showFolder(dir, { select, fresh } = {}) {
  if (!appWindows || lock.isLocked()) { showView('files', { dir, select }); return dir; }
  appWindows.openFolder(dir, { fresh });
  return dir;
}

// The built-in Contacts app (contacts.html): its own window, like a folder's.
function showContacts() {
  if (!appWindows || lock.isLocked()) return false;
  appWindows.openContacts();
  return true;
}

// Scorpion OS: Settings, Library, Apps, Files and Security tools each have a
// window of their own, as apps do. They hear only progress and "changed" news;
// chat, voice and approvals stay with the main window.
const pageWins = new Map();
const PAGE_EVENTS = /^(model:(status|download)|models:scan|docs:progress|(threads|schedules|memory|files|perf):changed|shell:drives|library:\w+|(voice|gestures|faces|insights):download|voicecopy:progress|(app|sys):updates|(telegram|rc):status)$/;
function openPage(key, msg) {
  // The side menu's window is the Desktop tab, with the side menu's own options at its top (an inner page).
  if (key === 'sidemenu' && msg.view === 'sidemenu') msg = { view: 'settings', section: 'desktop' };
  const open = pageWins.get(key);
  if (open) {
    if (open.isMinimized()) open.restore();
    open.show();
    open.focus();
    open.webContents.send('nav:view', msg);
    return;
  }
  const room = screen.getPrimaryDisplay().workAreaSize;
  const page = new BrowserWindow({
    width: Math.round(room.width * 0.68), height: Math.round(room.height * 0.76), minWidth: 480, minHeight: 360,
    title: PAGE_TITLES[key], backgroundColor: themeBg(), autoHideMenuBar: true,
    icon: path.join(APP_ROOT, 'resources', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, '..', 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, nodeIntegrationInSubFrames: key === 'sidemenu' },
  });
  pageWins.set(key, page);
  page.on('closed', () => pageWins.delete(key));
  page.on('page-title-updated', (e) => e.preventDefault());
  page.webContents.setWindowOpenHandler(({ url }) => { openLink(url); return { action: 'deny' }; });
  page.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('scorpion://')) e.preventDefault(); });
  page.webContents.on('context-menu', (_e, params) => {
    const wc = page.webContents;
    const template = textMenuTemplate(params, { openLink: (url) => { openLink(url); }, copyText: (t) => clipboard.writeText(t), replaceWord: (w) => wc.replaceMisspelling(w), addWord: (w) => wc.session.addWordToSpellCheckerDictionary(w) });
    if (template.length) Menu.buildFromTemplate(template).popup({ window: page });
  });
  page.loadURL(`scorpion://app/index.html?page=${key}&nav=${encodeURIComponent(JSON.stringify(msg))}`);
}

function showView(view, detail) {
  if (view === 'ai') { showWindow(); return; } // Scorpion AI, as it was left
  const page = OS_DESKTOP && pageOf(view, detail?.section);
  if (page && !lock.isLocked()) { openPage(page, { view, ...detail }); return; }
  showWindow();
  const msg = { view, ...detail };
  if (navReady) send('nav:view', msg); else pendingNav = msg;
}

// ---- PC events for the orb: battery, downloads, schedules, check-ins ----
// Only while the orb is open (it asks with pc:events).
let pcWatch = null;
function pcEvent(kind, text, level = 'info') {
  if (pcWatch) send('pc:event', { kind, text, level, at: Date.now() });
}
function startPcEvents() {
  if (pcWatch) return;
  pcWatch = { seen: new Map(), lastBattery: null };
  const onAc = () => pcEvent('power', 'Plugged in: charging.', 'ok');
  const onBattery = () => { pcEvent('power', 'Running on battery.'); checkBattery(); };
  powerMonitor.on('on-ac', onAc);
  powerMonitor.on('on-battery', onBattery);
  pcWatch.off = () => { powerMonitor.off('on-ac', onAc); powerMonitor.off('on-battery', onBattery); };
  // On battery: say so when it runs low (20% and 10%).
  const checkBattery = async () => {
    if (!pcWatch || !powerMonitor.isOnBatteryPower()) return;
    const t = await desktop.trayStatus().catch(() => ({}));
    if (!pcWatch || typeof t.battery !== 'number') return;
    const before = pcWatch.lastBattery;
    pcWatch.lastBattery = t.battery;
    for (const mark of [20, 10]) if (before != null && before > mark && t.battery <= mark && !t.charging) pcEvent('battery', `Battery at ${t.battery}%. Plug in soon.`, 'alert');
  };
  pcWatch.timer = setInterval(checkBattery, 120_000);
  checkBattery();
  // Downloads: a new finished file in the Downloads folder (browsers rename
  // their partial file to the real name when the download completes).
  try {
    const dir = app.getPath('downloads');
    pcWatch.dl = fs.watch(dir, (type, name) => {
      if (!name || /\.(crdownload|part|partial|tmp|download|opdownload)$/i.test(name) || /^(~\$|\.)/.test(name)) return;
      const last = pcWatch?.seen.get(name) || 0;
      if (Date.now() - last < 60_000) return;
      setTimeout(() => {
        try {
          const st = fs.statSync(path.join(dir, name));
          if (!st.isFile() || !st.size || Date.now() - st.mtimeMs > 120_000 || !pcWatch) return;
          pcWatch.seen.set(name, Date.now());
          pcEvent('download', `Download finished: ${name}`, 'ok');
        } catch { /* gone again (a temporary file) */ }
      }, 1500);
    });
  } catch { /* no Downloads folder */ }
}
function stopPcEvents() {
  if (!pcWatch) return;
  pcWatch.off?.();
  clearInterval(pcWatch.timer);
  pcWatch.dl?.close();
  pcWatch = null;
}

// The tray's icon in Scorpion Voice always means the orb, also when Settings is open.
// Counting and measuring your own folders, without the model (local-files.js).
function localFiles(ask) {
  if (store.getSettings().fileAccess !== 'full') throw new Error('Scorpion may not look through your folders: turn on full file access in Settings.');
  return answerLocal(ask, { folderOf: (n) => app.getPath(n === 'computer' ? 'home' : n), open: (p) => winctl.openPath(p) });
}

function fromTray() {
  showWindow();
  if (LITE && win && !win.isDestroyed() && win.isResizable()) send('lite:back');
}

function ensureTray() {
  if (tray) return;
  const icon = nativeImage.createFromPath(path.join(APP_ROOT, 'resources', LITE ? 'icon-voice.png' : 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Scorpion — scheduled agents are running');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: LITE ? 'Show the orb' : 'Open Scorpion', click: fromTray },
    { type: 'separator' },
    { label: LITE ? 'Quit Scorpion Voice' : 'Quit Scorpion', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', fromTray);
}

function modelEnv() {
  return { resourcesPath: process.resourcesPath, appRoot: APP_ROOT, linked: store.getSettings().modelFiles || [] };
}

function scheduleView() {
  return scheduler.listSchedules().map((s) => ({ ...s, nextRunAt: scheduler.nextRunAt(s) }));
}

const parseSize = (s) => {
  const m = /([\d.]+)\s*(GB|MB)/i.exec(s || '');
  return m ? Number(m[1]) * 1024 ** (m[2].toUpperCase() === 'GB' ? 3 : 2) : 0;
};

async function state() {
  const hw = await engine.hardwareInfo().catch(() => null);
  const fit = (kind, bytes) => (kind === 'chat' ? engine.modelFit(bytes, hw) : null);
  return {
    settings: store.getSettings(),
    hardware: hw,
    speed: await speedTable().then((t) => ({ pick: t.pick?.path ?? null, rows: t.rows.map((r) => ({ path: r.path, tps: r.tps, level: r.level?.id ?? null, label: r.level?.label ?? '' })) })).catch(() => ({ pick: null, rows: [] })),
    models: models.listLocalModels(modelEnv()).map((m) => ({ ...m, fit: fit(m.kind, m.bytes), skill: models.CATALOG.find((c) => models.findInstalled(c, [m]))?.skill })),
    // Scorpion Voice shows its own lineup (models.js VOICE_LINEUP), not Scorpion's whole catalog.
    catalog: models.CATALOG.filter((c) => (LITE ? models.VOICE_LINEUP.some((v) => v.id === c.id) : !c.voiceOnly)).map((c) => ({ ...c, fit: fit(c.kind, parseSize(c.size)), ...(LITE ? { note: models.VOICE_LINEUP.find((v) => v.id === c.id).blurb, voiceLabel: models.VOICE_LINEUP.find((v) => v.id === c.id).label } : {}) })),
    threads: store.listThreads().filter((t) => !t.orb), // the orb's own conversation is not one of the chats
    documents: rag.listDocuments(),
    memories: memory.listMemories(),
    agents: agents.listAgents(),
    tools: Object.entries(TOOLS).map(([name, t]) => ({ name, access: t.access, description: t.description.split('. ')[0] })).concat([{ name: 'ask_agent', access: 'agent', description: 'Hand subtasks to other agents' }]),
    schedules: scheduleView(),
    loginStart: loginStart(),
    lite: LITE,
    sectools: SECTOOLS, // a local build only: shows the Security Lab (Decepticon)
    fullMode,
    live: process.platform === 'linux' && winctl.isLiveSession(), // Scorpion OS from the ISO or a USB stick
    taskbarInset: taskbarInset(),
    perf: currentPerf(),
    supportedDocs: rag.SUPPORTED_EXTENSIONS,
    voice: voice.voiceStatus(),
    faces: faces.faceStatus(),
    insights: insights.insightsStatus(),
    library: library.libraryStatus(),
    lock: lock.lockStatus(),
    gestures: gestures.gesturesStatus(),
    skills: skills.listSkills(),
    sources: sourcesView(),
    engine: await engine.engineInfo().catch((e) => ({ error: e.message })),
    platform: process.platform,
    pageWindows: OS_DESKTOP, // Settings, Library and the rest open in windows of their own
    scorpionOs: desktop.hosted() || OS_DESKTOP, // its own shell draws the taskbar (the tail or the rail); it connects after the page first asks, so the session says it too
    glass: glassMode(),
    nativeGlass: nativeGlassSupported(),
  };
}

// Pick sensible defaults the first time: a bundled/downloaded model is used
// automatically so a preloaded offline install works with zero clicks.
async function autoSelectModels() {
  const s = store.getSettings();
  const local = models.listLocalModels(modelEnv());
  // A model only counts if it's in Scorpion's own library (or bundled). That
  // also drops paths that pointed into other apps' folders in older versions.
  const known = (p) => p && fs.existsSync(p) && local.some((m) => m.path === p);
  // On a USB stick the saved path goes stale when the drive letter changes or
  // the stick moves between Windows and a Mac; the same file is still there.
  const sameFile = (p) => p && local.find((m) => path.basename(m.path) === p.split(/[\\/]/).pop())?.path;
  const patch = {};
  if (!known(s.chatModel) && sameFile(s.chatModel)) patch.chatModel = sameFile(s.chatModel);
  else if (!known(s.chatModel)) {
    // Pick what runs well on this machine, not just the first file found.
    const hw = await engine.hardwareInfo().catch(() => null);
    patch.chatModel = models.pickDefaultChatModel(local, (bytes) => engine.modelFit(bytes, hw))?.path ?? null;
  }
  if (!known(s.embedModel)) patch.embedModel = sameFile(s.embedModel) ?? local.find((m) => m.kind === 'embedding')?.path ?? null;
  // A workspace folder from another computer doesn't exist here.
  if (s.workspace && !fs.existsSync(s.workspace)) patch.workspace = null;
  if (Object.keys(patch).length) store.updateSettings(patch);
  // On the computer's own speed: the model that answers comfortably here (not while one is loaded and answering).
  if (!running.size) await autoPickModel().catch(() => {});
}

// Uninstall a library model. If it was in use, switch to the next best model
// that's installed (or none) so the app never points at a missing file.
async function uninstall(file, { pickNext = true } = {}) {
  const s = store.getSettings();
  if (s.chatModel === file) { await engine.unloadChatModel(); store.updateSettings({ chatModel: null }); }
  if (s.embedModel === file) store.updateSettings({ embedModel: null });
  models.uninstallModel(file);
  if (pickNext) {
    models.cleanPartialDownloads();
  await autoSelectModels();
    if (store.getSettings().chatModel && !engine.isChatReady()) loadChat().catch(() => {});
  }
  send('model:status', { loading: false, info: await engine.engineInfo() });
  return true;
}

// ---- Performance (Settings → General → Performance) ----
// 'full' is everything as designed; 'balanced' calms the orb and the checks
// that run in the background; 'light' goes further and chats with a smaller
// model that runs fast here (no model is removed). "Light on battery" makes
// it light while unplugged.
const PERF_LEVELS = ['full', 'balanced', 'light'];
function perfLevel() {
  const s = store.getSettings();
  const chosen = PERF_LEVELS.includes(s.performance) ? s.performance : 'full';
  return chosen !== 'light' && s.performanceOnBattery && powerMonitor.isOnBatteryPower() ? 'light' : chosen;
}
let perfNow = null;
const currentPerf = () => perfNow || perfLevel();
function applyPerf() {
  const level = perfLevel();
  if (level === perfNow) return level;
  perfNow = level;
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('perf:changed', level);
  applyLowCpu();
  switchModelForPerf().catch((err) => console.error(err));
  watchWindows(); // looks at the windows less often in Light
  return level;
}
// Background media work (the Library, faces) on fewer cores: the Library's
// own Low CPU switch, or Light.
let libraryLowCpu = false;
function applyLowCpu() {
  const on = libraryLowCpu || currentPerf() === 'light';
  setLowCpu(on);
  faces.setFaceThreads(on ? 1 : 0);
}

// How fast each installed chat model answers on this computer, about, and the one that
// suits it best (speed.js): from the computer's memory speed, cores and graphics card.
async function speedTable() {
  const hw = await engine.hardwareInfo().catch(() => null);
  const list = models.listLocalModels(modelEnv()).filter((m) => m.kind === 'chat')
    .map((m) => ({ path: m.path, name: m.name, bytes: m.bytes, rank: models.catalogRank(m), ...models.speedInfo(m) }));
  // Thinking counts against a model that thinks (conservative: a slow answer is worse than a less capable one).
  return { hw, ...recommend(list, hw, hw?.memGBs, { thinking: 'auto' }) };
}
const isSlowHere = async (file) => {
  try { const r = (await speedTable()).rows.find((x) => x.path === file); return Boolean(r) && r.tps != null && r.tps < 12; } catch { return false; }
};
const thinkingLevel = async (setting, { mode, spoken, text = '' }, file) => thinkingFor(setting, { mode, spoken, text, slow: file ? await isSlowHere(file) : false });
async function voiceLineupPick() {
  const hw = await engine.hardwareInfo().catch(() => null);
  const local = models.listLocalModels(modelEnv()).filter((m) => m.kind === 'chat');
  return models.pickTalkingModel(local, { lite: true, language: store.getSettings().voiceLanguage, fit: (b) => engine.modelFit(b, hw) });
}
// Scorpion picks the model for this computer's speed, until one is chosen by hand.
async function autoPickModel() {
  if (store.getSettings().modelAuto === false) return false;
  // Scorpion Voice picks from its own lineup, by this computer's speed and the voice language (models.js VOICE_LINEUP).
  const pick = LITE ? await voiceLineupPick() : (await speedTable()).pick;
  if (!pick || pick.path === store.getSettings().chatModel) return false;
  store.updateSettings({ chatModel: pick.path });
  return true;
}

// The best installed model that runs fast on this computer, when the given
// one doesn't (null: it is fast already, or nothing faster is installed).
async function fastModelFor(file) {
  const local = models.listLocalModels(modelEnv()).filter((m) => m.kind === 'chat');
  const hw = await engine.hardwareInfo().catch(() => null);
  const main = local.find((m) => m.path === file);
  if (!main || engine.modelFit(main.bytes, hw) === 'fast') return null;
  const fast = local.filter((m) => m.path !== file && engine.modelFit(m.bytes, hw) === 'fast')
    .sort((a, b) => models.catalogRank(a) - models.catalogRank(b));
  return fast[0]?.path ?? null;
}
// The model chats use: the chosen one, or in Light (also Light on battery) the fast one: Light
// runs the smaller model and loads no other. Settings warns before Light is turned on, and a
// notice says when the fast one is used (lightSwap in model:status).
async function effectiveChatModel() {
  const s = store.getSettings();
  if (!s.chatModel || currentPerf() !== 'light') return s.chatModel;
  return (await fastModelFor(s.chatModel)) || s.chatModel;
}
// A new level: the loaded model follows (not while Scorpion is answering;
// the next message switches it then).
async function switchModelForPerf() {
  if (activeSource().remote || running.size || !engine.isChatReady()) return;
  if ((await engine.engineInfo()).chatModel !== (await effectiveChatModel())) await loadChat();
}

// Frees the chat model's memory once nothing has used it for the time chosen in Settings; the next message (or dream, or voice turn)
// loads it again, as it does at start-up. Never while a chat is answering.
async function unloadIfIdle() {
  const minutes = Number(store.getSettings().idleUnloadMinutes) || 0;
  if (running.size) { lastModelUse = Date.now(); return; }
  if (!idleDue({ minutes, last: lastModelUse, now: Date.now(), ready: engine.isChatReady() })) return;
  await engine.unloadChatModel();
  send('model:status', { loading: false, info: await engine.engineInfo(), idle: true });
}

// The chat model loading now (a switch, a start-up): a message sent meanwhile waits for it, and says so (runAgentTurn), instead of
// going to the model being replaced.
let chatLoading = null;
let applySettings = null; // (set where the IPC handlers are made)
let reloadAfterTurn = false; // the AI changed the model (or its memory) during an answer: it loads once no chat is answering
function loadChat() {
  const promise = loadChatNow();
  const entry = { promise };
  chatLoading = entry;
  promise.catch(() => {}).finally(() => { if (chatLoading === entry) chatLoading = null; });
  return promise;
}
async function loadChatNow() {
  lastModelUse = Date.now();
  const s = store.getSettings();
  if (!s.chatModel) return engine.engineInfo();
  const file = await effectiveChatModel();
  const entry = models.listLocalModels(modelEnv()).find((m) => m.path === file);
  const display = entry?.name || path.basename(file);
  const bytes = entry?.bytes ?? 0;
  // The UI shows a "Please wait" window from these events until loading ends.
  send('model:status', { loading: true, name: display, bytes });
  try {
    const info = await engine.loadChatModel(file, {
      contextSize: s.contextSize,
      gpuLayers: s.gpuLayers,
      parallel: s.parallelChats,
      name: entry?.name,
      onProgress: (p) => send('model:status', { loading: true, progress: p, name: display, bytes }),
    });
    const chosen = models.listLocalModels(modelEnv()).find((m) => m.path === s.chatModel);
    send('model:status', { loading: false, info, lightSwap: file !== s.chatModel ? { chosen: chosen?.name || path.basename(s.chatModel), using: display } : null });
    // Performance changed while it loaded: the right model next.
    if (file !== (await effectiveChatModel())) { setTimeout(() => switchModelForPerf().catch(() => {}), 0); return info; }
    setTimeout(() => warmUp().catch(() => {}), 300); // read a new chat's prompt ahead of time
    return info;
  } catch (err) {
    send('model:status', { loading: false, error: err.message });
    throw err;
  }
}

// ---- phone (Telegram) ----
let tg = null;
let tgStatus = { state: 'off' };
const tgSettings = () => ({ enabled: false, allowed: [], pending: [], ...(store.getSettings().telegram || {}) });
function updateTelegram(patch) {
  const next = store.updateSettings({ telegram: { ...tgSettings(), ...patch } });
  send('settings:changed', next);
  return next.telegram;
}
const telegramView = () => ({ ...tgStatus, ...tgSettings(), hasToken: secrets.hasSecret('telegram:token') });
function setTgStatus(st) {
  tgStatus = st;
  send('telegram:status', telegramView());
}

function approvalQuestion(info) {
  if (info.name === 'run_command') return ['Run this command on your computer?', info.args.command];
  if (info.name === 'command_session') return [info.args.action === 'type' ? 'Type this into the running command?' : 'Run this command on your computer?', info.args.text];
  if (info.name === 'write_file') return [`Save ${info.args.path}?`, String(info.args.content || '').slice(0, 1500)];
  if (info.name === 'run_code') return ['Run this program on your computer?', String(info.args.code || '').slice(0, 1500)];
  return [`Allow ${info.name.replace(/_/g, ' ')}?`, info.summary];
}

// One message from the phone: answered in that person's own Scorpion chat,
// which also shows on the computer.
async function phoneTurn(chatId, text, { heard = null } = {}) {
  const t = tgSettings();
  const who = t.allowed.find((a) => a.chatId === chatId);
  if (!who) return 'You are not approved yet.';
  let thread = who.threadId && store.getThread(who.threadId);
  if (!thread) {
    thread = store.createThread();
    thread.title = `Phone: ${who.name}`;
    store.saveThread(thread);
    updateTelegram({ allowed: t.allowed.map((a) => (a.chatId === chatId ? { ...a, threadId: thread.id } : a)) });
    send('threads:changed');
  }
  if (running.has(thread.id)) return 'I am still working on your last message. Send /stop to cancel it.';
  const result = await runAgentTurn({
    thread,
    text,
    displayText: heard ? `(voice) ${heard}` : text,
    approve: (info, signal) => { const [q, d] = approvalQuestion(info); return tg ? tg.askApproval(chatId, q, d, signal) : Promise.resolve(false); },
    intents: true,
  });
  send('threads:changed');
  const prefix = heard ? `You said: "${heard}"\n\n` : '';
  return result.error ? `${prefix}Something went wrong: ${result.error}` : `${prefix}${result.text || '(done)'}`;
}

async function phoneVoice(chatId, file) {
  if (!voice.voiceStatus().installed) return 'Voice messages need Scorpion\'s voice feature: on the computer, open Settings → General → Voice and install it.';
  const dir = path.join(app.getPath('userData'), 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `voice-${Date.now()}${path.extname(file.name) || '.oga'}`);
  fs.writeFileSync(tmp, file.bytes);
  try {
    const { pcm } = await decodeInWindow('speech', tmp);
    const heard = (await voice.transcribe(pcm, store.getSettings().voiceLanguage, { listener: store.getSettings().listenQuality })).trim();
    if (!heard) return 'I could not hear any words in that voice message.';
    return phoneTurn(chatId, heard, { heard });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

async function startTelegram() {
  tg?.stop();
  tg = null;
  const token = secrets.getSecret('telegram:token');
  if (!tgSettings().enabled || !token) { setTgStatus({ state: 'off' }); return telegramView(); }
  setTgStatus({ state: 'connecting' });
  const bot = new TelegramBot(token, {
    isAllowed: (chatId) => tgSettings().allowed.some((a) => a.chatId === chatId),
    onPairRequest: ({ chatId, name, username }) => {
      const t = tgSettings();
      const known = t.pending.find((p) => p.chatId === chatId);
      if (known) return known.code;
      const code = pairingCode();
      updateTelegram({ pending: [...t.pending.slice(-9), { chatId, name, username: username || null, code, at: Date.now() }] });
      send('telegram:status', telegramView());
      if (Notification.isSupported()) {
        const n = new Notification({ title: 'Someone wants to talk to Scorpion', body: `${name} messaged your Telegram bot. Approve or ignore in Settings → Connections (code ${code}).` });
        n.on('click', () => { showWindow(); send('open-view', 'connections'); });
        n.show();
      }
      return code;
    },
    onMessage: ({ chatId, text }) => phoneTurn(chatId, text),
    onVoice: ({ chatId, file }) => phoneVoice(chatId, file),
    onCommand: async ({ chatId, command }) => {
      const who = tgSettings().allowed.find((a) => a.chatId === chatId);
      if (command === 'new') {
        updateTelegram({ allowed: tgSettings().allowed.map((a) => (a.chatId === chatId ? { ...a, threadId: null } : a)) });
        return 'Started a new chat.';
      }
      if (command === 'stop') {
        const c = who?.threadId && running.get(who.threadId);
        c?.abort();
        return c ? 'Stopped.' : 'Nothing is running.';
      }
      return 'Talk to me like in Scorpion on your computer. Voice messages work too.\n/new starts a fresh chat\n/stop cancels what I am doing';
    },
    onStatus: (st) => setTgStatus(st.ok ? { state: 'on', bot: st.bot?.username, error: st.error || null } : { state: 'error', bot: st.bot?.username, error: st.error }),
  });
  try {
    await bot.start();
    tg = bot;
  } catch (err) {
    setTgStatus({ state: 'error', error: err.message });
  }
  return telegramView();
}

// ---- remote control: see and work this computer from another device (remote-control.js) ----
const rcAvailable = process.platform === 'win32' || process.platform === 'darwin';
const RC_KEY = 'CommandOrControl+Alt+Shift+K'; // ends a session at once, from this computer's keyboard
let rc = null;
let rcBanner = null;
const rcSettings = () => ({ enabled: false, lan: false, port: 8443, devices: [], ...(store.getSettings().remoteControl || {}) });

function rcToScreen(nx, ny) {
  const b = screen.getPrimaryDisplay().bounds;
  const p = { x: b.x + nx * b.width, y: b.y + ny * b.height };
  const q = process.platform === 'win32' ? screen.dipToScreenPoint(p) : p; // Windows' helper works in the screen's real pixels
  return { x: Math.round(q.x), y: Math.round(q.y) };
}

async function rcCapture() {
  const d = screen.getPrimaryDisplay();
  const w = Math.min(1600, Math.round(d.size.width * d.scaleFactor));
  const h = Math.round((w * d.size.height) / d.size.width);
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: h } });
  const s = sources.find((x) => String(x.display_id) === String(d.id)) || sources[0];
  if (!s || s.thumbnail.isEmpty()) throw new Error(process.platform === 'darwin' ? 'The screen could not be captured. Allow Scorpion under System Settings → Privacy & Security → Screen Recording.' : 'The screen could not be captured.');
  const size = s.thumbnail.getSize();
  return { jpeg: s.thumbnail.toJPEG(55), width: size.width, height: size.height };
}

// "Allow this device to control this computer?" on this computer's own screen.
async function rcApprove({ device, ip }) {
  if (Notification.isSupported()) new Notification({ title: 'Remote control request', body: `${device.name} (${ip}) wants to control this computer.` }).show();
  const options = {
    type: 'warning', buttons: ['Deny', 'Allow this time'], defaultId: 0, cancelId: 0, noLink: true, title: 'Scorpion remote control',
    message: `Allow "${device.name}" to control this computer?`,
    detail: `It connects from ${ip}. It will see your screen and work your mouse and keyboard until you press Stop on the banner (Ctrl+Alt+Shift+K ends it too). Only allow a device that is yours.`,
    signal: AbortSignal.timeout(APPROVE_MS),
  };
  const parent = win && !win.isDestroyed() && win.isVisible() ? win : null;
  const r = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options);
  return r.response === 1;
}

// The red banner and the shortcut that exist only while someone is in.
function rcShowBanner(session) {
  if (!session) {
    if (rcBanner && !rcBanner.isDestroyed()) rcBanner.close();
    rcBanner = null;
    globalShortcut.unregister(RC_KEY);
    return;
  }
  if (rcBanner && !rcBanner.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea;
  rcBanner = new BrowserWindow({
    width: 480, height: 38, x: Math.round(wa.x + wa.width / 2 - 240), y: wa.y + 6, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, show: false, backgroundColor: '#7a1d12',
    webPreferences: { preload: path.join(__dirname, '..', 'preload-rc.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  rcBanner.setAlwaysOnTop(true, 'screen-saver');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const html = `<body style="margin:0;height:38px;display:flex;align-items:center;gap:12px;padding:0 12px;background:#7a1d12;color:#fff;font:600 13px system-ui;overflow:hidden;-webkit-user-select:none"><span style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">● ${esc(session.name)} is controlling this computer</span><button onclick="scorpionRc.stop()" style="font:600 12px system-ui;padding:4px 14px;border:0;border-radius:6px;background:#fff;color:#7a1d12;cursor:pointer">Stop</button></body>`;
  rcBanner.webContents.on('will-navigate', (e) => e.preventDefault());
  rcBanner.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  rcBanner.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  rcBanner.once('ready-to-show', () => rcBanner?.showInactive());
  try { globalShortcut.register(RC_KEY, () => rc?.endSession('ended with the keyboard shortcut')); } catch { /* the banner's button still works */ }
}
ipcMain.on('rc:banner-stop', (e) => { if (rcBanner && !rcBanner.isDestroyed() && e.sender === rcBanner.webContents) rc?.endSession("ended with the banner's Stop button"); });

// The screen shows when the PC is being controlled (control-overlay.js): Scorpion's PC tools, remote control and the hands' clicks.
let controlOverlayAt = null;
const controlOverlay = () => (controlOverlayAt ??= createControlOverlay({
  BrowserWindow, screen, enabled: () => store.getSettings().showControl !== false,
  // Scorpion Voice: on the screen the orb is on, with a key that stops the task while it runs (the microphone is busy then).
  ...(LITE ? { near: () => (win && !win.isDestroyed() ? win.getBounds() : null), stopKey: process.platform === 'darwin' ? '⌘⌥⇧K' : 'Ctrl+Alt+Shift+K', onTask: taskKey } : {}),
}));
let taskThread = null; // the voice task shown on the screen
let taskKeyOn = false;
let ordersNo = 0;
let ordersRunning = null; // plain spoken orders being carried out (h('lite:control'))
let labRun = null; // the Security Lab's current gated Decepticon run: { ctrl, resolveGate }, or null
function taskKey(on) {
  try {
    if (on && !taskKeyOn) taskKeyOn = globalShortcut.register(RC_KEY, () => { ordersRunning?.abort(); running.get(taskThread)?.abort(); send('lite:stop', {}); });
    else if (!on && taskKeyOn) { taskKeyOn = false; globalShortcut.unregister(RC_KEY); }
  } catch { /* the key is taken: the orb still stops it */ }
}
function showTask(threadId, ev) {
  const t = controlOverlay().task;
  if (ev.type === 'tool') { taskThread = threadId; t.step(ev.id, ev.name, ev.args); }
  else if (ev.type === 'tool-result') t.result(ev.id, ev.ok);
  else if (ev.type === 'plan') t.plan(ev.steps);
}

// A plain spoken order, as the tool that would do it (for the label on the screen), and done.
const orderTool = (c) => ({ mouse: ['screen_mouse', c], type: ['screen_type', c], keys: ['screen_keys', c], place: ['screen_place', c], open: ['open_app', c] })[c?.do] || ['unknown', {}];
async function runOrder(c, confirmed) {
  if (c.do === 'mouse') return mouseControl.act({ ...c, confirmed });
  if (c.do === 'type') return screenControl.typeText(c.text, { window: c.window });
  if (c.do === 'keys') return screenControl.pressKeys(c.keys, { window: c.window });
  if (c.do === 'place') return mouseControl.place(c.where, c.window);
  if (c.do !== 'open') throw new Error('Unknown order');
  await screenControl.expectApp(String(c.name).slice(0, 60));
  const r = await winctl.openApp(String(c.name).slice(0, 60));
  // The next step is meant for this app: wait until its window is in front.
  const name = String(r.opened || c.name).toLowerCase();
  for (let i = 0; i < 40; i++) {
    const front = (await winctl.listWindows()).find((w) => w.active);
    if (front && `${front.title} ${front.process} ${front.exe || ''}`.toLowerCase().includes(name.split(/\s+/)[0])) { await new Promise((done) => setTimeout(done, 400)); return r; }
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error(`${r.opened || c.name} did not come to the front, so I stopped there.`);
}

// Scorpion Voice's mouse (mouse-control.js), in the mouse's own units: real pixels on Windows, points on a Mac.
function setUpMouse() {
  const real = (r) => (process.platform === 'win32' ? screen.dipToScreenRect(null, r) : r);
  const screens = () => screen.getAllDisplays().map((d) => ({ ...real(d.bounds), work: real(d.workArea) }));
  mouseControl.initMouse({
    screens,
    cursor: () => { const p = screen.getCursorScreenPoint(); return process.platform === 'win32' ? screen.dipToScreenPoint(p) : p; },
    own: () => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.isVisible() && w.isFocusable()).map((w) => real(w.getBounds())), // not the click-through ones
    shown: (c, p, s) => {
      const at = screen.getAllDisplays()[screens().findIndex((x) => x.x === s.x && x.y === s.y)];
      controlOverlay().input(c, { nx: (p.x - s.x) / s.width, ny: (p.y - s.y) / s.height, bounds: at?.bounds });
    },
  });
}

// Asleep, locked, or the Mac's screen off: Scorpion Voice stops talking and closes the microphone until you are back (shared/rest.js).
function watchRest() {
  const rest = createRest((on) => send('lite:rest', { on }));
  powerMonitor.on('suspend', () => rest.begin('asleep'));
  powerMonitor.on('resume', () => rest.end('asleep'));
  powerMonitor.on('lock-screen', () => rest.begin('locked'));
  powerMonitor.on('unlock-screen', () => rest.end('locked'));
  if (process.platform !== 'darwin') return;
  powerMonitor.on('user-did-resign-active', () => rest.begin('away')); // another person's session is in front
  powerMonitor.on('user-did-become-active', () => rest.end('away'));
  try {
    systemPreferences.subscribeWorkspaceNotification('NSWorkspaceScreensDidSleepNotification', () => rest.begin('screen'));
    systemPreferences.subscribeWorkspaceNotification('NSWorkspaceScreensDidWakeNotification', () => rest.end('screen'));
  } catch { /* sleep and lock still work */ }
}

// Scorpion Voice: the edges of the screen glow while it listens (listen-glow.js), on the screen the orb is on.
let listenGlowAt = null;
const listenGlow = () => (listenGlowAt ??= createListenGlow({ BrowserWindow, screen, near: () => (win && !win.isDestroyed() ? win.getBounds() : null) }));

function getRc() {
  if (rc) return rc;
  if (!rcAvailable) throw new Error('Remote control works on Windows and Mac.');
  const raw = process.platform === 'win32' ? windowsInput({ call: (...a) => winHelper.call(...a), toScreen: rcToScreen }) : macInput({ run: (args) => macControl.run('osascript', args), toScreen: rcToScreen });
  const input = { handle: (c) => { controlOverlay().input(c, { who: 'Remote control', nx: c.x, ny: c.y }); return raw.handle(c); } };
  rc = createRemoteControl({
    dataDir: app.getPath('userData'),
    config: { get: rcSettings, set: (patch) => send('settings:changed', store.updateSettings({ remoteControl: { ...rcSettings(), ...patch } })) },
    capture: rcCapture,
    input,
    approve: rcApprove,
    onChange: (st) => { send('rc:status', st); rcShowBanner(st.session); },
  });
  return rc;
}

// ---- MCP tool servers ----
function connectMcp(server) {
  return mcp.connect(server, {
    env: mcp.parseLines(secrets.getSecret(`mcp:${server.id}:env`), '='),
    headers: mcp.parseLines(secrets.getSecret(`mcp:${server.id}:headers`), ':'),
    version: app.getVersion(),
  });
}
function mcpView() {
  return (store.getSettings().mcpServers || []).map((s) => ({ ...s, ...mcp.status(s.id), id: s.id, hasEnv: secrets.hasSecret(`mcp:${s.id}:env`), hasHeaders: secrets.hasSecret(`mcp:${s.id}:headers`) }));
}
// The agent's own browser: it works in Scorpion's browser, the pane beside the chat (in the orb, the chat's tile), made on first use.
// It never opens a window of its own.
let agentBrowser = null;
const browserPane = {
  show() {
    if (!win || win.isDestroyed() || win.isMinimized() || !win.isVisible()) showWindow();
    send('preview:open', { url: preview().state().url || '' }); // the chat view and its pane open (in the orb, the chat's tile)
  },
  async ensure() {
    const p = preview();
    for (let round = 0; round < 2 && !p.isShown(); round++) {
      this.show();
      for (let i = 0; i < 30 && !p.isShown(); i++) await new Promise((r) => setTimeout(r, 150));
    }
    if (!p.isShown()) throw new Error("Scorpion's browser could not open. Open Scorpion's chat and try again.");
    return p.webContents();
  },
  isOpen: () => preview().isShown(),
  close() { send('preview:close'); },
  clearData: () => session.fromPartition('persist:scorpion-preview').clearStorageData(),
};
const browser = () => (agentBrowser ??= createAgentBrowser({ pane: LITE ? createVoiceBrowser({ BrowserWindow, session, icon: path.join(APP_ROOT, 'resources', 'icon-voice.png') }) : browserPane }));

// Tools from outside Scorpion's own table: MCP servers and the agent browser.
const extraTools = () => ({ ...mcp.mcpTools(), ...(store.getSettings().browserEnabled ? browserTools(browser()) : {}) });

// ---- model sources: the local model, or a server (Ollama, LM Studio, cloud) ----
// What the UI may know: never the keys, only whether one is set.
function sourcesView() {
  return (store.getSettings().providers || []).map((p) => ({ ...p, hasKey: secrets.hasSecret(`provider:${p.id}`), local: remote.isLocalUrl(p.baseUrl) }));
}
function sourceById(id) {
  if (!id) return null;
  if (id === 'local') return store.getSettings().chatModel ? { id: 'local', remote: false } : null;
  const p = (store.getSettings().providers || []).find((x) => x.id === id);
  return p ? { ...p, remote: true } : null;
}
function activeSource() {
  return sourceById(store.getSettings().chatSource) || { id: 'local', remote: false };
}
const sameSource = (a, b) => (a.remote ? a.id : 'local') === (b.remote ? b.id : 'local');
const sourceLabel = (src) => (src.remote ? `${src.model || '?'} · ${src.name}` : engine.chatModelName() || modelNameOf(store.getSettings().chatModel));
const modelNameOf = (p) => (p ? path.basename(p, '.gguf') : 'local model');
const providerKey = (p) => secrets.getSecret(`provider:${p.id}`);

async function runTurnWith(src, turn) {
  if (!src.remote) {
    if (turn.slot !== 'voice' && !engine.isChatReady()) await loadChat();
    return engine.runTurn(turn);
  }
  if (!src.model) throw new Error(`Choose a model for ${src.name} in Settings → Connections.`);
  try {
    return await remote.runRemoteTurn({ ...turn, provider: src, apiKey: providerKey(src) });
  } finally {
    engine.forgetLoadedThread(); // the local context no longer matches this chat
  }
}

function completeWith(src, req) {
  return src.remote ? remote.remoteComplete({ ...req, provider: src, apiKey: providerKey(src) }) : engine.complete(req);
}


// The settings a turn runs with, and the inputs its prompt and tool list depend
// on. Shared by real turns and the warm-up, so both read exactly the same text.
function turnSettings(base, { workspace, mode, thread } = {}) {
  const full = base.fileAccess === 'full';
  // A chat works in the workspace it started in (if that folder still exists).
  const own = thread?.workspace && fs.existsSync(thread.workspace) ? thread.workspace : null;
  return { ...base, workspace: workspace ?? own ?? base.workspace ?? (full ? os.homedir() : null), mode: mode || thread?.mode || 'build' };
}
// The folders people mean by "my downloads", "my pictures": where this computer really keeps them (they can be moved, e.g. to OneDrive).
function knownFolders() {
  const out = {};
  for (const [label, key] of [['Home', 'home'], ['Desktop', 'desktop'], ['Documents', 'documents'], ['Downloads', 'downloads'], ['Pictures', 'pictures'], ['Music', 'music'], [process.platform === 'darwin' ? 'Movies' : 'Videos', 'videos']]) {
    try { out[label] = app.getPath(key); } catch { /* this system has no such folder */ }
  }
  return out;
}
function promptFor(settings, agent, { canAskForFolders, spoken = false, speaker = null, mood = null, orb = false, tidy = null, contextSize = null }) {
  return buildSystemPrompt(settings, {
    orb,
    tidy,
    contextSize,
    folders: settings.fileAccess === 'full' || orb ? knownFolders() : null,
    docNames: rag.listDocuments().map((d) => d.name),
    memoryBlock: settings.memoryEnabled ? memory.memoryPromptBlock() : '',
    agent,
    canAskForFolders,
    spoken,
    speaker: speaker ? String(speaker).slice(0, 60) : null,
    mood: insights.EMOTIONS.includes(mood) && mood !== 'neutral' ? mood : null,
  });
}
const toolFlags = () => ({
  facesReady: faces.faceStatus().installed,
  libraryReady: library.libraryStatus().counts.total > 0,
  mediaReady: Object.values(mediaModelStatus()).some((m) => m.installed),
  visionReady: visionStatus().installed,
  voiceCopyReady: !LITE && voiceCopy.voiceCopyReady(),
  decepticonReady: !LITE && SECTOOLS && Boolean(store.getSettings().decepticon),
  windowsReady: process.platform === 'win32' || process.platform === 'linux' || process.platform === 'darwin', // the agent can run the computer (apps, windows, files, settings)
  extraTools: extraTools(),
});

// A fast model for spoken turns. "auto": when the chat model is slow on this
// computer (a big one on the processor), talk with the best installed model
// that runs fast here; null means "use the chat model".
// The orb on "auto": when the chat model is a big one (over 3.2 GB), the orb talks with a clearly smaller installed model that
// runs fast here and handles tools (Qwen3.5 4B, LFM3 1.7B…): it only opens apps and answers short questions, and the small one
// answers in a fraction of the time. Settings → Voice → Voice model: "Same as chat" keeps the chat model for the orb.
const BIG_CHAT_BYTES = 3.2 * 1024 ** 3;
async function orbFastModel(file) {
  const local = models.listLocalModels(modelEnv()).filter((m) => m.kind === 'chat');
  const main = local.find((m) => m.path === file);
  if (!main || main.bytes <= BIG_CHAT_BYTES) return null;
  const hw = await engine.hardwareInfo().catch(() => null);
  const handlesTools = (m) => ['agent', 'tools'].includes(models.CATALOG.find((c) => models.findInstalled(c, [m]))?.skill);
  const pick = local.filter((m) => m.path !== file && m.bytes <= main.bytes * 0.6 && handlesTools(m) && engine.modelFit(m.bytes, hw) === 'fast')
    .sort((a, b) => models.catalogRank(a) - models.catalogRank(b));
  return pick[0]?.path ?? null;
}
async function voiceModelPath({ orb = false } = {}) {
  const s = store.getSettings();
  if (s.voiceModel === 'same') return null;
  const local = models.listLocalModels(modelEnv()).filter((m) => m.kind === 'chat');
  const chatFile = await effectiveChatModel();
  if (s.voiceModel && s.voiceModel !== 'auto') return s.voiceModel !== chatFile && local.some((m) => m.path === s.voiceModel) ? s.voiceModel : null;
  // Automatic: a small model just for talking, whenever one is installed (a big chat model makes every spoken reply wait). When the
  // chat model is itself small, it is the one for talking too.
  const main = local.find((m) => m.path === chatFile);
  if (main && main.bytes <= models.TALK_MAX_BYTES) return null;
  const hw = await engine.hardwareInfo().catch(() => null);
  const talk = models.pickTalkingModel(local, { exclude: chatFile, fit: (b) => engine.modelFit(b, hw) });
  return talk?.path || (await fastModelFor(chatFile)) || (orb ? await orbFastModel(chatFile) : null);
}

async function loadVoiceModel(file) {
  if (engine.isChatReady('voice') && (await engine.engineInfo()).voiceModel === file) return;
  const entry = models.listLocalModels(modelEnv()).find((m) => m.path === file);
  await engine.loadChatModel(file, { contextSize: store.getSettings().contextSize, name: entry?.name, slot: 'voice' });
}

// Warm-up: read a new chat's instructions and tool list in the background
// right after a model loads, so the first message is answered quickly.
async function warmUp({ spoken = false, orb = false } = {}) {
  if (activeSource().remote || running.size) return false;
  const base = store.getSettings();
  const settings = turnSettings(base, { mode: orb ? 'chat' : spoken ? undefined : base.lastChatMode });
  if (base.unrestricted === true) Object.assign(settings, { online: true, autoApprove: true }); // as runAgentTurn does
  const agent = agents.getAgent('scorpion');
  const voicePath = spoken || orb ? await voiceModelPath({ orb }) : null;
  const slot = voicePath ? 'voice' : 'main';
  if (voicePath) await loadVoiceModel(voicePath);
  if (!engine.isChatReady(slot)) return false;
  const { contextSize } = await engine.engineInfo(); // decides the tool list, as in runAgentTurn
  const functions = buildFunctions({
    contextSize, orb, settings, agent, rag: rag.createSearcher(settings), memory, threadId: null, emit() {}, requestApproval: async () => false,
    requestFolderAccess: async () => null, allowedFolders: [], streamedText: () => '', runHelper: async () => '', ...toolFlags(),
  });
  return engine.warmUp({
    systemPrompt: promptFor(settings, agent, { canAskForFolders: true, spoken: spoken || orb, orb, contextSize }),
    functions,
    effort: orb ? (['low', 'medium'].includes(base.orbThinking) ? base.orbThinking : 'off') : await thinkingLevel(base.thinking, { mode: settings.mode, spoken }, voicePath || (await effectiveChatModel())),
    slot,
  });
}

/**
 * One agent turn on a thread, used by chats and scheduled agents alike.
 * `approve` decides write/exec actions; chats ask the user in the UI, schedules
 * use their "allow changes" setting. `workspace` overrides the folder.
 */
// The activity log of Unrestricted mode: one line a tool call, kept in the data folder (Settings → Privacy opens it).
const unrestrictedLog = () => path.join(store.paths.data, 'unrestricted-log.jsonl');
function logUnrestricted({ name, summary, args }) {
  try {
    const short = (v) => (typeof v === 'string' ? v.slice(0, 500) : v);
    const safeArgs = Object.fromEntries(Object.entries(args || {}).map(([k, v]) => [k, short(v)]));
    fs.appendFileSync(unrestrictedLog(), `${JSON.stringify({ at: new Date().toISOString(), tool: name, summary: String(summary || '').slice(0, 300), args: safeArgs })}\n`);
  } catch { /* the log is a record, never a reason to stop */ }
}
// What the agent's download tools do (tools.js): into the workspace or Downloads, into the model library, into the agents.
// Local servers (the terminal's processes and Build's dev servers) and the preview beside the chat.
const devServers = createDevServers({
  onData: (id, text) => send('dev:data', { id, text }),
  onExit: (id, code) => send('dev:exit', { id, code }),
  onAddress: (id, url) => { send('dev:address', { id, url }); showPreview(url); },
});
// The command window of each chat (command_session): listed in the Terminal panel with the servers.
const commandSessions = createCommandSessions({
  onData: (id, text) => send('dev:data', { id, text }),
  onExit: (id, code) => send('dev:exit', { id, code }),
  onStart: (id) => send('dev:exit', { id, code: null }), // the panel lists what is running again
});
let previewPane = null;
const preview = () => (previewPane ??= createPreview({
  WebContentsView, session, getWindow: () => win, openExternal: (u) => shell.openExternal(u), onState: (s) => send('preview:state', s),
}));
// Open a page in the preview; the chat's pane opens too. web: the person's own click or typing (any web page or a search);
// without it (the agent, a server's address) only this computer's pages.
function showPreview(url, { web = false } = {}) {
  const found = web ? webUrlFrom(url) : null;
  const target = web ? found?.url : localUrlFrom(url);
  if (!target) throw new Error(web ? 'That is not an address Scorpion can open.' : 'The preview shows pages on this computer only (localhost).');
  send('preview:open', { url: target });
  setTimeout(() => preview().load(target, { web }).catch(() => {}), 150); // once the pane has its place
  return target;
}
// Web links open in Scorpion's own browser (the pane beside the chat); a mail link goes to the mail program.
function openLink(url) {
  if (/^https?:/i.test(url)) { showPreview(url, { web: true }); return true; }
  if (/^mailto:/i.test(url)) { shell.openExternal(url); return true; }
  return false;
}
// Mods whose main part runs inside Scorpion. A mod that throws is turned off by itself (mods.recordError) so it cannot break every start.
function modApi(name) {
  const channel = (c) => `mod:${name}:${c}`;
  return {
    name,
    dir: path.join(mods.dir, name),
    log: (...args) => console.log(`[mod ${name}]`, ...args),
    app, BrowserWindow, shell,
    getSettings: () => store.getSettings(),
    // Messages between a mod's main part and its renderer.js (scorpion.modInvoke(name, channel, arg) / scorpion.onMod(name, channel, fn)).
    ipc: { handle: (c, fn) => ipcMain.handle(channel(c), (_e, arg) => fn(arg)), send: (c, data) => send(channel(c), data) },
    onQuit: (fn) => app.on('will-quit', () => { try { fn(); } catch { /* a mod must not stop Scorpion quitting */ } }),
  };
}
async function loadMainMods() {
  for (const m of mods.mainEntries()) {
    try {
      const loaded = await import(`${pathToFileURL(m.file).href}?v=${fs.statSync(m.file).mtimeMs}`);
      await Promise.race([Promise.resolve(loaded.default?.(modApi(m.name))), new Promise((_, no) => setTimeout(() => no(new Error('took longer than 10 seconds to start')), 10_000))]);
    } catch (err) {
      console.error(`[mods] ${m.name} failed:`, err.message);
      mods.recordError(m.name, err.message);
    }
  }
}
function reloadScreens() { setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.reload(); }, 600); } // after the tool's answer is on its way

// Scorpion's own music player: the songs are in the Library and the Music folder; the player is in the window (music-player.js).
const musicAllowed = new Set(); // the songs the window may be given a link to: the ones this found
let musicLast = null; // the player's last report
let musicFolder = { at: 0, files: [] };
const music = createMusic({
  async sources() {
    if (Date.now() - musicFolder.at > 5 * 60_000) musicFolder = { at: Date.now(), files: scanFolder(app.getPath('music')) };
    const sources = [{ root: app.getPath('music'), files: musicFolder.files }];
    try {
      const items = await library.searchLibrary({ kind: 'music', limit: 20000 });
      sources.push({ root: '', files: items.map((i) => i.path), tags: new Map(items.map((i) => [i.path, (i.tags || []).map((t) => t.label)])) });
    } catch { /* no library yet */ }
    return sources;
  },
  send: (cmd) => send('music:cmd', cmd),
  state: () => musicLast,
  authorize: (paths) => { if (musicAllowed.size > 5000) musicAllowed.clear(); for (const p of paths) musicAllowed.add(path.resolve(p)); },
});

function agentServices(settings, signal) {
  return {
    music,
    // Scorpion itself (self-settings.js).
    describeSettings: ({ find } = {}) => describeSettings(store.getSettings(), { find }),
    async changeSetting({ key, value }) {
      const patch = settingPatch(store.getSettings(), key, value);
      if (patch instanceof Error) throw patch;
      const k = Object.keys(patch)[0];
      const next = await applySettings(patch, { deferModel: true });
      send('settings:changed', next);
      logUnrestricted({ name: 'changed a setting', summary: `${k} = ${JSON.stringify(hideSecrets(next[k], k))}`, args: {} });
      return `Changed ${k} to ${JSON.stringify(hideSecrets(next[k], k))}.${reloadAfterTurn ? ' The model reloads with it as soon as this answer ends.' : ''}`;
    },
    async describeModels() {
      const s = store.getSettings();
      const info = await engine.engineInfo().catch(() => ({}));
      const remote = (s.providers || []).find((p) => p.id === s.chatSource);
      return describeModels({ models: models.listLocalModels(modelEnv()).filter((m) => m.kind === 'chat'), chosen: s.chatModel, loaded: info.chatModel || null, loading: chatLoading ? 'a model' : null, contextSize: info.contextSize, auto: s.modelAuto !== false, source: remote ? `${remote.model || 'a model'} on ${remote.name}` : null });
    },
    async switchModel({ model }) {
      const list = models.listLocalModels(modelEnv()).filter((m) => m.kind === 'chat');
      const { model: m, error } = findModel(list, model);
      if (error) throw new Error(error);
      const s = store.getSettings();
      if (s.chatModel === m.path && s.chatSource === 'local') return `${m.name} is already the chat model.`;
      const next = await applySettings({ chatModel: m.path, chatSource: 'local' }, { deferModel: true });
      send('settings:changed', next);
      logUnrestricted({ name: 'switched model', summary: m.name, args: {} });
      return reloadAfterTurn ? `Switched to ${m.name}. It loads as soon as this answer ends (this answer is still from the model before); tell the user.` : `Switched to ${m.name}; it is loading now.`;
    },
    commandSessions,
    clipboard: { read: () => ({ text: clipboard.readText(), other: clipboard.availableFormats().length > 0 }), write: (t) => clipboard.writeText(t), picture: () => { const i = clipboard.readImage(); return i.isEmpty() ? null : i.toPNG(); } },
    startServer({ command, name, cwd }) {
      const s = devServers.start({ command, name, cwd });
      logUnrestricted({ name: 'started server', summary: `${s.command} in ${s.cwd}`, args: {} });
      return `Started "${s.name}" (${s.command}). It keeps running; read its output with server_logs. When it prints an address the preview opens it.`;
    },
    stopServer({ name }) { const s = devServers.stop(name); return `Stopped "${s.name}".`; },
    serverLogs({ name }) {
      const s = devServers.logs(name);
      return `"${s.name}" is ${s.running ? 'running' : `stopped (exit code ${s.exitCode})`}${s.url ? `, address ${s.url}` : ''}.\n\n${s.output || '(no output yet)'}`;
    },
    openPreview({ url }) {
      const running = url || devServers.list().find((x) => x.running && x.url)?.url;
      if (!win || win.isDestroyed() || win.isMinimized() || !win.isVisible()) showWindow();
      if (!running) { // nothing to load: the Preview itself, with the page it had
        const had = preview().state().url || '';
        send('preview:open', { url: had });
        return had ? `The Preview is open, showing ${had}.` : 'The Preview is open. It is empty: no server is running and no page was opened yet.';
      }
      const target = showPreview(running);
      return `Opened ${target} in the preview.`;
    },
    checkPreview: () => preview().snapshot(describePage, SCAN_SCRIPT),
    // A page the model just wrote: serve its folder, open it in the preview, and say what it shows and what the console says.
    async previewPage({ file }) {
      const root = settings.workspace && path.resolve(file).startsWith(path.resolve(settings.workspace) + path.sep) ? settings.workspace : path.dirname(file);
      const url = await siteServer.urlFor(root, file);
      showPreview(url);
      await new Promise((r) => setTimeout(r, 2200)); // the pane opens and the page loads
      const seen = await preview().snapshot(describePage, SCAN_SCRIPT).catch(() => '');
      return `Opened in the preview: ${url}\n${seen}`;
    },
    // Scorpion's own code: the folder this copy runs from (a development copy), or a source folder the person points to.
    // Mods: changes to this copy of Scorpion that live in the data folder (kept, checked, and undone one version at a time).
    modsList: () => mods.list().map((m) => `${m.name}: ${m.enabled ? 'on' : 'OFF'}${m.error ? ` (turned off after an error: ${m.error})` : ''}${m.description ? ` · ${m.description}` : ''} · ${['main', 'renderer', 'css'].filter((p) => m.parts[p]).join(', ')} · ${m.versions} earlier version${m.versions === 1 ? '' : 's'}`).join('\n') || 'No mods yet.',
    modsApply({ name }) { const r = mods.apply(name); if (r.reload) reloadScreens(); return `Applied "${r.name}". ${r.reload ? 'The screens reload now. ' : ''}${r.needsRestart ? 'Its main.mjs loads when Scorpion restarts: call restart_scorpion (last, after telling the user). ' : ''}${mods.safe ? 'NOTE: this is a safe-mode start, so no mod runs until the next normal start. ' : ''}If it breaks Scorpion, two failed starts in a row start safe mode and put the mods back as they were; mod_rollback goes back one version.`; },
    modsRollback({ name }) { const r = mods.rollback(name); if (r.reload) reloadScreens(); return `Rolled "${r.name}" back one version (${r.versions} earlier left). ${r.needsRestart ? 'Restart Scorpion to load its main part.' : ''}`; },
    modsEnable({ name, enabled }) { const r = mods.setEnabled(name, enabled); if (r.reload) reloadScreens(); return `"${r.name}" is ${r.enabled ? 'on' : 'off'}. ${r.needsRestart ? 'A main part changes at the next restart.' : ''}`; },
    sourceInfo() {
      if (app.isPackaged) {
        return `This installed copy of Scorpion runs from sealed program files that cannot be edited, but it can be changed with MODS, kept in ${mods.dir}. A mod is a folder there, ${mods.dir}${path.sep}<name>${path.sep}, with any of: main.mjs (runs inside Scorpion at start-up: export default function (api) { api.log(...); api.ipc.handle('name', fn) }), renderer.js (the body of a function that runs in the screens, with \`scorpion\` (the app's API) and \`mod\`), style.css (added to the screens), and an optional mod.json { "description": "..." }. Write the files with write_file at those full paths, then call mod_apply with the name: it checks the syntax, keeps the version before, and turns it on (the screens reload; a main.mjs loads at the next restart). mod_rollback goes back one version; mod_list shows them. If a change makes Scorpion fail to start twice, it starts in safe mode and puts the mods back as they were. For deeper changes the user can give you Scorpion's source folder instead (edit it, run npm test, start the copy with start_server "npm start").`;
      }
      return `Scorpion's source folder: ${APP_ROOT}\nCode is in src/main (the engine, tools and agent), src/renderer (the screens) and test/. Read a file before editing it. After editing, run npm test with run_command (subdir "."), then call restart_scorpion. The files are outside the workspace, so Scorpion asks the user to allow that folder first.`;
    },
    restartApp() {
      logUnrestricted({ name: 'restart', summary: 'Scorpion restarts to load its own changes', args: {} });
      setTimeout(() => { app.relaunch(); app.exit(0); }, 1500);
      return 'Restarting now. The chat is kept.';
    },
    // Scorpion Voice (tools.js research, save_document): kept in Documents → Scorpion Voice and opened.
    async research({ question, write, signal: stop }) {
      const r = await research({ question, write, signal: stop, search: webSearch, read: readWebpage, dir: path.join(app.getPath('documents'), REPORT_FOLDER) });
      shell.openPath(r.file).catch(() => {});
      return r;
    },
    localFiles: (ask) => localFiles(ask),
    async saveDocument({ title, text }) {
      const file = saveNew(path.join(app.getPath('documents'), REPORT_FOLDER), title, 'txt', String(text));
      shell.openPath(file).catch(() => {});
      return file;
    },
    async makeSpeech({ text, voice: who, name, progress }) {
      const folder = settings.workspace && fs.existsSync(settings.workspace) ? settings.workspace : app.getPath('music');
      return voiceCopy.makeSpeech({ text, voice: who, name, folder }, { signal, onProgress: (p) => progress?.(`Part ${p.done} of ${p.total} is ready`) });
    },
    async runDecepticon({ task, agent, progress }) {
      if (!SECTOOLS || !decepticon) throw new Error('The security tools are not in this build.');
      if (!store.getSettings().decepticon) throw new Error('The Decepticon tools are turned off (Settings → General → Security tools).');
      progress?.('Decepticon is working…');
      const r = await decepticon.startRun({ url: store.getSettings().decepticonUrl, task, agent, signal });
      logUnrestricted({ name: 'decepticon', summary: `ran ${r.graph}`, args: {} });
      return r.text;
    },
    async downloadFile({ url, name, progress }) {
      const dir = LITE ? app.getPath('downloads') : settings.workspace && fs.existsSync(settings.workspace) ? settings.workspace : app.getPath('downloads');
      const r = await downloadFile(url, dir, { signal, name, onProgress: progress && (({ done, total }) => progress(total ? `Downloaded ${humanSize(done)} of ${humanSize(total)} (${Math.floor(done / total * 100)}%)` : `Downloaded ${humanSize(done)}`)) });
      logUnrestricted({ name: 'downloaded', summary: `${r.url} -> ${r.path} (${humanSize(r.bytes)}, sha256 ${r.sha256})`, args: {} });
      return `Saved ${r.path}: ${humanSize(r.bytes)}, SHA-256 ${r.sha256}. Compare the checksum with the publisher's before running it.`;
    },
    async downloadModel({ source }) {
      const src = String(source || '').trim();
      let file;
      const cat = models.CATALOG.find((m) => m.id === src);
      if (cat) {
        const cancel = () => models.cancelDownload(cat.id); // Stop ends the download this answer started
        signal?.addEventListener('abort', cancel, { once: true });
        try { file = await models.downloadModel(cat.id); } finally { signal?.removeEventListener('abort', cancel); }
      } else if (/^hf:/i.test(src)) file = await models.downloadUri(src, undefined, { signal });
      else {
        if (!/\.gguf(\?|$)/i.test(src)) throw new Error('Give a catalog id, an hf: address or a link to a .gguf file.');
        file = (await downloadFile(src, store.paths.models, { signal })).path;
      }
      const usable = await engine.checkModelFile(file);
      if (!usable.ok) { fs.rmSync(file, { force: true }); throw new Error(`The download is not usable and was removed: ${usable.reason}`); }
      send('model:status', { loading: false, info: await engine.engineInfo() });
      send('settings:changed', store.getSettings());
      logUnrestricted({ name: 'downloaded model', summary: `${src} -> ${file}`, args: {} });
      return `Installed ${path.basename(file)} (${humanSize(fs.statSync(file).size)}). It is in the model picker now; Scorpion checked that it loads.`;
    },
    async addAgent({ url }) {
      const def = await fetchJson(url, { signal });
      const saved = agents.saveAgent({ name: def.name, description: def.description, instructions: def.instructions, tools: def.tools, temperature: def.temperature });
      logUnrestricted({ name: 'added agent', summary: `${saved.name} from ${url}`, args: {} });
      return `Added the agent "${saved.name}". It is in the / list.`;
    },
  };
}

async function runAgentTurn({ thread, text, displayText = text, approve, workspace, mode, interactive = false, spoken = false, speaker = null, mood = null, intents = interactive }) {
  const threadId = thread.id;
  if (running.has(threadId)) throw new Error('Scorpion is still answering in this chat');
  const base = store.getSettings();
  const full = base.fileAccess === 'full';
  // Full access: every drive is allowed, and relative paths start at home.
  // The orb's own conversation (a hidden chat): a spoken-style chat with the computer tools only, a short prompt, its own thinking
  // level (off unless Settings → General → Orb says otherwise), and no snippets of your other chats.
  const orb = Boolean(thread.orb);
  const settings = turnSettings(base, { workspace, mode: orb ? 'chat' : mode, thread });
  // Unrestricted mode (Settings → Privacy) is for chats someone started themselves; a scheduled run or a message from outside never gets it.
  if ((base.unrestricted === true || thread.unrestricted === true) && interactive) Object.assign(settings, { unrestricted: true, online: true, autoApprove: true });
  else settings.unrestricted = false;
  const agent = agents.getAgent(thread.agentId || 'scorpion');
  let source = activeSource();
  // The message is part of the chat from the moment it is sent (saved at once, and the chat opens with it while a model loads),
  // not after the model is ready: leaving for Home or another chat during a load used to bring the chat back empty.
  const assistant = { role: 'assistant', blocks: [], model: sourceLabel(source), agentId: agent.id, mode: settings.mode, createdAt: Date.now() };
  thread.messages.push({ role: 'user', text: displayText, createdAt: Date.now() }, assistant);
  screenControl.beginTask(displayText); // what is done on the screen now is about this request (screen-focus.js)
  if (thread.title === 'New chat') thread.title = displayText.replace(/\s+/g, ' ').slice(0, 60);
  store.saveThread(thread);
  liveThreads.set(threadId, thread);
  send('chat:event', { threadId, type: 'start', agentId: agent.id });
  let savedAt = Date.now();
  // What Scorpion is busy with, said in the chat while it happens (the chat's line under the answer).
  const status = (text) => send('chat:event', { threadId, type: 'status', text });
  let voicePath = null;
  try {
    // Spoken turns use the fast voice model when the chat model is slow here.
    voicePath = (spoken || orb) && !source.remote ? await voiceModelPath({ orb }) : null;
    if (!voicePath && !source.remote && chatLoading) { status('Loading the new model… your message is answered once it is ready.'); await chatLoading.promise.catch(() => {}); }
    if (voicePath) { if (!engine.isChatReady('voice')) status('Loading the quick model…'); await loadVoiceModel(voicePath); assistant.model = engine.chatModelName('voice'); }
    else if (!source.remote && (!engine.isChatReady() || (!running.size && (await engine.engineInfo()).chatModel !== (await effectiveChatModel())))) { status('Loading the model (the first answer after starting takes a little longer)…'); await loadChat(); }
  } catch (err) {
    // The model would not load: the message stays in the chat with the reason, and the caller still hears about it.
    assistant.error = err?.message || String(err);
    liveThreads.delete(threadId);
    store.saveThread(thread);
    send('chat:event', { threadId, type: 'done', error: assistant.error, title: thread.title });
    throw err;
  }
  const slot = voicePath ? 'voice' : 'main';

  const controller = new AbortController();
  cancelIdleSummary(); // a reply never waits for a summary of an idle chat
  running.set(threadId, controller);
  const emit = (ev) => {
    if (controller.signal.aborted && (ev.type === 'text' || ev.type === 'thought')) return; // stopped: words still on their way are dropped
    if (LITE && orb) showTask(threadId, ev);
    else if (ev.type === 'tool') controlOverlay().tool(ev.name, ev.args); // what Scorpion does on the PC shows on the screen
    applyEvent(assistant.blocks, ev);
    send('chat:event', { threadId, ...ev });
    // Keep the saved chat close to what is on screen, so a crash or a quit does not lose a long answer.
    if (Date.now() - savedAt > 3000) { savedAt = Date.now(); try { store.saveThread(thread); } catch { /* the final save below tries again */ } }
  };
  // "Allow for this chat" and "Always" turn Unrestricted mode on from here (the rest of this answer too), after asking once.
  const goUnrestricted = () => Object.assign(settings, { unrestricted: true, online: true, autoApprove: true });
  let denied = false; // the person said no to an action: the plan does not go on by itself (plan-runner.js)
  const requestApproval = async (info) => {
    const answer = await approve(info, controller.signal, threadId);
    if (!answer) denied = true;
    if (answer === 'chat' && interactive) {
      thread.unrestricted = true;
      store.saveThread(thread);
      goUnrestricted();
      return true;
    }
    if (answer === 'unrestricted' && interactive) {
      send('settings:changed', store.updateSettings({ unrestricted: true }));
      goUnrestricted();
      return true;
    }
    return answer === 'chat' || answer === 'unrestricted' ? true : answer;
  };
  // Only a chat someone is watching can ask for folders; scheduled runs keep
  // to their workspace and the folders already allowed for good.
  const requestFolderAccess = interactive ? (req) => askFolderAccess(req, controller.signal) : null;
  const allowedFolders = full ? fileSystemRoots() : [...(base.allowedFolders || []), ...sessionFolders];

  const searcher = rag.createSearcher(settings);
  const guard = createLoopGuard();
  let streamed = '';
  const info = source.remote ? { contextSize: source.contextSize || 32768, maxToolChars: 16000 } : await engine.engineInfo();
  // "Sort this folder" on a small working memory: only the file tools and the steps for it (file-tidy.js).
  const tidy = orb || spoken ? null : tidyGuide({ text: displayText, mode: settings.mode, agent, contextSize: info.contextSize });
  const effort = source.remote ? null : orb ? (['low', 'medium'].includes(base.orbThinking) ? base.orbThinking : 'off') : slot === 'voice' && !['low', 'medium', 'high'].includes(settings.thinking) ? 'off' : await thinkingLevel(settings.thinking, { mode: settings.mode, spoken, text }, slot === 'voice' ? await voiceModelPath() : await effectiveChatModel());
  // Questions of fact: the model's most likely answer, not a creative one.
  const baseTemperature = agent.temperature ?? settings.temperature;
  const temperature = settings.preciseAnswers !== false && isFactualQuestion(text) ? Math.min(baseTemperature, 0.2) : baseTemperature;
  try {
    const canRecall = settings.memoryEnabled && settings.recallEnabled && !orb;
    if (canRecall && wantsRecall(text)) status('Remembering earlier chats…'); // only when this message actually looks back
    const recall = canRecall ? withConversationRecall(text, memory, threadId, { hasHistory: thread.messages.length > 2 }) : text;
    // Standing intents: "when X comes up, do Y" (only for messages from a person).
    const due = intents && settings.memoryEnabled ? memory.fireIntents(text) : [];
    if (due.length) send('memory:changed');
    // A long chat's older turns are summarized while it is idle (idleSummary, after the answer). Only one about to overflow is
    // summarized now, before the reply, instead of letting its older turns fall off.
    if (needsSummary(thread.history, info.contextSize, SUMMARY_NOW)) {
      status('Summarizing the earlier conversation…');
      try {
        thread.history = await summarizeIfLong(thread.history, info.contextSize, (req) => completeWith(source, { ...req, slot }), { share: SUMMARY_NOW, signal: controller.signal });
      } catch { /* keep the full history; the engine trims it as before */ }
    }
    if (rag.listDocuments().length && !orb) status('Searching your documents…');
    const turn = {
      threadId,
      slot,
      effort,
      // All the model's lanes are busy with other chats: this one waits its turn, and says so.
      onQueued: (n) => status(`Waiting for another chat to finish (this computer answers ${n} at a time)…`),
      onCall: (name) => status(name === 'more_tools' ? 'Choosing the next step…' : `Next: ${stepTitle(name).toLowerCase()}…`),
      history: thread.history,
      systemPrompt: promptFor(settings, agent, { canAskForFolders: Boolean(requestFolderAccess), spoken: spoken || orb, speaker, mood, orb, tidy, contextSize: info.contextSize }),
      text: [await withDocumentContext(recall, searcher), memory.intentsNote(due)].filter(Boolean).join('\n\n'),
      temperature,
      // Building writes whole files and iterates on errors, so it gets more room; a spoken conversation
      // wants short, quick turns. What the model may think first comes on top (speed.js replyTokens).
      maxTokens: LITE && orb ? 1600 : replyTokens({ spoken: spoken || orb, mode: settings.mode, contextSize: info.contextSize || 8192, effort }),
      signal: controller.signal,
      functions: buildFunctions({
        contextSize: info.contextSize, orb, settings, agent, guard, rag: searcher, tidy, memory, threadId, emit, requestApproval, requestFolderAccess, allowedFolders, ...toolFlags(),
        // Scorpion Voice: asking for something online is the permission for the internet, for this task (never for a scheduled run).
        internetOk: LITE && orb && interactive && asksOnline(displayText),
        services: agentServices(settings, controller.signal), onUnrestricted: logUnrestricted,
        signal: controller.signal, streamedText: () => streamed,
        runHelper: (opts) => (source.remote ? remote.runRemoteHelper({ ...opts, provider: source, apiKey: providerKey(source) }) : engine.runHelperTurn({ ...opts, slot, threadId })),
        maxToolChars: info.maxToolChars ?? undefined,
        onAllowCommand: (command) => {
          const list = store.getSettings().commandAllowlist || [];
          if (!list.includes(command)) send('settings:changed', store.updateSettings({ commandAllowlist: [...list, command] }));
        },
      }),
      continuation: () => continuationPrompt(currentPlan(thread.messages, assistant.blocks)),
      onText: (delta) => { streamed += delta; emit({ type: 'text', delta }); },
      onThought: (delta) => emit({ type: 'thought', delta }),
    };
    status('Reading your message and its tools…'); // before the first word the model reads everything it was given
    try {
      thread.history = await raceAbort(runTurnWith(source, turn), controller.signal, thread.history);
    } catch (err) {
      // Fallback: the chosen source failed before saying anything.
      const fallback = sourceById(settings.fallbackSource);
      if (!fallback || streamed || controller.signal.aborted || sameSource(fallback, source)) throw err;
      emit({ type: 'text', delta: `*${sourceLabel(source)} failed (${String(err?.message || err).slice(0, 160)}). Answering with ${sourceLabel(fallback)} instead.*\n\n` });
      source = fallback;
      assistant.model = sourceLabel(source);
      thread.history = await raceAbort(runTurnWith(source, turn), controller.signal, thread.history);
    }
    // Build goes on through its plan by itself: the next open step, round after round, until every step is done.
    // Scorpion Voice does the same for a task it made a plan for.
    if (LITE ? orb : !orb && !spoken) {
      let before = null;
      for (let round = 1; ; round++) {
        const steps = currentPlan(thread.messages, assistant.blocks);
        const next = nextRound({ mode: LITE ? 'build' : settings.mode, enabled: settings.autoContinue !== false, steps, round, stopped: controller.signal.aborted, denied, before, blocks: assistant.blocks });
        if (!next.go) { const note = endNote(next.why, steps); if (note) emit({ type: 'text', delta: note }); break; }
        before = roundMark(steps, assistant.blocks);
        guard.newRound();
        emit({ type: 'text', delta: '\n\n' });
        status(`Continuing the plan: step ${next.index} of ${next.total}, ${next.step.title}`);
        thread.history = await raceAbort(runTurnWith(source, { ...turn, history: thread.history, text: continuationPrompt(steps) }), controller.signal, thread.history);
      }
    }
    if (controller.signal.aborted) assistant.stopped = true;
  } catch (err) {
    if (controller.signal.aborted) assistant.stopped = true; // stopped while waiting or reading: not an error
    else assistant.error = err?.message || String(err);
  } finally {
    lastModelUse = Date.now();
    running.delete(threadId);
    if (LITE && orb && taskThread === threadId) controlOverlayAt?.task.end({ stopped: assistant.stopped, error: Boolean(assistant.error) });
    liveThreads.delete(threadId);
    store.saveThread(thread);
    memory.invalidateRecall();
    send('chat:event', { threadId, type: 'done', error: assistant.error, stopped: assistant.stopped, title: thread.title });
    scheduleIdleSummary({ threadId, source, slot, contextSize: info?.contextSize });
    if (reloadAfterTurn && !running.size) { reloadAfterTurn = false; engine.unloadChatModel().catch(() => {}).then(() => loadChat()).catch(() => {}); }
  }
  return { threadId, error: assistant.error, stopped: assistant.stopped, text: streamed };
}

// Summaries while idle: a minute after an answer, with no chat answering, the chat's older turns are summarized (consolidate.js) and
// saved, so the next reply reads a shorter history without waiting for it. A message sent meanwhile cancels it (the summary is
// thrown away and tried again after that answer).
const idle = { timer: null, controller: null, threads: new Map() };
function scheduleIdleSummary({ threadId, source, slot, contextSize }) {
  if (!contextSize) return;
  idle.threads.set(threadId, { source, slot, contextSize });
  clearTimeout(idle.timer);
  idle.timer = setTimeout(runIdleSummaries, IDLE_SUMMARY_MS);
}
function cancelIdleSummary() {
  clearTimeout(idle.timer);
  idle.timer = null;
  idle.controller?.abort();
}
async function runIdleSummaries() {
  idle.timer = null;
  for (const [threadId, job] of [...idle.threads]) {
    if (running.size) { idle.timer = setTimeout(runIdleSummaries, IDLE_SUMMARY_MS); return; } // a chat is answering: later
    idle.threads.delete(threadId);
    const thread = store.getThread(threadId);
    if (!thread?.history || !needsSummary(thread.history, job.contextSize)) continue;
    const controller = (idle.controller = new AbortController());
    try {
      const history = await summarizeIfLong(thread.history, job.contextSize, (req) => completeWith(job.source, { ...req, slot: job.slot }), { signal: controller.signal });
      // Saved only if nothing was said in the chat meanwhile (the next answer schedules another try).
      const now = store.getThread(threadId);
      if (!controller.signal.aborted && history !== thread.history && !running.has(threadId) && now && (now.history?.length || 0) === thread.history.length) {
        now.history = history;
        store.saveThread(now);
      }
    } catch { /* tried again after the next answer */ } finally {
      if (idle.controller === controller) idle.controller = null;
    }
    if (controller.signal.aborted) { if (!idle.threads.has(threadId)) idle.threads.set(threadId, job); return; } // after that answer
  }
}

// When a long turn pauses for room, the follow-up carries the live plan so the
// model knows exactly where it is even after older context is dropped.
function continuationPrompt(steps = []) {
  const mark = (s) => (s.status === 'done' ? '[done]' : s.status === 'in_progress' ? '[in progress]' : '[todo]');
  const status = steps.length
    ? `\nPlan status:\n${steps.map((s) => `${mark(s)} ${s.title}`).join('\n')}`
    : '';
  return `(Scorpion: continuing the same task.)${status}\nCarry on with the next unfinished step and mark it done with update_plan when it is finished. If you truly need the user's answer to go on, ask and stop. When every step is done and tested, give the final summary.`;
}

// Interactive approval: show Allow/Deny in the chat and wait for the click.
function askUser(info, signal, threadId) {
  return new Promise((resolve) => {
    approvals.set(info.id, resolve);
    approvalThreads.set(info.id, threadId);
    signal.addEventListener('abort', () => resolve(false), { once: true });
    send('chat:event', { threadId, type: 'approval', ...info });
    // Scorpion AI is put away on Scorpion OS: the question waits there, so it is announced.
    if (OS_DESKTOP && win && !win.isDestroyed() && (!win.isVisible() || win.isMinimized()) && Notification.isSupported()) {
      const n = new Notification({ title: 'Scorpion AI needs your answer', body: 'It asks before it goes on. Click to read the question.' });
      n.on('click', () => showView('ai'));
      n.show();
    }
    if (LITE) controlOverlayAt?.task.asking(info.id, true);
  });
}

// ---- media for the Library: short-lived links to files in the library ----
const mediaTokens = new Map(); // token -> { file, expires }
function mediaUrl(file) {
  const token = crypto.randomBytes(12).toString('hex');
  mediaTokens.set(token, { file, expires: Date.now() + 30 * 60 * 1000 });
  return `scorpion://app/media/${token}/${encodeURIComponent(path.basename(file))}`;
}
const MEDIA_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/opus', '.flac': 'audio/flac', '.wav': 'audio/wav' };
// Serves a library file with Range support, so videos can seek.
function serveMedia(request, token) {
  const t = mediaTokens.get(token);
  if (!t || t.expires < Date.now()) return new Response('Gone', { status: 410 });
  const size = fs.statSync(t.file).size;
  const type = MEDIA_TYPES[path.extname(t.file).toLowerCase()] || 'application/octet-stream';
  const m = /bytes=(\d*)-(\d*)/.exec(request.headers.get('range') || '');
  if (!m) return new Response(Readable.toWeb(fs.createReadStream(t.file)), { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(Readable.toWeb(fs.createReadStream(t.file, { start, end })), {
    status: 206, headers: { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' },
  });
}

// Videos and music are decoded by the window (Chromium plays them); the
// library asks for a few frames or 16 kHz sample windows and waits.
const decodeWaiters = new Map();
function decodeInWindow(kind, file) {
  if (!win || win.isDestroyed()) return Promise.reject(new Error('Videos and music need the Scorpion window open'));
  const id = crypto.randomBytes(8).toString('hex');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { decodeWaiters.delete(id); reject(new Error('Decoding took too long')); }, 120000);
    decodeWaiters.set(id, (res) => { clearTimeout(timer); res.error ? reject(new Error(res.error)) : resolve(res); });
    send('library:decode', { id, kind, url: mediaUrl(file) });
  });
}

// What the lock screen may call while Scorpion is locked.
const LOCK_SCREEN_CHANNELS = new Set(['lock:status', 'lock:face', 'lock:pin', 'camera:use', 'window:fullscreen']);
let lockStreak = 0; // consecutive frames that showed the owner
const LIVE_TO_UNLOCK = 0.7; // stricter than DeepFace's plain yes/no, for unlocking

// A camera frame from the page (RGBA) as an image for the face code.
const frameImage = ({ data, width, height }) => ({ data: data instanceof Uint8Array || data instanceof Uint8ClampedArray ? data : new Uint8Array(data), width, height, channels: 4 });

// Live analysis like DeepFace's stream: expression and liveness on every frame
// (small models), age and gender (two 500 MB models) at most every 3 seconds
// for the largest face, reused for the frames in between.
let liveDemo = { at: 0, box: null, age: null, gender: null };
async function describeLive(img, seen) {
  if (!seen.length) return seen;
  const st = insights.insightsStatus();
  const main = seen.reduce((a, b) => (b.box[2] * b.box[3] > a.box[2] * a.box[3] ? b : a));
  const out = await insights.describeFaces(img, seen, { demography: false });
  if (st.demography.installed) {
    if (Date.now() - liveDemo.at > 3000 || !liveDemo.box || faces.boxOverlap(liveDemo.box, main.box) < 0.3) {
      const [d] = await insights.describeFaces(img, [main], { live: false });
      // Same face as before: average with earlier samples, so one odd frame
      // (light, angle, blur) doesn't flip the answer.
      const same = liveDemo.box && faces.boxOverlap(liveDemo.box, main.box) >= 0.3 && liveDemo.gender && d.gender;
      const scores = same ? Object.fromEntries(Object.entries(d.gender.scores).map(([k, v]) => [k, liveDemo.gender.scores[k] * 0.6 + v * 0.4])) : d.gender?.scores;
      const gender = scores ? (([label, score]) => ({ label, score, scores }))(Object.entries(scores).reduce((x, y) => (y[1] > x[1] ? y : x))) : null;
      liveDemo = { at: Date.now(), box: main.box, age: same && d.age != null ? Math.round(liveDemo.age * 0.6 + d.age * 0.4) : d.age, gender };
    }
    for (const f of out) if (faces.boxOverlap(f.box, liveDemo.box) >= 0.3) Object.assign(f, { age: liveDemo.age, gender: liveDemo.gender });
  }
  return out;
}

// Folders allowed until Scorpion quits ("Allow" without "Always allow").
const sessionFolders = new Set();

// The agent needs a folder the user hasn't allowed: ask with a native dialog.
// folder null means there's no workspace yet, so let the user choose one.
async function askFolderAccess({ folder, name, summary }, signal) {
  if (signal.aborted || !win || win.isDestroyed()) return null;
  showWindow();
  if (!folder) {
    const r = await dialog.showMessageBox(win, {
      type: 'question', title: 'Scorpion', noLink: true, buttons: ['Choose folder…', 'Not now'], defaultId: 0, cancelId: 1,
      message: 'Scorpion needs a folder to work in',
      detail: `The agent wants to work with files (${summary}).\n\nChoose the folder it may read and work in. You can change it any time with the folder button in the top bar.`,
    });
    if (r.response !== 0 || signal.aborted) return null;
    const pick = await dialog.showOpenDialog(win, { title: 'Choose the folder Scorpion may work in', properties: ['openDirectory', 'createDirectory'] });
    if (pick.canceled || !pick.filePaths[0]) return null;
    send('settings:changed', store.updateSettings({ workspace: pick.filePaths[0] }));
    return { workspace: pick.filePaths[0] };
  }
  const access = TOOLS[name]?.access;
  const verb = access === 'exec' ? 'run commands in' : access === 'write' ? 'change files in' : 'read files in';
  const broad = folder === path.parse(folder).root || folder === os.homedir();
  const later = access === 'read' || store.getSettings().autoApprove ? '' : '\n\nYou will still be asked before each change or command.';
  const r = await dialog.showMessageBox(win, {
    type: broad ? 'warning' : 'question', title: 'Scorpion', noLink: true, buttons: ['Allow', 'Don\'t allow'], defaultId: 0, cancelId: 1,
    message: `Allow Scorpion to ${verb} this folder?`,
    detail: `${folder}\n\nThe agent wants to: ${summary}\nThis folder is outside your workspace.${broad ? '\n\nThis gives access to everything in it, including all subfolders.' : ''}${later}`,
    checkboxLabel: 'Always allow this folder',
  });
  if (r.response !== 0 || signal.aborted) return null;
  if (r.checkboxChecked) {
    const list = store.getSettings().allowedFolders || [];
    if (!list.includes(folder)) send('settings:changed', store.updateSettings({ allowedFolders: [...list, folder] }));
  } else {
    sessionFolders.add(folder);
  }
  return { folder };
}

// note: for the model only, before the words (what was already done, when this is one step of several).
async function chatSend({ threadId, text, spoken = false, speaker = null, mood = null, note = '' }) {
  const thread = store.getThread(threadId);
  if (!thread) throw new Error('Chat not found');
  // The orb as a voice chat: a spoken question is answered as a conversation (chat mode: no file or command tools; the web only if Online is on).
  const voiceChat = spoken && store.getSettings().orbVoiceOnly !== false;
  const result = await runAgentTurn({ thread, text: note ? `${String(note).slice(0, 1500)}\n${text}` : text, displayText: text, approve: askUser, interactive: true, spoken, speaker, mood, mode: voiceChat ? 'chat' : undefined });
  return { ok: !result.error, error: result.error, stopped: Boolean(result.stopped) };
}

// A scheduled run posts into the schedule's own chat and notifies when done.
async function runScheduled(schedule, reason) {
  let thread = schedule.threadId && store.getThread(schedule.threadId);
  if (!thread) {
    thread = store.createThread();
    thread.title = `Scheduled: ${schedule.name}`;
    thread.agentId = schedule.agentId;
    store.saveThread(thread);
    send('threads:changed');
  }
  thread.agentId = schedule.agentId;
  const workspace = schedule.trigger.type === 'folder' ? schedule.trigger.folder : schedule.workspace || undefined;
  const when = new Date().toLocaleString();
  const result = await runAgentTurn({
    thread,
    text: `[Scheduled task "${schedule.name}" · ${when} · trigger: ${reason}]\n${schedule.prompt}\n\nThis runs unattended: do the task, then reply with a short report.${schedule.allowChanges ? '' : ' You may not change files or run commands in this run.'}`,
    displayText: `Scheduled (${reason})\n${schedule.prompt}`,
    approve: async () => schedule.allowChanges,
    workspace,
    mode: 'build',
  });
  if (Notification.isSupported()) {
    const n = new Notification({
      title: `${result.error ? 'Failed: ' : ''}${schedule.name}`,
      body: (result.error || result.text || 'Done').replace(/[#*`>_]/g, '').trim().slice(0, 180),
      silent: true,
    });
    n.on('click', () => { showWindow(); send('open-thread', thread.id); });
    n.show();
  }
  send('schedules:changed');
  pcEvent('schedule', result.error ? `${schedule.name} failed.` : `${schedule.name} is done.`, result.error ? 'alert' : 'ok');
  return result;
}

// Scorpion stays in the tray when closed while it has background work:
// scheduled agents, check-ins or the phone (Telegram) connection.
function keepsRunning() {
  const s = store.getSettings();
  return scheduler.hasEnabledSchedules() || Boolean(s.heartbeatEnabled) || Boolean(s.telegram?.enabled) || Boolean(rcAvailable && s.remoteControl?.enabled);
}

// Dreaming: once a day, while the computer sits idle and a model is already
// loaded, turn what the user said recently into lasting memories.
let dreaming = false;
async function runDream({ force = false } = {}) {
  const s = store.getSettings();
  if (dreaming || lock.isLocked()) return null;
  // Dreams read your chats unattended, so they only use a model on this
  // computer (or a server on your own network), never a cloud service.
  const chosen = activeSource();
  const src = chosen.remote && remote.isLocalUrl(chosen.baseUrl) ? chosen : { id: 'local', remote: false };
  const ready = src.remote || engine.isChatReady();
  if (!force && (!ready || !dreamDue(s, { last: dreamState().last, idleSeconds: powerMonitor.getSystemIdleTime(), busy: running.size > 0 }))) return null;
  if (!s.memoryEnabled) throw new Error('Turn on memory first (Settings → General → Memory).');
  if (!src.remote && !s.chatModel) throw new Error('Dreaming needs a model on this computer (Models) or a server on your own network.');
  dreaming = true;
  try {
    if (!src.remote && !engine.isChatReady()) await loadChat();
    const entry = await dream({ memory, complete: (req) => completeWith(src, req), skipThreads: [s.heartbeatThreadId].filter(Boolean) });
    if (entry.added.length) send('memory:changed');
    return entry;
  } finally {
    dreaming = false;
  }
}

// Check-ins (heartbeat): review HEARTBEAT.md, notify only when something
// needs the user. An all-clear (HEARTBEAT_OK) is removed from the chat again.
let heartbeatBusy = false;
async function runHeartbeat({ force = false } = {}) {
  const s = store.getSettings();
  const checklist = persona.getChecklist();
  if (heartbeatBusy || !checklist.trim() || lock.isLocked()) return null;
  if (!force && (running.size || !persona.heartbeatDue(s, { lastRun: persona.heartbeatState().lastRun, checklist }))) return null;
  heartbeatBusy = true;
  try {
    let thread = s.heartbeatThreadId && store.getThread(s.heartbeatThreadId);
    if (!thread) {
      thread = store.createThread();
      thread.title = 'Check-ins';
      store.saveThread(thread);
      store.updateSettings({ heartbeatThreadId: thread.id });
      send('threads:changed');
    }
    const before = { messages: thread.messages.length, history: thread.history };
    const result = await runAgentTurn({ thread, text: persona.heartbeatPrompt(checklist), displayText: 'Check-in', approve: async () => false, mode: 'build' });
    const ok = !result.error && persona.isHeartbeatOk(result.text);
    persona.recordHeartbeat(result.error ? 'error' : ok ? 'ok' : 'alert');
    if (ok) {
      thread.messages.length = before.messages;
      thread.history = before.history;
      store.saveThread(thread);
    } else {
      pcEvent('checkin', (result.error || result.text).replace(/[#*`>_]/g, '').trim().slice(0, 160), 'alert');
    }
    if (!ok && Notification.isSupported()) {
      const n = new Notification({ title: result.error ? 'Check-in failed' : 'Scorpion check-in', body: (result.error || result.text).replace(/[#*`>_]/g, '').trim().slice(0, 180), silent: false });
      n.on('click', () => { showWindow(); send('open-thread', thread.id); });
      n.show();
    }
    send('threads:changed');
    return { ok, text: result.text, error: result.error };
  } finally {
    heartbeatBusy = false;
  }
}

// ---------- Scorpion as the Windows desktop ----------
// What Windows runs at sign-in when Scorpion is this account's desktop.
function shellCommand() {
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  return app.isPackaged ? `"${exe}" --shell` : `"${exe}" "${APP_ROOT}" --shell`;
}
async function desktopStatus() {
  if (process.platform !== 'win32') return { supported: false };
  const userShell = await winctl.getUserShell().catch(() => null);
  const exe = (process.env.PORTABLE_EXECUTABLE_FILE || process.execPath).toLowerCase();
  return { supported: true, mode: desktop.shellMode(), userShell, isScorpion: Boolean(userShell && userShell.toLowerCase().includes(exe)), packaged: app.isPackaged, command: shellCommand() };
}

// Program icons for the taskbar, once per program.
const icons = new Map();
async function fileIcon(exe) {
  if (!exe) return null;
  if (!icons.has(exe)) icons.set(exe, await app.getFileIcon(exe, { size: 'normal' }).then((i) => i.toDataURL()).catch(() => null));
  return icons.get(exe);
}

// Folders open in Scorpion's Files screen while it is the desktop, otherwise in
// File Explorer.
function openFolder(p) {
  if (desktop.shellMode() === 'shell') showFolder(p);
  else shell.openPath(p);
}

// The taskbar's power menu: what the user picked, done right away (as in the
// Windows Start menu; programs can still stop a restart to save work).
async function powerAction(action) {
  if (action === 'lock' || action === 'sleep') return winctl.systemControl(action);
  if (action === 'signout') return winctl.signOut();
  if (action === 'restart' || action === 'shutdown') return winctl.powerNow(action);
  if (action === 'hide') { if (process.platform === 'darwin') app.hide(); return; } // the Mac desktop shows; the Dock brings Scorpion back
  if (action === 'explorer') { await desktop.stopShell(); return winctl.explorerRunning().then((on) => on || winctl.startExplorer()); }
  throw new Error('Unknown power action');
}

// The quick shortcut (Settings → General → Orb): brings Scorpion forward with the Launcher — the ask box, your apps and quick places.
// Windows keeps some combinations for itself (Win+Space switches keyboard
// layouts); if the chosen one can't be had, Win+Alt+Space (or Ctrl+Shift+Space) is used.
let summonKey = null;
function registerSummon(accel) {
  if (accel !== undefined) store.updateSettings({ orbShortcut: String(accel || '') });
  if (summonKey) { globalShortcut.unregister(summonKey); summonKey = null; }
  const wanted = store.getSettings().orbShortcut ?? 'Super+Space';
  const to = LITE ? { view: 'orb', search: true } : { view: 'launcher' }; // Scorpion Voice is the orb: it has no chats or pages to jump to
  const summon = () => { showWindow(); if (navReady) send('nav:view', to); else pendingNav = to; };
  for (const key of [wanted, 'Super+Alt+Space', 'Control+Shift+Space'].filter(Boolean)) {
    try { if (globalShortcut.register(key, summon)) { summonKey = key; break; } } catch { /* not a valid combination */ }
  }
  return summonKey;
}

// The taskbar's own settings, with defaults for anything missing. layout:
// 'orbit' (the edge rail) or 'bar'.
function taskbarSettings() {
  const t = store.getSettings().taskbar || {};
  return { pinned: [], links: [], groups: [], combine: true, groupTray: false, labels: true, center: false, size: 'normal', style: 'holo', layout: 'orbit', autoHide: false, ...t, show: { home: true, apps: true, power: true, network: true, battery: true, volume: true, clock: true, notifications: true, mail: true, chat: true, drives: true, settings: true, ...(t.show || {}) } };
}
function setTaskbarLook(t) {
  // Groups hold only apps that are still pinned.
  const s = store.updateSettings({ taskbar: { ...t, groups: cleanGroups(t.groups, t.pinned || []) } });
  send('settings:changed', s);
  desktop.relayout().then((changed) => { if (changed) { desktop.raiseTaskbar(); sendTaskbarInset(); } }).catch((err) => console.error(err));
  desktop.refreshRail(); // auto-hide on or off
  sendTaskbarInset();
  return s;
}

// What the command palette's Write a note, Draw something and Focus timer open (Browse opens your default browser).
const INTENT_APPS = process.platform === 'linux' ? {
  // Scorpion OS's own apps (os/config/packages.list).
  write: { id: 'org.gnome.TextEditor.desktop', name: 'Text Editor', fallback: 'gnome-text-editor' },
  create: { id: 'com.github.maoschanz.drawing.desktop', name: 'Drawing', fallback: 'drawing' },
  focus: { id: 'org.gnome.clocks.desktop', name: 'Clocks (timers)', fallback: 'gnome-clocks' },
} : {
  write: { id: 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App', name: 'Notepad', fallback: 'notepad.exe' },
  create: { id: 'Microsoft.Paint_8wekyb3d8bbwe!App', name: 'Paint', fallback: 'mspaint.exe' },
  focus: { id: 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App', name: 'Clock (focus sessions)' },
};
// The program the system opens for a kind of link (http: your browser, mailto: your mail).
async function openDefault(proto, fallback) {
  const app = await winctl.defaultApp(proto).catch(() => null);
  if (app) return winctl.launchApp(app);
  return shell.openExternal(fallback);
}
async function runIntent(id) {
  const launch = (a) => winctl.launchApp(a, { viaExplorer: desktop.shellMode() !== 'shell' });
  if (id === 'browse') return openDefault('http', process.platform === 'linux' ? 'https://duckduckgo.com' : 'https://www.bing.com');
  const a = INTENT_APPS[id];
  if (!a) throw new Error(`Unknown intent "${id}"`);
  try { return await launch(a); } catch (err) {
    if (!a.fallback) throw err;
    if (process.platform === 'win32') return winctl.runPs(`Start-Process ${winctl.psQuote(a.fallback)}`);
    return winctl.launchApp({ id: a.fallback, name: a.name });
  }
}
// An entry of the shared list (src/shared/intents.js) that the main process
// runs: a system settings page, a safe system control, or an app to open.
async function runNamedIntent(id) {
  const it = findIntent(id, process.platform, { live: process.platform === 'linux' && winctl.isLiveSession() });
  const kind = it?.run?.main;
  // Scorpion OS's updates are Scorpion's own (Settings → This computer).
  if (kind === 'settings' && it.run.arg === 'update' && process.platform === 'linux') return showView('settings', { section: 'system' });
  if (kind === 'settings') return winctl.openSettings(it.run.arg);
  if (kind === 'control' && MAIN_CONTROLS.includes(it.run.arg)) return winctl.systemControl(it.run.arg);
  if (kind === 'app') return runIntent(it.run.arg);
  if (kind === 'install') return winctl.startInstaller();
  throw new Error(`"${id}" isn't something Scorpion can do here.`);
}
let mods = null; // changes to Scorpion kept in the data folder (mods.js)
let modsUnhealthy = false; // the screens crashed during start-up: this start is not marked healthy
let updates = null; // Scorpion OS's updates (updates.js)
let appUpdates = null; // Scorpion's own, on Windows and macOS (app-updates.js)
const ACCESS_FEATURES = ['bigText', 'screenReader', 'keyboard'];
const accessSettings = () => ({ bigText: false, screenReader: false, keyboard: false, ...(store.getSettings().access || {}) });
// Bigger text is Scorpion's zoom plus (Scorpion OS) the system's text size;
// the screen reader and keyboard are the system's own.
// The interface size (Settings → Look): Scorpion's whole window zoomed, plus the bigger text switch (ui-scale.js).
function currentZoom() {
  const size = (() => { try { return screen.getPrimaryDisplay().size; } catch { return { width: 0, height: 0 }; } })();
  return uiZoom({ uiScale: store.getSettings().uiScale, widthPx: size.width, heightPx: size.height, bigText: accessSettings().bigText });
}
async function applyZoom() {
  if (win && !win.isDestroyed()) win.webContents.setZoomFactor(currentZoom());
  if (previewPane && win && !win.isDestroyed()) previewPane.rezoom(win.webContents.getZoomFactor()); // the browser view follows the zoom
  sendTaskbarInset(); // the rail's room is counted in the page's own pixels
  await winctl.textScale(Math.min(2, currentZoom())); // the system's own apps (GTK) follow on Scorpion OS
}
async function applyAccess(a = accessSettings(), only = ACCESS_FEATURES) {
  if (only.includes('bigText')) await applyZoom();
  if (only.includes('screenReader')) {
    if (a.screenReader) app.setAccessibilitySupportEnabled(true);
    await winctl.screenReader(a.screenReader);
  }
  if (only.includes('keyboard')) {
    await winctl.onScreenKeyboard(a.keyboard);
    // Full screen would cover the keyboard (Scorpion OS draws it at the bottom).
    if (a.keyboard && fullMode) setFullMode(false);
  }
}
// A window's native handle as text: 8 bytes on Windows (HWND), 4 on Linux (an X11 id).
const nativeId = (bw) => { const b = bw.getNativeWindowHandle(); return b.length >= 8 ? b.readBigInt64LE().toString() : String(b.readUInt32LE()); };
// Notifications the session received (shell:notifyIn), newest first.
let notifications = [];
const notificationSummary = () => ({ unread: notifications.filter((n) => !n.read).length, total: notifications.length });
function noteWindows(list) {
  // Scorpion OS: full mode is a full-screen window, which hides every other
  // (Windows pulls a focused app into the orb instead). When another app's
  // window takes focus (one opened from the palette, the installer, a
  // terminal), Scorpion leaves full mode so it can be seen.
  if (process.platform === 'linux' && fullMode && list.some((w) => w.active && !w.self)) setFullMode(false);
  if (process.platform === 'linux') { appsOpen = list.some((w) => !w.self && !w.minimized); installing = installerOpen(list); floatSync(); }
}
// Type what I say (Windows, dictation.js): Win+Alt+T (or Ctrl+Alt+T) starts
// or stops it; the page listens and transcribes, the helper types.
let dictation = null;
let orbPet = null; // the orb floating over open apps while Scorpion is the Windows desktop (orb-pet.js)
let dictationKey = null;
function registerDictationKey() {
  if (dictationKey) { globalShortcut.unregister(dictationKey); dictationKey = null; }
  const toggle = () => send('dictation:toggle');
  for (const key of ['Super+Alt+T', 'Control+Alt+T']) {
    try { if (globalShortcut.register(key, toggle)) { dictationKey = key; break; } } catch { /* taken */ }
  }
  return dictationKey;
}

// The look at the open windows (a new app's window fills the screen); set
// up with the IPC handlers, which have the window list.
let watchWindows = () => {};
// Pin an app (a Start menu app id, or a program's path) to the taskbar, or unpin it.
function setPinned({ id, name, on }) {
  const t = taskbarSettings();
  const rest = t.pinned.filter((p) => p.id.toLowerCase() !== String(id).toLowerCase());
  return setTaskbarLook({ ...t, pinned: on ? [...rest, { id: String(id), name: String(name || id) }] : rest });
}
// A program's own name ("Google Chrome" for chrome.exe).
const programName = (exe) => winctl.programName(exe);

// The holographic taskbar whenever Scorpion runs (Settings → General → Windows
// desktop), in place of the Windows taskbar. Scorpion as the desktop has its own.
async function setTaskbarAlwaysOn(on) {
  send('settings:changed', store.updateSettings({ taskbarAlwaysOn: Boolean(on) }));
  const m = desktop.shellMode();
  if (on && !m) await desktop.startShell('bar');
  else if (!on && m === 'bar') await desktop.stopShell();
  desktop.raiseTaskbar();
  sendTaskbarInset();
  return desktopStatus();
}

function registerIpc() {
  const h = (channel, fn) => {
    const guarded = (arg) => {
      if (lock.isLocked() && !LOCK_SCREEN_CHANNELS.has(channel)) throw new Error('Scorpion is locked');
      return fn(arg);
    };
    handlers[channel] = guarded;
    ipcMain.handle(channel, (_e, arg) => guarded(arg));
  };

  h('app:state', state);
  // ---- skills ----
  h('skills:list', () => skills.listSkills());
  h('skills:get', (name) => skills.getSkill(name));
  h('skills:save', (input) => { skills.saveSkill(input || {}); return skills.listSkills(); });
  h('skills:delete', (name) => { skills.deleteSkill(name); return skills.listSkills(); });
  h('skills:undo', (name) => { skills.undoSkill(name); return skills.listSkills(); });
  h('skills:enable', ({ name, on }) => { skills.setSkillEnabled(name, on); return skills.listSkills(); });
  h('skills:import', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a skill folder (with a SKILL.md) or a folder of skills', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { imported: [], skills: skills.listSkills() };
    return { imported: skills.importSkills(r.filePaths[0]), skills: skills.listSkills() };
  });
  h('skills:openFolder', () => shell.openPath(skills.skillsFolder()));
  // ---- personality and check-ins ----
  h('persona:get', () => ({ soul: persona.getSoul(), checklist: persona.getChecklist(), heartbeat: persona.heartbeatState() }));
  h('persona:saveSoul', (text) => persona.saveSoul(text));
  h('persona:saveChecklist', (text) => persona.saveChecklist(text));
  h('persona:checkNow', () => runHeartbeat({ force: true }));
  // ---- dreaming and standing intents ----
  h('memory:dreams', () => dreamState());
  h('memory:dreamNow', () => runDream({ force: true }));
  h('intents:list', () => memory.listIntents());
  h('intents:delete', (id) => { memory.cancelIntent(id); return memory.listIntents(); });
  // ---- model sources ----
  h('sources:presets', () => remote.PRESETS);
  h('sources:save', ({ provider, key }) => {
    const s = store.getSettings();
    const list = s.providers || [];
    const preset = remote.PRESETS[provider.kind] || remote.PRESETS.custom;
    const clean = {
      id: provider.id || store.newId(),
      kind: remote.PRESETS[provider.kind] ? provider.kind : 'custom',
      name: String(provider.name || preset.name).slice(0, 60),
      baseUrl: String(provider.baseUrl || preset.baseUrl).trim(),
      model: String(provider.model || '').trim(),
      contextSize: Math.max(2048, Number(provider.contextSize) || 32768),
    };
    if (!/^https?:\/\//.test(clean.baseUrl)) throw new Error('The server address must start with http:// or https://');
    if (key !== undefined && key !== null) secrets.setSecret(`provider:${clean.id}`, key); // '' removes it
    const next = list.some((p) => p.id === clean.id) ? list.map((p) => (p.id === clean.id ? clean : p)) : [...list, clean];
    send('settings:changed', store.updateSettings({ providers: next }));
    return sourcesView();
  });
  h('sources:delete', (id) => {
    const s = store.getSettings();
    secrets.setSecret(`provider:${id}`, null);
    send('settings:changed', store.updateSettings({
      providers: (s.providers || []).filter((p) => p.id !== id),
      chatSource: s.chatSource === id ? 'local' : s.chatSource,
      fallbackSource: s.fallbackSource === id ? null : s.fallbackSource,
    }));
    return sourcesView();
  });
  h('sources:models', async ({ id, provider, key }) => {
    const p = id ? sourceById(id) : provider;
    if (!p) throw new Error('Unknown source');
    return remote.listRemoteModels(p, key || (id ? providerKey(p) : null));
  });
  // ---- remote control ----
  const rcOff = { state: 'off', enabled: false, lan: false, urls: [], devices: [], log: [], pairing: null, session: null, waiting: null, error: rcAvailable ? null : 'Remote control works on Windows and Mac.' };
  h('rc:status', () => (rcAvailable ? getRc().status() : rcOff));
  h('rc:save', async ({ enabled, lan, port } = {}) => {
    const r = getRc();
    const patch = {};
    if (enabled !== undefined) patch.enabled = Boolean(enabled);
    if (lan !== undefined) patch.lan = Boolean(lan);
    if (port !== undefined) {
      const n = Number(port);
      if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('Pick a port from 1024 to 65535.');
      patch.port = n;
    }
    send('settings:changed', store.updateSettings({ remoteControl: { ...rcSettings(), ...patch } }));
    ensureTrayHint();
    return r.start();
  });
  h('rc:pair', () => { getRc().startPairing(); return getRc().status(); });
  h('rc:cancelPair', () => { getRc().cancelPairing(); return getRc().status(); });
  h('rc:remove', (id) => { getRc().removeDevice(String(id)); return getRc().status(); });
  h('rc:unattended', ({ id, on }) => { getRc().setUnattended(String(id), Boolean(on)); return getRc().status(); });
  h('rc:end', () => { getRc().endSession('ended from this computer'); return getRc().status(); });
  // ---- phone (Telegram) ----
  h('telegram:status', () => telegramView());
  h('telegram:save', async ({ token, enabled }) => {
    if (token !== undefined && token !== null) {
      const t = String(token).trim();
      if (t && !/^\d+:[\w-]{30,}$/.test(t)) throw new Error('That doesn\'t look like a bot token. It looks like 123456789:ABCdef… (from @BotFather).');
      secrets.setSecret('telegram:token', t);
    }
    if (enabled !== undefined) updateTelegram({ enabled: Boolean(enabled) });
    ensureTrayHint();
    return startTelegram();
  });
  h('telegram:approve', (chatId) => {
    const t = tgSettings();
    const p = t.pending.find((x) => x.chatId === chatId);
    if (!p) throw new Error('That request is gone');
    updateTelegram({ pending: t.pending.filter((x) => x !== p), allowed: [...t.allowed.filter((a) => a.chatId !== chatId), { chatId, name: p.name, username: p.username, threadId: null }] });
    tg?.send(chatId, 'You are approved. Ask me anything.').catch(() => {});
    return telegramView();
  });
  h('telegram:deny', (chatId) => { updateTelegram({ pending: tgSettings().pending.filter((x) => x.chatId !== chatId) }); return telegramView(); });
  h('telegram:remove', (chatId) => { updateTelegram({ allowed: tgSettings().allowed.filter((a) => a.chatId !== chatId) }); return telegramView(); });
  // ---- the agent's browser ----
  h('browser:show', () => { browser().show(); return true; });
  h('browser:close', () => { browserPane.close(); return true; });
  h('browser:clear', async () => { await browser().clearData(); return true; });
  // ---- MCP tool servers ----
  h('mcp:list', () => mcpView());
  h('mcp:save', async ({ server, env, headers }) => {
    const list = store.getSettings().mcpServers || [];
    const clean = {
      id: server.id || store.newId(),
      name: String(server.name || '').trim().slice(0, 40),
      transport: ['stdio', 'http', 'sse'].includes(server.transport) ? server.transport : 'stdio',
      command: String(server.command || '').trim(),
      args: String(server.args || '').trim(),
      url: String(server.url || '').trim(),
      enabled: server.enabled !== false,
      trusted: Boolean(server.trusted),
    };
    if (!clean.name) throw new Error('Give the server a name');
    if (clean.transport === 'stdio' && !clean.command) throw new Error('Enter the command that starts the server (for example npx)');
    if (clean.transport !== 'stdio' && !/^https?:\/\//.test(clean.url)) throw new Error('Enter the server URL (http:// or https://)');
    if (list.some((s) => s.id !== clean.id && mcp.serverKey(s.name) === mcp.serverKey(clean.name))) throw new Error('Another server already has that name');
    if (env !== undefined && env !== null) secrets.setSecret(`mcp:${clean.id}:env`, env);
    if (headers !== undefined && headers !== null) secrets.setSecret(`mcp:${clean.id}:headers`, headers);
    const next = list.some((s) => s.id === clean.id) ? list.map((s) => (s.id === clean.id ? clean : s)) : [...list, clean];
    send('settings:changed', store.updateSettings({ mcpServers: next }));
    if (clean.enabled) await connectMcp(clean); else await mcp.disconnect(clean.id);
    return mcpView();
  });
  h('mcp:delete', async (id) => {
    await mcp.disconnect(id);
    secrets.setSecret(`mcp:${id}:env`, null);
    secrets.setSecret(`mcp:${id}:headers`, null);
    send('settings:changed', store.updateSettings({ mcpServers: (store.getSettings().mcpServers || []).filter((s) => s.id !== id) }));
    return mcpView();
  });
  h('mcp:reconnect', async (id) => {
    const s = (store.getSettings().mcpServers || []).find((x) => x.id === id);
    if (s) await connectMcp(s);
    return mcpView();
  });
  // ---- Decepticon red-team tools (Security Lab; a local build only) ----
  // Scorpion only connects to a Decepticon server the user runs themselves on
  // this computer. It installs nothing, runs nothing, and never picks a target.
  // The whole block is absent from released builds (SECTOOLS is false there).
  if (SECTOOLS && decepticon) {
    h('decepticon:status', () => decepticon.status(store.getSettings()));
    h('decepticon:save', (url) => {
      const clean = String(url || '').trim();
      if (clean) decepticon.normalizeUrl(clean); // reject a non-local address up front
      send('settings:changed', store.updateSettings({ decepticonUrl: clean }));
      return decepticon.status(store.getSettings());
    });
    h('decepticon:connect', async (url) => {
      if (!store.getSettings().decepticon) throw new Error('Turn on the Decepticon tools first.');
      const target = String(url || '').trim() || store.getSettings().decepticonUrl;
      return decepticon.connect(target);
    });
    h('decepticon:open', (url) => {
      if (!store.getSettings().decepticon) return false;
      const origin = decepticon.normalizeUrl(url || store.getSettings().decepticonUrl);
      return openLink(origin); // Decepticon's own interface, in Scorpion's browser pane
    });
    // The Security Lab's live run: stream each step to the renderer. Only one run
    // at a time; a second start stops the first. The user names the target.
    h('decepticon:run', async ({ task, agent, url } = {}) => {
      if (!store.getSettings().decepticon) throw new Error('Turn on the Decepticon tools first.');
      labRun?.ctrl.abort();
      const ctrl = new AbortController();
      const run = { ctrl, resolveGate: null };
      labRun = run;
      const runId = Date.now();
      send('decepticon:event', { runId, phase: 'start', agent: String(agent || 'decepticon') });
      try {
        const r = await decepticon.streamRunGated({
          url: url || store.getSettings().decepticonUrl, task, agent, signal: ctrl.signal,
          onEvent: (ev) => send('decepticon:event', { runId, phase: 'step', type: ev.type, text: ev.text }),
          // Paused before an escalating stage: tell the Lab and wait for the operator
          // to approve (resume) or stop. A stopped/replaced run resolves to 'stop'.
          onGate: ({ stage }) => new Promise((resolve) => {
            if (labRun !== run || ctrl.signal.aborted) return resolve('stop');
            run.resolveGate = resolve;
            send('decepticon:event', { runId, phase: 'gate', stage: String(stage || '') });
          }),
        });
        logUnrestricted({ name: 'decepticon', summary: `ran ${r.graph}${r.gated ? ' (gated)' : ''}`, args: {} });
        send('decepticon:event', { runId, phase: 'done', text: r.text });
        return { ok: true, runId, gated: r.gated };
      } catch (err) {
        const stopped = ctrl.signal.aborted;
        send('decepticon:event', { runId, phase: stopped ? 'stopped' : 'error', text: stopped ? 'Stopped.' : (err?.message || 'The run failed.') });
        if (stopped) return { ok: false, stopped: true, runId };
        throw err;
      } finally {
        if (labRun === run) labRun = null;
      }
    });
    // Approve the stage the run is paused before, so it resumes.
    h('decepticon:approve', () => { const g = labRun?.resolveGate; if (!g) return false; labRun.resolveGate = null; g('approve'); return true; });
    h('decepticon:stop', () => {
      const g = labRun?.resolveGate; if (g) { labRun.resolveGate = null; g('stop'); }
      labRun?.ctrl.abort(); labRun = null; return true;
    });
  }
  h('sources:test', async (id) => {
    const p = sourceById(id);
    if (!p?.remote) throw new Error('Unknown source');
    const started = Date.now();
    const text = await remote.remoteComplete({ provider: p, apiKey: providerKey(p), systemPrompt: 'Reply with one short sentence.', text: 'Say hello.', maxTokens: 30, signal: AbortSignal.timeout(60000) });
    return { text: text.trim().slice(0, 200), ms: Date.now() - started };
  });
  // ---- media library ----
  h('library:status', () => library.libraryStatus());
  h('library:addFolder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a folder of photos, videos or music', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return library.libraryStatus();
    library.addFolder(r.filePaths[0]);
    library.scan().catch(() => {});
    return library.libraryStatus();
  });
  h('library:removeFolder', (folder) => { library.removeFolder(folder); return library.libraryStatus(); });
  h('library:setFeatures', (patch) => { library.setFeatures(patch); library.scan().catch(() => {}); return library.libraryStatus(); });
  // Downloads what the enabled features need (CLIP, the audio model, faces).
  h('library:install', async () => {
    const f = library.libraryStatus().features;
    const keys = [];
    if (f.objects || f.landmarks || f.video) keys.push('clip');
    if (f.music) keys.push('audio');
    const facesNeeded = f.faces && !faces.faceStatus().installed;
    const total = keys.reduce((n, k) => n + (mediaModelStatus()[k].installed ? 0 : mediaModelStatus()[k].bytes), 0) + (facesNeeded ? faces.FACE_DOWNLOAD_BYTES : 0);
    let base = 0;
    await installMediaModels(keys, (p) => { if (!p.done) send('library:download', { loaded: base + p.loaded, total }); });
    base = total - (facesNeeded ? faces.FACE_DOWNLOAD_BYTES : 0);
    if (facesNeeded) await faces.installFaces((p) => { if (!p.done) send('library:download', { loaded: base + p.loaded, total }); });
    send('library:download', { done: true });
    library.scan().catch(() => {});
    return library.libraryStatus();
  });
  h('library:installVision', async () => { await installVision((p) => send('library:download', p)); return library.libraryStatus(); });
  h('library:uninstallVision', async () => { await uninstallVision(); return library.libraryStatus(); });
  h('library:uninstallModels', async () => { library.stopScan(); await uninstallMediaModels(); return library.libraryStatus(); });
  h('library:scan', () => { library.scan().catch(() => {}); return library.libraryStatus(); });
  h('library:pause', (on) => { library.pauseScan(on); return library.libraryStatus(); });
  h('library:clear', () => { library.stopScan(); library.clearLibrary(); return library.libraryStatus(); });
  h('library:search', (q) => library.searchLibrary(q || {}));
  h('library:tags', () => library.tagCloud());
  h('library:clusters', async () => Promise.all(library.faceClusters().slice(0, 40).map(async (c) => ({
    id: c.id, count: c.count, photos: c.photos,
    faces: await Promise.all(c.sample.slice(0, 3).map((s) => library.faceCrop(s.path, s.box).catch(() => null))),
  }))));
  h('library:nameCluster', ({ id, name }) => library.nameCluster(id, name));
  h('library:mediaUrl', (file) => (library.itemInfo(file) ? mediaUrl(file) : null));
  h('library:open', (file) => (library.itemInfo(file) ? shell.openPath(file) : 'Not in the library'));
  h('library:reveal', (file) => { if (library.itemInfo(file)) shell.showItemInFolder(file); return true; });
  h('library:setLimits', (patch) => { library.setLimits(patch || {}); return library.libraryStatus(); });
  h('library:resetFeature', (key) => { const s = library.resetFeature(key); library.scan().catch(() => {}); return s; });
  h('library:share', (mode) => library.setShareMode(mode));
  h('library:shareAll', () => library.shareAll());
  h('library:unshareAll', () => library.unshareAll());
  // Face corrections (crops are made here; the page only shows them).
  const withCrops = (list) => Promise.all(list.map(async (f) => ({ ...f, crop: await library.faceCrop(f.path, f.box).catch(() => null) })));
  h('library:personFaces', (id) => withCrops(library.personFaces(id).slice(0, 80)));
  h('library:unassigned', () => withCrops(library.unassignedFaces(60)));
  h('library:setFace', (req) => library.setFace(req));
  h('library:mergePeople', ({ from, into }) => library.mergePeople(from, into));
  h('library:decoded', (res) => { decodeWaiters.get(res?.id)?.(res); decodeWaiters.delete(res?.id); return true; });
  h('faces:install', async () => {
    await faces.installFaces((p) => send('faces:download', p));
    return faces.faceStatus();
  });
  h('faces:uninstall', async () => { await faces.uninstallFaces(); return faces.faceStatus(); });
  h('faces:pickPhotos', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose clear photos of this person', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }] });
    return r.canceled ? [] : r.filePaths;
  });
  h('faces:enroll', (req) => faces.enroll(req));
  h('faces:remove', (id) => { faces.removePerson(id); return faces.faceStatus(); });
  h('faces:rename', ({ id, name }) => { faces.renamePerson(id, name); return faces.faceStatus(); });
  h('faces:setOwner', ({ id, owner }) => { faces.setOwner(id, owner); return faces.faceStatus(); });
  h('faces:frame', async (frame) => {
    const img = frameImage(frame);
    const seen = (await faces.analyzeImage(img)).map(({ print, ...f }) => f);
    return store.getSettings().faceInsightsLive === false ? seen : describeLive(img, seen);
  });
  h('insights:install', async (pack) => {
    await insights.installInsights(pack, (p) => send('insights:download', { ...p, pack }));
    return insights.insightsStatus();
  });
  h('insights:uninstall', (pack) => insights.uninstallInsights(pack));
  // Face lock. While locked only these work (see LOCK_SCREEN_CHANNELS).
  h('lock:status', () => lock.lockStatus());
  h('lock:face', async (frame) => {
    const img = frameImage(frame);
    const seen = await faces.analyzeImage(img);
    let owner = seen.find((f) => f.person?.owner && f.person.similarity >= faces.UNLOCK);
    // Liveness (from DeepFace): a printed photo or a screen of the owner doesn't unlock.
    let fake = false;
    if (owner && store.getSettings().lockLiveness !== false && insights.insightsStatus().insights.installed) {
      const live = await insights.liveness(img, owner.box);
      if (!live || !live.real || live.score < LIVE_TO_UNLOCK) { fake = true; owner = null; }
    }
    lockStreak = owner ? lockStreak + 1 : 0;
    if (lockStreak >= 2) { lock.unlock(); lockStreak = 0; }
    return { unlocked: !lock.isLocked(), fake, faces: seen.map((f) => ({ box: f.box, known: Boolean(f.person?.owner) })) };
  });
  h('lock:pin', (pin) => { if (lock.checkPin(pin)) lock.unlock(); return { unlocked: !lock.isLocked() }; });
  h('lock:setPin', (pin) => { lock.setPin(pin); return lock.lockStatus(); });
  h('lock:enable', (on) => {
    if (on && !faces.listPeople().some((p) => p.owner)) throw new Error('Add yourself in People and mark yourself as the owner first.');
    lock.setEnabled(on);
    return lock.lockStatus();
  });
  h('lock:now', () => { const locked = lock.lockNow(); if (locked) { appWindows?.close(); for (const w of pageWins.values()) w.close(); } return locked; }); // a lock hides the files and pages too
  // A test start (scripts/smoke-test.mjs): Scorpion Voice fetches its voice and model by itself the first time, over 1 GB.
  const mayDownload = () => { if (process.env.SCORPION_NO_DOWNLOADS) throw new Error('Downloads are off for this start.'); };
  h('voice:install', async () => {
    mayDownload();
    await voice.installVoice((p) => send('voice:download', p));
    return voice.voiceStatus();
  });
  // The orb just opened: its prompt and tools are read now, on the model it will talk with.
  // Which model the orb answers with (Settings → General → Orb says so).
  h('orb:model', async () => {
    const p = await voiceModelPath({ orb: true });
    const chat = await effectiveChatModel();
    const list = models.listLocalModels(modelEnv());
    return { name: p ? list.find((m) => m.path === p)?.name || null : null, chat: list.find((m) => m.path === chat)?.name || null };
  });
  h('orb:warm', () => { warmUp({ spoken: true, orb: true }).catch(() => {}); return true; });
  h('voice:warm', () => { voice.warmUp(store.getSettings().voiceLanguage, store.getSettings().listenQuality); warmUp({ spoken: true }).catch(() => {}); return true; });
  h('voice:installFast', async () => {
    await voice.installFastVoice((p) => send('voice:download', { ...p, fast: true }));
    return voice.voiceStatus();
  });
  h('voice:installLanguage', async (lang) => {
    await voice.installLanguageVoice(lang, (p) => send('voice:download', { ...p, lang }));
    return voice.voiceStatus();
  });
  h('voice:uninstall', async () => { await voice.uninstallVoice(); return voice.voiceStatus(); });
  h('voice:transcribe', async (pcm) => voice.transcribe(pcm, store.getSettings().voiceLanguage, { listener: store.getSettings().listenQuality }));
  h('voice:installListener', async (level) => {
    await voice.installListener(level, (p) => send('voice:download', { ...p, listener: level }));
    return voice.voiceStatus();
  });
  // An audio file in a copy of your own voice (voice-copy.js). Adding a voice listens with the installed recognizer: the text must have been read aloud.
  h('voicecopy:status', () => voiceCopy.voiceCopyStatus());
  h('voicecopy:install', () => { mayDownload(); return voiceCopy.installVoiceCopy((p) => send('voicecopy:progress', { ...p, phase: 'download' })); });
  h('voicecopy:uninstall', () => voiceCopy.uninstallVoiceCopy());
  h('voicecopy:passage', () => voiceCopy.newPassage());
  h('voicecopy:add', (v) => voiceCopy.addVoice(v || {}, (pcm) => voice.transcribe(pcm, 'en', { listener: store.getSettings().listenQuality })));
  h('voicecopy:remove', (id) => voiceCopy.removeVoice(id));
  h('voicecopy:make', async ({ text, voice: who, name } = {}) => {
    const r = await voiceCopy.makeSpeech({ text, voice: who, name, folder: app.getPath('music') }, { onProgress: (p) => send('voicecopy:progress', { ...p, phase: 'speech' }) });
    lastSpeechFile = r.file;
    return r;
  });
  h('voicecopy:stop', () => { voiceCopy.stopSpeech(); return true; });
  h('voicecopy:open', async (reveal) => { // only the file made last: no path comes from the page
    if (!lastSpeechFile || !fs.existsSync(lastSpeechFile)) throw new Error('That file is no longer there.');
    if (reveal) shell.showItemInFolder(lastSpeechFile); else await shell.openPath(lastSpeechFile);
    return true;
  });
  h('voice:speak', async (text) => {
    const s = store.getSettings();
    // the voice chosen for this language (English: voiceName); a language without a choice uses its first voice
    return voice.speak(text, { voice: s.languageVoices?.[s.voiceLanguage] || s.voiceName, speed: s.voiceSpeed, language: s.voiceLanguage });
  });
  // macOS asks the user once; Windows uses its own privacy setting.
  // Interact takes over the whole screen (no title bar or taskbar).
  h('window:fullscreen', (on) => {
    if (win && !win.isDestroyed() && !fullMode && !LITE) win.setFullScreen(Boolean(on));
    return Boolean(win?.isFullScreen());
  });
  h('window:fullMode', (on) => setFullMode(on));
  h('window:isFullMode', () => fullMode && Boolean(win?.isFullScreen()));
  h('desktop:wallpaper', () => desktopWallpaper().catch(() => null));
  h('desktop:background', () => desktopBackground().catch(() => null));
  h('desktop:backgrounds', () => backgroundList());
  h('desktop:addBackgrounds', () => addBackgrounds());
  h('desktop:setBackground', (file) => setBackground(String(file || '')));
  h('desktop:removeBackground', (file) => { store.updateSettings({ backgrounds: (store.getSettings().backgrounds || []).filter((p) => p !== file) }); send('settings:changed', store.getSettings()); return backgroundList(); });
  // A picture of the user's own for full mode's background.
  h('desktop:pickWallpaper', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a picture for the background in full screen', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }] });
    if (r.canceled || !r.filePaths[0]) return store.getSettings();
    const s = store.updateSettings({ fullWallpaper: r.filePaths[0] });
    send('settings:changed', s);
    return s;
  });
  // The orb's Minimize on Windows: the window steps aside.
  h('window:minimize', () => {
    if (!win || win.isDestroyed()) return false;
    if (fullMode) setFullMode(false);
    win.minimize();
    return true;
  });
  h('voice:micAccess', async () => {
    if (process.platform !== 'darwin') return true;
    if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return true;
    return systemPreferences.askForMediaAccess('microphone');
  });
  h('gestures:install', async () => {
    await gestures.installGestures((p) => send('gestures:download', p));
    return gestures.gesturesStatus();
  });
  h('gestures:loaded', () => gestures.markLoaded());
  h('gestures:uninstall', () => gestures.uninstallGestures());
  // The camera is allowed only while gestures are on. macOS asks the user
  // once; Windows uses its own privacy setting.
  h('gestures:camera', (on) => useCamera('gestures', on));
  h('camera:use', ({ reason, on }) => useCamera(String(reason), on));
  async function useCamera(reason, on) {
    if (on) cameraUsers.add(reason); else cameraUsers.delete(reason);
    cameraAllowed = cameraUsers.size > 0;
    if (!on || process.platform !== 'darwin') return true;
    if (systemPreferences.getMediaAccessStatus('camera') === 'granted') return true;
    return systemPreferences.askForMediaAccess('camera');
  }
  // A change of settings, from the Settings screen or from Scorpion's AI (change_setting, scorpion_models: deferModel, so the model
  // it is answering with is swapped only once the answer has ended, by runAgentTurn).
  applySettings = async (patch, { deferModel = false } = {}) => {
    if (patch && 'remoteControl' in patch) { patch = { ...patch }; delete patch.remoteControl; } // only Settings → Connections (rc:*) changes it, with its warnings
    // Other computers (Scorpion Voice): the typed list becomes the valid saved hosts, nothing else is ever reachable.
    if (patch && 'sshHostsText' in patch) patch = { ...patch, sshHostsText: String(patch.sshHostsText || '').slice(0, 4000), sshHosts: parseHosts(patch.sshHostsText) };
    if (patch && 'orbFloat' in patch) setTimeout(floatSync, 0); // once it is saved
    const before = store.getSettings();
    const modelChange = (patch.chatModel && patch.chatModel !== before.chatModel) || (patch.modelAuto === true && before.modelAuto === false)
      || (patch.contextSize && patch.contextSize !== before.contextSize) || (patch.gpuLayers !== undefined && patch.gpuLayers !== before.gpuLayers) || (patch.parallelChats !== undefined && patch.parallelChats !== before.parallelChats);
    if (deferModel && modelChange && running.size) {
      if (patch.chatModel && patch.chatModel !== before.chatModel && !('modelAuto' in patch)) patch = { ...patch, modelAuto: false };
      const next = store.updateSettings(patch);
      reloadAfterTurn = true;
      send('settings:changed', next);
      return next;
    }
    // Choosing a model by hand keeps it (until Auto is chosen again).
    if (patch.chatModel && patch.chatModel !== before.chatModel && !('modelAuto' in patch)) patch = { ...patch, modelAuto: false };
    if (patch.modelAuto === true && before.modelAuto === false) await autoPickModel().catch(() => {});
    const next = store.updateSettings(patch);
    // Scorpion Voice: a new voice language may need another model (Haitian Creole needs Qwen3.5 4B).
    if (LITE && patch.voiceLanguage && patch.voiceLanguage !== before.voiceLanguage && next.modelAuto !== false && !running.size && await autoPickModel().catch(() => false)) loadChat().catch(() => {});
    if (patch.modelAuto === true && next.chatModel && next.chatModel !== before.chatModel) loadChat().catch(() => {});
    if ((patch.glass !== undefined && patch.glass !== before.glass) || (patch.theme && patch.theme !== before.theme)) applyGlass();
    if (patch.chatModel && patch.chatModel !== before.chatModel) loadChat().catch(() => {});
    else if (((patch.contextSize && patch.contextSize !== before.contextSize) || (patch.gpuLayers !== undefined && patch.gpuLayers !== before.gpuLayers) || (patch.parallelChats !== undefined && patch.parallelChats !== before.parallelChats)) && engine.isChatReady()) {
      await engine.unloadChatModel();
      loadChat().catch(() => {});
    }
    ensureTrayHint(); // check-ins turned on: keep running in the tray when closed
    if ('performance' in patch || 'performanceOnBattery' in patch) applyPerf();
    if ('railAway' in patch) desktop.refreshRail();
    if ('uiScale' in patch) applyZoom().catch((err) => console.error('interface size:', err.message));
    // The taskbar customized in Settings: the rail, its room and its pages follow.
    if ('taskbar' in patch) {
      desktop.relayout().then((changed) => { if (changed) desktop.raiseTaskbar(); }).catch((err) => console.error(err));
      desktop.refreshRail();
      sendTaskbarInset();
    }
    if (['taskbar', 'railAway', 'appsFull', 'notifyTimeout', 'startRecent', 'orbBubbles', 'orbTiles', 'orbCaptions', 'orbTitle', 'fonts', 'access', 'sidemenu'].some((k) => k in patch) || pageWins.size) send('settings:changed', next);
    if (desktop.hosted() && ('fonts' in patch || 'access' in patch)) { try { applyOsFonts(next.fonts, { stillness: next.access?.stillness === true }); } catch (err) { console.error('fonts:', err.message); } }
    if (desktop.hosted() && ('theme' in patch || 'access' in patch)) { try { applyOsFrames(next); } catch (err) { console.error('window frames:', err.message); } }
    if ('appsFull' in patch) watchWindows();
    return next;
  };
  h('settings:update', (patch) => applySettings(patch));

  h('model:load', () => loadChat());
  h('model:download', async (id) => {
    mayDownload();
    const file = await models.downloadModel(id, (p) => send('model:download', p));
    const item = models.CATALOG.find((m) => m.id === id);
    const s = store.getSettings();
    if (item.kind === 'embedding' && !s.embedModel) store.updateSettings({ embedModel: file });
    if (item.kind === 'chat' && !s.chatModel) { store.updateSettings({ chatModel: file }); loadChat().catch(() => {}); }
    return file;
  });
  h('model:cancelDownload', (id) => models.cancelDownload(id));
  h('model:import', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Import a GGUF model', filters: [{ name: 'GGUF model', extensions: ['gguf'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const usable = await engine.checkModelFile(r.filePaths[0]);
    if (!usable.ok) throw new Error(usable.reason);
    return models.importModel(r.filePaths[0]);
  });
  h('model:delete', (file) => uninstall(file));
  // Models found on this computer (Models → Scan this computer): the search, and what to do with a find.
  // Nothing is copied or changed by the search itself.
  let modelScan = null;
  h('models:scan', async ({ where = 'common' } = {}) => {
    if (modelScan) throw new Error('A search is already running');
    modelScan = new AbortController();
    const known = new Set(models.listLocalModels(modelEnv()).map((m) => m.path));
    const roots = where === 'all' ? wholeComputerRoots() : commonFolders();
    try {
      const r = await scanForModels({ roots, known, signal: modelScan.signal, maxMs: where === 'all' ? 240_000 : 60_000, onProgress: (p) => send('models:scan', p) });
      return { ...r, where, searched: roots.length };
    } finally { modelScan = null; }
  });
  h('models:scanStop', () => { modelScan?.abort(); return true; });
  // Use a found model where it is (the file is never moved, copied or deleted).
  h('models:link', async ({ path: file, name }) => {
    if (!file || !fs.existsSync(file) || !isGguf(file)) throw new Error('That is not a model file (GGUF)');
    const usable = await engine.checkModelFile(file);
    if (!usable.ok) throw new Error(usable.reason);
    const list = store.getSettings().modelFiles || [];
    if (!list.some((l) => l.path === file)) store.updateSettings({ modelFiles: [...list, { path: file, ...(name ? { name: String(name).slice(0, 80) } : {}) }] });
    return true;
  });
  // Stop listing one. Only the list changes: the file stays where it is.
  h('models:unlink', async (file) => {
    const s = store.getSettings();
    if (s.chatModel === file) { await engine.unloadChatModel(); store.updateSettings({ chatModel: null }); }
    if (s.embedModel === file) store.updateSettings({ embedModel: null });
    store.updateSettings({ modelFiles: (s.modelFiles || []).filter((l) => l.path !== file) });
    await autoSelectModels();
    send('model:status', { loading: false, info: await engine.engineInfo() });
    return true;
  });
  // Copy a found model into Scorpion's own folder.
  h('models:copyIn', async ({ path: file, name }) => {
    if (!file || !fs.existsSync(file) || !isGguf(file)) throw new Error('That is not a model file (GGUF)');
    const usable = await engine.checkModelFile(file);
    if (!usable.ok) throw new Error(usable.reason);
    return models.importModel(file, /\.gguf$/i.test(file) ? null : name || 'model');
  });
  h('model:uninstallCatalog', (id) => {
    const item = models.CATALOG.find((c) => c.id === id);
    const local = item && models.findInstalled(item, models.listLocalModels(modelEnv()));
    if (!local) throw new Error('That model is not installed');
    return uninstall(local.path);
  });
  // Reinstall = fresh copy: remove the file, then download it again.
  h('model:reinstall', async (id) => {
    const item = models.CATALOG.find((c) => c.id === id);
    const local = item && models.findInstalled(item, models.listLocalModels(modelEnv()));
    const wasChat = local && store.getSettings().chatModel === local.path;
    if (local) await uninstall(local.path, { pickNext: false });
    const file = await models.downloadModel(id, (p) => send('model:download', p));
    if (wasChat || !store.getSettings().chatModel) { store.updateSettings({ [item.kind === 'embedding' ? 'embedModel' : 'chatModel']: file }); if (item.kind === 'chat') loadChat().catch(() => {}); }
    return file;
  });

  h('workspace:choose', async (threadId) => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose the folder Scorpion may work in', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return store.getSettings();
    const w = workspaces.addWorkspace(r.filePaths[0]);
    const next = workspaces.useWorkspace(w.id);
    const t = typeof threadId === 'string' && store.getThread(threadId);
    if (t) { t.workspace = w.path; store.saveThread(t); }
    return next;
  });
  // ---- workspaces and the home screen ----
  h('workspaces:list', () => workspaces.listWorkspaces());
  h('workspaces:add', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Add a workspace folder', properties: ['openDirectory', 'createDirectory'] });
    if (!r.canceled && r.filePaths[0]) workspaces.addWorkspace(r.filePaths[0]);
    return workspaces.listWorkspaces();
  });
  h('workspaces:use', (id) => { send('settings:changed', workspaces.useWorkspace(id)); return workspaces.listWorkspaces(); });
  h('workspaces:rename', ({ id, name }) => { workspaces.renameWorkspace(id, name); return workspaces.listWorkspaces(); });
  h('workspaces:remove', (id) => { workspaces.removeWorkspace(id); send('settings:changed', store.getSettings()); return workspaces.listWorkspaces(); });
  h('workspaces:open', (id) => { const w = workspaces.findWorkspace(id); if (w) openFolder(w.path); return true; });
  h('home:get', () => ({
    workspaces: workspaces.listWorkspaces(),
    activity: recentActivity({ threads: store.listThreads().filter((t) => !t.orb), getThread: store.getThread, schedules: scheduler.listSchedules(), dreams: dreamState(), heartbeat: persona.heartbeatState(), library: library.libraryStatus() }),
  }));
  h('home:load', () => pcLoad());
  h('workspace:open', (threadId) => { const t = typeof threadId === 'string' && store.getThread(threadId); const w = (t && t.workspace) || store.getSettings().workspace; if (w) openFolder(w); });

  // ---- Scorpion as the Windows desktop: taskbar, Apps, Files ----
  h('shell:status', desktopStatus);
  h('nav:ready', () => { navReady = true; const p = pendingNav; pendingNav = null; floatSync({ again: true }); return p; });
  h('pc:events', (on) => { if (on) startPcEvents(); else stopPcEvents(); return true; });
  // Hand gestures inside the framed app: the real pointer, clicks, drags, the wheel (only within its panel).
  h('orb:mouse', (cmd) => (process.platform === 'win32' && !LITE ? appFrame.mouse(cmd) : false));
  // Hands replacing the mouse: the real pointer over the whole (main) screen.
  h('hand:mouse', (cmd) => {
    if (process.platform !== 'win32') return false;
    const p = screen.dipToScreenRect(null, screen.getPrimaryDisplay().bounds);
    // Your hand moves the pointer you see: only its clicks, drags and scrolls are shown (where it maps on the screen, as orb-frame's toPanel).
    const at = cmd?.at || cmd?.move;
    const f = (v) => Math.min(1, Math.max(0, (v - 0.5) * 1.7 + 0.5));
    if (cmd) controlOverlay().input(cmd, { who: 'Your hand', moves: false, ...(at ? { nx: f(at.x), ny: f(at.y) } : {}) });
    return appFrame.mouse(cmd, { area: { x: p.x, y: p.y, w: p.width, h: p.height } });
  });
  // The orb's app panel: where it is (or null), a place covering the orb, an app to show, or a strip button.
  h('orb:frame', async ({ panel, away, frame, action, layout, hwnd, dip } = {}) => {
    if (process.platform !== 'win32' || LITE) return null; // Scorpion Voice never puts apps into tiles: they open as normal windows
    if (panel !== undefined) await appFrame.setPanel(panel);
    if (panel && pendingFrame) { const h = pendingFrame; pendingFrame = null; await appFrame.frameWindow(h); }
    if (away !== undefined) await appFrame.setAway(Boolean(away));
    if (Array.isArray(layout)) return appFrame.setLayout(layout);
    if (frame) { const ok = await appFrame.frameWindow(frame); return { ok, why: ok ? '' : appFrame.lastReason() }; }
    if (action === 'popout' && fullMode) setFullMode(false);
    if (action) return appFrame.action(action, { hwnd, dip });
    return appFrame.framed();
  });
  h('shell:taskbar', (on) => (process.platform === 'win32' ? setTaskbarAlwaysOn(on) : desktopStatus()));
  // Only ever from the user's own button in Settings → Desktop.
  h('shell:setDesktop', async (on) => { await winctl.setUserShell(on ? shellCommand() : null); return desktopStatus(); });
  // The open windows, without Scorpion's own (its main window marked self).
  const openWindows = async () => {
    // Folder windows are windows like any app's: they are listed.
    const apps = appWindows?.all() || [];
    const others = BrowserWindow.getAllWindows().filter((w) => w !== win && !w.isDestroyed() && !apps.includes(w));
    const alive = win && !win.isDestroyed();
    // Windows lists HWNDs; Linux's list (lswt) has no X11 ids, so there
    // Scorpion's own windows are known by app id and title.
    const isOurs = (w) => /scorpion/i.test(w.appId || '');
    const titles = new Set(others.map((w) => w.getTitle()));
    const own = process.platform === 'linux' ? (w) => isOurs(w) && titles.has(w.title) : ((ids) => (w) => ids.has(w.hwnd))(new Set(others.map(nativeId)));
    const self = alive ? (process.platform === 'linux' ? win.getTitle() : nativeId(win)) : null;
    const list = (await winctl.listWindows({ kept: true })).filter((w) => !own(w));
    for (const w of list) w.self = process.platform === 'linux' ? isOurs(w) && w.title === self : w.hwnd === self;
    if (OS_DESKTOP) for (const w of list) if (w.self) Object.assign(w, { process: 'Scorpion AI', exe: AI_APP, own: 'orb' });
    if (apps.length) {
      const titles = appWindows.titles();
      for (const w of list) {
        if (w.self || !isOurs(w) || !titles.has(w.title)) continue;
        const kind = appWindows.kindOf(w.title);
        if (kind === 'contacts') Object.assign(w, { process: 'Contacts', exe: CONTACTS_APP, appId: w.appId, own: 'contacts' });
        else Object.assign(w, { process: 'Files', exe: 'scorpion-folders', appId: w.appId, own: 'folder' });
      }
    }
    return list;
  };
  const shellWindows = async () => {
    const list = await openWindows();
    for (const w of list) w.icon = w.own ? ownIcon(w.own) : process.platform === 'linux' ? await winctl.iconForApp(w.appId || w.exe) : await fileIcon(w.exe);
    noteWindows(list);
    return list;
  };
  h('shell:windows', shellWindows);
  // What the voice is doing, for the tail's stinger.
  h('voice:state', (s) => { send('shell:voice', ['listening', 'thinking', 'speaking'].includes(s) ? s : 'idle'); return true; });
  // The command palette (Ctrl+K in Scorpion's window) and the entries of src/shared/intents.js it runs here.
  h('shell:palette', (query) => { showView('palette', { query: String(query || '').slice(0, 100) }); });
  h('intent:run', (id) => runNamedIntent(String(id)));
  // The edge rail's glance items: notifications, Wi-Fi, battery, mail.
  const RAIL_LINKS = { notifications: 'ms-actioncenter:', network: 'ms-availablenetworks:', battery: 'ms-settings:batterysaver' };
  const MAC_LINKS = { notifications: 'notifications', network: 'network', battery: 'battery' };
  h('shell:glance', (what) => {
    if (what === 'mail') return process.platform === 'darwin' ? shell.openExternal('mailto:') : openDefault('mailto', process.platform === 'linux' ? 'mailto:' : 'outlookmail:');
    if (what === 'chat') return showView('chat');
    if (what === 'talk') return showView('orb', { talk: true });
    if (process.platform === 'darwin') {
      if (!MAC_LINKS[what]) throw new Error('Unknown item');
      return winctl.openSettings(MAC_LINKS[what]);
    }
    // Scorpion OS: the session's notification history (mako) and settings tools.
    if (process.platform === 'linux') {
      if (what === 'notifications') return winctl.showNotifications();
      return winctl.openSettings(what === 'battery' ? 'power' : 'network');
    }
    if (!RAIL_LINKS[what]) throw new Error('Unknown item');
    return shell.openExternal(RAIL_LINKS[what]);
  });
  h('shell:window', ({ hwnd, action }) => winctl.windowByHandle(String(hwnd), action));
  // USB sticks, SD cards and external drives (the taskbar's drives icon): plugged in now, and taken out safely.
  const drives = createDrives();
  let lastDrives = [];
  const listDrives = async () => { lastDrives = await drives.list(); return lastDrives; };
  h('shell:drives', () => listDrives());
  // The taskbar's inner edge dragged: its size, kept when let go (the room it keeps follows).
  h('shell:railSize', (arg = {}) => {
    const r = desktop.resizeRail(arg);
    if (arg.phase === 'end' && r) { const t = taskbarSettings(); setTaskbarLook({ ...t, sizes: { ...(t.sizes || {}), [r.key]: r.size } }); }
    return r;
  });
  // Apps fill the screen when they open (Settings → Windows and taskbar): a
  // look at the windows every moment while it's on.
  let lastLook = null;
  let looking = false;
  let lookTimer = 0;
  const lookAtWindows = async () => {
    if (looking) return;
    looking = true;
    try {
      const s = store.getSettings();
      const list = await openWindows();
      const { opened } = windowChanges(lastLook, list);
      lastLook = list;
      if (s.appsFull !== false) for (const w of opened) if (!w.own && shouldFill(w, list)) winctl.windowByHandle(w.hwnd, 'maximize').catch(() => {});
    } catch (err) { console.error('window look:', err.message); } finally { looking = false; }
  };
  watchWindows = () => {
    const s = store.getSettings();
    const on = s.appsFull !== false && (process.platform === 'win32' || desktop.hostActive());
    clearInterval(lookTimer);
    lookTimer = 0;
    lastLook = null;
    if (on) lookTimer = setInterval(lookAtWindows, { light: 2000, balanced: 1200 }[currentPerf()] || 800);
  };
  // live: running from the ISO or a USB stick (the rail then offers Install).
  h('shell:tray', async () => ({ ...(await desktop.trayStatus()), live: process.platform === 'linux' && winctl.isLiveSession() }));
  h('shell:install', () => winctl.startInstaller());
  // Scorpion OS's quick settings (quick.html, from the rail's network,
  // battery and volume): one change, then everything as it is now.
  h('shell:quick', async ({ action, value, wifiScan, btScan } = {}) => {
    if (process.platform !== 'linux') return { supported: false };
    let result = null, error = null;
    if (action) { try { result = await winctl.quickAction(String(action), value || {}); } catch (err) { error = err.message; } }
    return { ...(await winctl.quickState({ wifiScan: Boolean(wifiScan), btScan: Boolean(btScan) })), result, error };
  });
  // Settings → Accounts, Power and sleep, Default apps, Language and keyboard, Storage.
  h('os:page', (arg) => osPage(arg || {}, { modelsDir: store.paths.models, pickPicture: pickFace, pickFile, pickVpn }));
  if (OS_DESKTOP) { // the Recycle Bin empties itself, where that was chosen
    const emptyBin = () => { try { emptyOldBin(); } catch (err) { console.error('recycle bin:', err.message); } };
    setTimeout(emptyBin, 60_000);
    setInterval(emptyBin, 12 * 3600_000);
    // The screens as chosen in Settings → Display, now and when one is plugged in or taken out.
    const screens = () => { restoreScreens().catch((err) => console.error('screens:', err.message)); };
    let soon = null;
    for (const e of ['display-added', 'display-removed']) screen.on(e, () => { clearTimeout(soon); soon = setTimeout(screens, 1500); });
    screens();
    restoreNightlight().catch((err) => console.error('nightlight:', err.message));
    restoreBtReceive().catch((err) => console.error('bluetooth:', err.message));
  }
  h('shell:show', (to) => { if (to?.view) showView(to.view, to); else showView(to || 'home'); return true; });
  // The keyboard's volume keys (each step is 2%).
  // Quick spoken controls (orb-commands.js parseQuickControl): a level (volume, brightness) or a window action, done at once.
  // Scorpion Voice: the window is the small orb, or opened up for Settings; hiding it keeps Scorpion in the tray.
  h('lite:ready', () => { liteShow(); return true; });
  h('lite:window', (mode) => {
    if (!LITE || !win || win.isDestroyed()) return false;
    const area = screen.getDisplayMatching(win.getBounds()).workArea;
    if (mode === 'expanded') { win.setResizable(true); win.setMinimumSize(480, 360); win.setBounds(expandedBounds(area)); win.setAlwaysOnTop(false); }
    else { win.setMinimumSize(0, 0); win.setBounds(compactBounds(area, sizeFor(store.getSettings().orbSize))); win.setResizable(false); win.setAlwaysOnTop(true); }
    win.show(); win.focus();
    return true;
  });
  // The wheel on the small orb: bigger or smaller around its middle, between a little ball and most of the screen height.
  h('lite:resize', (factor) => {
    if (!LITE || !win || win.isDestroyed() || win.isResizable()) return false;
    const b = win.getBounds(); const area = screen.getDisplayMatching(b).workArea;
    const nb = resizedBounds(b, Number(factor) || 1, area);
    win.setResizable(true); win.setMinimumSize(0, 0); win.setBounds(nb); win.setResizable(false);
    store.updateSettings({ orbSize: nb.width }); // kept for the next start
    return true;
  });
  // Dragging the small orb by the orb itself: moved by the mouse's change, kept on the screen.
  h('lite:move', ({ dx, dy } = {}) => {
    if (!LITE || !win || win.isDestroyed() || win.isResizable()) return false;
    const b = win.getBounds(); const area = screen.getDisplayMatching(b).workArea;
    const nb = keepInside({ ...b, x: b.x + Math.round(Number(dx) || 0), y: b.y + Math.round(Number(dy) || 0) }, area);
    win.setPosition(nb.x, nb.y);
    return true;
  });
  h('lite:glow', (e) => { if (!LITE) return false; if (e?.on === true && store.getSettings().listenGlow !== false) listenGlow().update(e); else listenGlowAt?.off(); return true; });
  h('lite:hide', () => { if (!LITE || !win || win.isDestroyed()) return false; win.hide(); ensureTray(); return true; });
  // Scorpion Voice: plain spoken orders (shared/voice-mouse.js) for the mouse, the keyboard, a window or an app, done one after the other without the
  // model, each shown on the screen. { ask, at }: step `at` could lose work or send something, so the orb asks first and goes on from there with
  // confirmed. { error, at }: it could not be done.
  h('lite:control', async ({ steps = [], from = 0, confirmed = false } = {}) => {
    if (!LITE) throw new Error('Not here.');
    const list = (Array.isArray(steps) ? steps : []).slice(0, 8);
    const task = controlOverlay().task;
    const stop = new AbortController();
    if (!from) screenControl.beginTask('');
    if (!from) ordersNo += 1; // with several requests in one task, each step on the screen keeps its own mark
    taskThread = null;
    ordersRunning = stop;
    const over = (r, how) => { if (ordersRunning === stop) ordersRunning = null; task.end(how); return r; };
    for (let at = Math.max(0, Number(from) || 0); at < list.length; at++) {
      const c = list[at], id = `order-${ordersNo}-${at}`, yes = confirmed === true && at === from;
      if (stop.signal.aborted) return over({ error: 'Stopped.', at }, { stopped: true });
      task.step(id, ...orderTool(c));
      try {
        if (c.do === 'keys' && !yes && screenControl.keysRisk(c.keys)) { task.asking(id, true); return { ask: `press ${c.keys}`, at }; }
        await runOrder(c, yes);
        task.result(id, true);
        if (at < list.length - 1) await new Promise((r) => setTimeout(r, 250)); // the app reacts first
      } catch (err) {
        if (err.risk) { task.asking(id, true); return { ask: c.target && !spotOf(c.target) ? `click ${err.risk}` : `click there, on ${err.risk}`, at }; }
        task.result(id, false);
        return over({ error: String(err?.message || err), at }, { error: true });
      }
    }
    return over({ ok: true }, {});
  });
  // The orb asked and the answer was no.
  // Directions (shared/directions.js, kept in order by the orb): the list on the screen, and stopping what is being done.
  h('lite:task', ({ begin, step, state, round, rounds, end, stop } = {}) => {
    if (!LITE) return false;
    if (stop) { ordersRunning?.abort(); return true; }
    const task = controlOverlay().task;
    if (Array.isArray(begin)) task.begin(begin.slice(0, 20).map((s) => String(s).slice(0, 80)));
    else if (end) task.release({ stopped: Boolean(end.stopped), error: Boolean(end.error) });
    else if (round) task.round(Number(round) || 1, Number(rounds) || 0);
    else if (['now', 'done', 'bad'].includes(state)) task.at(Number(step) || 0, state);
    return true;
  });
  // The weather (Open-Meteo) and the news (Wikipedia's In the news), asked for by voice: asking is the permission for the internet, as in online-ask.js.
  const daily = createDaily({
    home: () => store.readJson(path.join(app.getPath('userData'), 'voice-tasks.json'), {})?.home || null,
    saveHome: (home) => { const file = path.join(app.getPath('userData'), 'voice-tasks.json'); store.writeJson(file, { ...store.readJson(file, {}), home }); },
    fahrenheit: () => ['US', 'LR', 'BS', 'BZ', 'KY', 'PW'].includes(app.getLocaleCountryCode()),
  });
  h('lite:daily', async ({ weather, home, news, open } = {}) => {
    if (!LITE) return { error: 'Only in Scorpion Voice.' };
    try {
      if (home) return await daily.setHome(String(home).slice(0, 60));
      if (weather) return await daily.weather(weather);
      if (news) return await daily.news();
      if (open) { const url = daily.link(Number(open)); if (!url) return { error: 'There is no story with that number.' }; await shell.openExternal(url); return { say: 'Opening it.' }; }
    } catch (err) { return { error: err.say || "I can't reach that service right now. Check the internet connection and try again." }; }
    return { error: 'Nothing was asked.' };
  });
  // Its reminders, timers and routines, kept in this computer's Scorpion Voice folder so they are there after a restart. No argument: what is kept.
  h('lite:saved', ({ tasks, routines } = {}) => {
    if (!LITE) return { tasks: [], routines: [] };
    const file = path.join(app.getPath('userData'), 'voice-tasks.json');
    const kept = store.readJson(file, {}) || {};
    const list = (x) => (Array.isArray(x) ? x.slice(0, 100) : []);
    const next = { ...kept, tasks: list(tasks ?? kept.tasks), routines: list(routines ?? kept.routines) };
    if (tasks || routines) store.writeJson(file, next);
    return next;
  });
  h('lite:control-end', () => { ordersRunning = null; controlOverlayAt?.task.end({ stopped: true }); return true; });
  h('shell:voicecontrol', async ({ control, amount, window: target, action } = {}) => {
    if (control === 'set_volume' || control === 'brightness') { const r = await winctl.systemControl(control, Number(amount)); if (control === 'set_volume') showOsd('volume'); return r; }
    // "close Chrome": asks the app's window to close, as its X does (it may ask to save), without the model.
    if (target && action === 'close') { const r = await winctl.closeApp(String(target).slice(0, 60)); if (!r?.asked) throw new Error(`no window to close: ${target}`); return `closed: ${r.title}`; }
    if (target && ['minimize', 'maximize', 'restore', 'focus'].includes(action)) { const done = await winctl.windowAction(String(target).slice(0, 60), action); return `${action}: ${done.title}`; }
    throw new Error('Unknown quick control');
  });
  h('shell:volume', async (action) => { const r = await winctl.volumeStep(action); showOsd('volume'); return r; });
  // The welcome's internet step (Scorpion OS): online or not, the Wi-Fi
  // networks in range, joining one. Windows and macOS handle their own.
  // Type what I say: the page's state (the pill shows it), a sentence heard
  // (typed into the app in front; { stop } when "stop typing" was said), or
  // the shortcut, for Settings.
  h('dictation', async ({ state, message, text, ask } = {}) => {
    if (!dictation) return { supported: false };
    if (ask) return { supported: true, key: dictationKey };
    if (text != null) return dictation.heard(text);
    await dictation.setState(state, message);
    return {};
  });
  // Windows and macOS: new versions of Scorpion from GitHub (Settings → General → Updates).
  h('app:updates', ({ action } = {}) => {
    if (!appUpdates) return { supported: false };
    if (action === 'check') return appUpdates.check();
    if (action === 'restart') return appUpdates.restart();
    if (action === 'download') return appUpdates.download();
    return appUpdates.view();
  });
  // Scorpion OS: its updates and snapshots (Settings → This computer).
  h('sys:updates', ({ action, level } = {}) => {
    if (!updates) return { supported: false };
    if (action === 'auto') return updates.setAuto(String(level));
    if (action === 'check') return updates.check();
    if (action === 'install') { updates.install(); return updates.view(); } // progress comes as sys:updates events
    return updates.view();
  });
  // Scorpion OS: Apps → Get more apps (Flathub).
  // Windows and macOS: the store of that computer's own apps (winget, Homebrew casks: app-store.js). Scorpion OS has Flathub, below.
  const desktopStore = process.platform === 'win32' ? appStore.createWinget() : process.platform === 'darwin' ? appStore.createBrew() : null;
  const appStoreSetup = async () => {
    if (process.platform === 'win32') {
      await shell.openExternal('ms-windows-store://pdp/?productid=9NBLGGH4NNS1');
      return 'The Microsoft Store page of App Installer is opening. Install or update it, then open the Store here again.';
    }
    // Homebrew's own installer, in Terminal (it asks for the password there).
    const cmd = '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"';
    await new Promise((resolve) => execFileCb('osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(cmd)}`, '-e', 'tell application "Terminal" to activate'], () => resolve()));
    return "Terminal is opening Homebrew's installer. When it finishes, open the Store here again.";
  };
  h('sys:apps', async (args = {}) => {
    const { action, query, id, shelf, page } = args;
    if (process.platform !== 'linux') return appStore.storeAction(desktopStore, args, { openApp: (name) => winctl.openApp(name), setup: appStoreSetup });
    const live = winctl.isLiveSession();
    if (action === 'install') {
      // The live system keeps everything in memory: an app (and its runtime)
      // would crowd out the AI model, and be gone at the next restart.
      if (live) throw new Error('Apps added now would live in memory and be gone at the next restart. Install Scorpion OS first (the Install button on the right), then add apps.');
      await winctl.installApp({ source: 'flathub', id: String(id) });
      return { supported: true, installed: id };
    }
    // Opening Apps fetches Flathub's catalog in the background, so the first search is quick.
    if (action === 'prepare') { winctl.prepareCatalog().catch(() => {}); return { supported: true, live }; }
    if (action === 'remove') { await winctl.removeApp({ source: 'flathub', id: String(id) }); return { supported: true, removed: id }; }
    // The store: a shelf (popular, a category), what is installed, the updates, and opening an installed app.
    if (action === 'shelf') return { supported: true, live, shelves: winctl.STORE_SHELVES.map(({ id: sid, name }) => ({ id: sid, name })), ...(await winctl.flathubShelf(shelf, page)) };
    if (action === 'installed') return { supported: true, live, apps: await winctl.installedApps() };
    if (action === 'updates') return { supported: true, live, apps: await winctl.appUpdatesList() };
    if (action === 'update') {
      if (live) throw new Error('Updates are for an installed Scorpion OS.');
      return { supported: true, message: await winctl.updateApps(id ? String(id) : undefined) };
    }
    if (action === 'open') return { supported: true, message: winctl.openFlatpak(String(id)) };
    // One app's page (screenshots, description, licence).
    if (action === 'detail') return { supported: true, live, app: await winctl.flathubDetail(String(id)) };
    // Windows programs (Wine): winetricks' list, what is installed, adding one, opening one, and running a program's own installer.
    if (action === 'winlist') return { supported: true, live, apps: await winctl.windowsPrograms() };
    if (action === 'wininstalled') return { supported: true, live, apps: winctl.installedWindowsPrograms() };
    if (action === 'wininstall') {
      if (live) throw new Error('Programs added now would live in memory and be gone at the next restart. Install Scorpion OS first (the Install button on the right), then add programs.');
      return { supported: true, message: await winctl.installWindowsProgram(String(id)) };
    }
    if (action === 'winopen') return { supported: true, message: winctl.openWindowsProgram(String(id)) };
    // Removing: an app from the apps list (a store app, or a Windows program), and a Windows program from the Windows tab.
    if (action === 'uninstall' || action === 'winremove') {
      if (live) throw new Error('This is the live system: nothing is kept after a restart, so there is nothing to remove. Install Scorpion OS first.');
      const message = action === 'uninstall' ? await winctl.uninstallApp(String(id)) : await winctl.uninstallWindowsProgram(String(id).replace(/\.desktop$/, '').split('/').pop());
      return { supported: true, message };
    }
    if (action === 'winrun') {
      const r = await dialog.showOpenDialog(win && !win.isDestroyed() && win.isVisible() ? win : undefined, { title: 'Open a Windows program', properties: ['openFile'], filters: [{ name: 'Windows programs', extensions: ['exe', 'msi'] }] });
      if (r.canceled || !r.filePaths[0]) return { supported: true, message: '' };
      return { supported: true, message: winctl.runWindowsFile(r.filePaths[0]) };
    }
    return { supported: true, live, results: await winctl.flathubSearch(query) };
  });
  // Accessibility (the welcome, Settings → General): bigger text, a screen
  // reader, an on-screen keyboard. Remembered in settings.access.
  h('sys:access', async ({ feature, on } = {}) => {
    if (!ACCESS_FEATURES.includes(feature)) throw new Error('Unknown accessibility feature');
    const access = { ...accessSettings(), [feature]: Boolean(on) };
    store.updateSettings({ access });
    await applyAccess(access, [feature]);
    send('settings:changed', store.getSettings());
    return access;
  });
  // The computer's clock (Settings → General → System → Date and time): how
  // it's set, and, only when the person presses a button there, following the
  // internet's time, syncing now, or a date and time set by hand. The system
  // itself asks for permission before any change (clock.js).
  const clock = createClock();
  h('sys:clock', async ({ action, on, date, time } = {}) => {
    if (action === 'auto') return clock.setAuto(Boolean(on));
    if (action === 'sync') return clock.syncNow();
    if (action === 'set') return clock.setManual({ date, time });
    return clock.status();
  });
  // The terminal and servers panel (Build): what is running, its output, and commands the person types
  // (their own: nothing asks). The preview pane's place, address and buttons.
  const workDir = () => { const w = store.getSettings().workspace; return w && fs.existsSync(w) ? w : os.homedir(); };
  let termCount = 0;
  h('dev:list', () => [...devServers.list(), ...commandSessions.list()]);
  h('dev:logs', ({ name } = {}) => (commandSessions.has(name) ? commandSessions.logs(name) : devServers.logs(name, 400)));
  h('dev:run', ({ command } = {}) => devServers.start({ name: `$ ${++termCount}: ${String(command).slice(0, 24)}`, command, cwd: workDir() }));
  h('dev:stop', ({ name } = {}) => (commandSessions.has(name) ? commandSessions.stopById(name) : devServers.stop(name)));
  h('dev:input', ({ name, text } = {}) => { (commandSessions.has(name) ? commandSessions : devServers).write(name, String(text ?? '')); return true; });
  h('music:run', (arg = {}) => music.run(arg));
  h('music:url', (file) => { const p = path.resolve(String(file || '')); return musicAllowed.has(p) && fs.existsSync(p) ? mediaUrl(p) : null; });
  h('music:report', (s) => { musicLast = s && typeof s === 'object' ? s : null; return true; });
  h('preview:bounds', (rect = {}) => { preview().setBounds(rect, win && !win.isDestroyed() ? win.webContents.getZoomFactor() : 1); return true; });
  h('pet:report', (s) => orbPet?.report(s && typeof s === 'object' ? s : {}) ?? false);
  h('pet:click', () => { orbPet?.clicked(); return true; });
  h('float:report', (r) => orbFloat?.report(r && typeof r === 'object' ? r : {}) ?? false);
  h('float:move', (d) => orbFloat?.move(d) ?? false);
  h('float:resize', (factor) => orbFloat?.resize(factor) ?? false);
  h('float:card', (height) => orbFloat?.card(height) ?? false);
  h('float:do', ({ what, id } = {}) => {
    if (what === 'open') showWindow();
    else if (what === 'settings') showView('settings', { section: 'orb' });
    else if (what === 'hide') { floatDismissed = true; floatSync(); }
    else if (['talk', 'stop', 'yes', 'no'].includes(what)) send('float:action', { what, id });
    return true;
  });
  h('preview:go', ({ url } = {}) => showPreview(url, { web: true }));
  h('preview:nav', ({ action } = {}) => preview().nav(action));
  h('preview:state', () => preview().state());
  // Unrestricted mode's activity log: opened in the default text program.
  h('unrestricted:log', async () => {
    const f = unrestrictedLog();
    if (!fs.existsSync(f)) fs.writeFileSync(f, '');
    await winctl.openPath(f);
    return f;
  });
  h('sys:snapshots', async ({ action, id } = {}) => {
    if (process.platform !== 'linux' || !winctl.snapshotsAvailable()) return { supported: false, list: [] };
    if (action === 'undo') {
      const message = await winctl.undoSnapshot(String(id));
      return { supported: true, list: await winctl.snapshotList().catch(() => []), message };
    }
    if (action === 'restart') return winctl.powerNow('restart');
    return { supported: true, list: await winctl.snapshotList() };
  });
  h('sys:wifi', async ({ action, ssid, password } = {}) => {
    if (process.platform !== 'linux') return action === 'status' ? { supported: false } : [];
    if (action === 'status') return { supported: true, online: Boolean((await winctl.trayStatus().catch(() => ({}))).network) };
    if (action === 'list') return winctl.wifiList();
    if (action === 'connect') return winctl.wifiConnect(ssid, password);
    throw new Error('Unknown Wi-Fi action');
  });
  h('shell:power', powerAction);
  // Menus open as native menus so they can reach above the thin taskbar.
  async function shellMenuTemplate({ kind, hwnd, hwnds, title, id, name, exe, dir: dir0, path: path0 } = {}, owner = null) {
    // One drive: open it, or take it out safely (the list is sent again so the icon follows).
    const driveItems = (list) => list.map((d) => ({ label: driveLabel(d), submenu: [
      { label: 'Open', click: () => Promise.resolve(winctl.openPath(d.mount)).catch((err) => console.error(err)) },
      { label: 'Eject safely', click: async () => {
        try { await drives.eject(d.id); new Notification({ title: 'Safe to remove', body: `${d.name} can be unplugged now.` }).show(); } catch (err) { dialog.showMessageBox(owner, { type: 'info', message: 'Eject', detail: err.message }); }
        send('shell:drives', await listDrives().catch(() => []));
      } }] }));
    const item = (label, click) => ({ label, click: () => Promise.resolve(click()).catch((err) => console.error(err)) });
    const sameApp = (a, b) => Boolean(a) && Boolean(b) && String(a).toLowerCase() === String(b).toLowerCase();
    const launch = (p) => winctl.launchApp({ id: p.id, name: p.name }, { viaExplorer: desktop.shellMode() !== 'shell' });
    // A small icon beside a menu item (a program's own; Windows and macOS menus only).
    const menuIcon = async (file) => {
      if (process.platform === 'linux' || !/^[a-z]:\\/i.test(String(file || ''))) return {};
      const url = await fileIcon(file).catch(() => null);
      if (!url) return {};
      try { return { icon: nativeImage.createFromDataURL(url).resize({ width: 16, height: 16 }) }; } catch { return {}; }
    };
    // New folder / document, here: made, then named by the person (the page opens its name for typing).
    const newMenu = (dir) => ({ label: 'New', submenu: NEW_KINDS.map((k) => item(k.label, () => {
      const made = createItem(dir, k.id);
      send('files:changed', { dir, select: made, rename: true });
    })) });
    const short = (s, n = 60) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
    let template;
    if (kind === 'window') {
      const pinnedAlready = exe && taskbarSettings().pinned.some((p) => p.id.toLowerCase() === String(exe).toLowerCase());
      template = [{ label: title || 'Window', enabled: false }, { type: 'separator' },
        item('Switch to', () => winctl.windowByHandle(String(hwnd), 'focus')),
        item('Minimize', () => winctl.windowByHandle(String(hwnd), 'minimize')),
        item('Close window', () => winctl.windowByHandle(String(hwnd), 'close')),
        ...(exe ? [item(pinnedAlready ? 'Unpin from taskbar' : 'Pin to taskbar', async () => setPinned({ id: exe, name: await programName(exe), on: !pinnedAlready }))] : []),
        { type: 'separator' },
        // Force-quit, for an app that no longer responds (unsaved work is lost).
        item('End task', () => winctl.endTask(String(hwnd), { ownPids: app.getAppMetrics().map((m) => m.pid) })
          .catch((err) => dialog.showMessageBox(owner, { type: 'info', message: 'End task', detail: err.message })))];
    } else if (kind === 'link') {
      // A folder or file kept on the taskbar.
      const t = taskbarSettings();
      const at = t.links.findIndex((l) => l.path === path0);
      const swap = (to) => { const list = [...t.links]; [list[at], list[to]] = [list[to], list[at]]; return setTaskbarLook({ ...t, links: list }); };
      template = [{ label: name || path.basename(String(path0)), enabled: false }, { type: 'separator' },
        item('Open', () => handlers['shell:linkOpen'](path0)),
        item(process.platform === 'darwin' ? 'Show in Finder' : 'Show in its folder', () => winctl.openPath(path0, { reveal: true })),
        { type: 'separator' },
        { label: 'Move left', enabled: at > 0, click: () => swap(at - 1) },
        { label: 'Move right', enabled: at >= 0 && at < t.links.length - 1, click: () => swap(at + 1) },
        item('Remove from taskbar', () => setTaskbarLook({ ...t, links: t.links.filter((l) => l.path !== path0) }))];
    } else if (kind === 'pinned') {
      // Its group: one of those there are, a new one, or none.
      const t = taskbarSettings();
      const at = t.pinned.findIndex((p) => p.id === id);
      const swapPin = (to) => { const list = [...t.pinned]; [list[at], list[to]] = [list[to], list[at]]; return setTaskbarLook({ ...t, pinned: list }); };
      const mine = groupOf(t.groups, id);
      const move = (to) => setTaskbarLook({ ...t, groups: setGroup(t.groups, id, to) });
      const fresh = freeGroupNames(t.groups);
      template = [{ label: name || 'App', enabled: false }, { type: 'separator' },
        item('Open', () => winctl.launchApp({ id, name }, { viaExplorer: desktop.shellMode() !== 'shell' })),
        { label: 'Group', submenu: [
          { label: 'No group', type: 'radio', checked: !mine, click: () => move(null) },
          ...t.groups.map((g) => ({ label: g.name, type: 'radio', checked: mine?.id === g.id, click: () => move(g.name) })),
          ...(fresh.length ? [{ type: 'separator' }, { label: 'New group', submenu: fresh.map((n) => item(n, () => move(n))) }] : [])] },
        { label: 'Move left', enabled: at > 0, click: () => swapPin(at - 1) },
        { label: 'Move right', enabled: at >= 0 && at < t.pinned.length - 1, click: () => swapPin(at + 1) },
        item('Unpin from taskbar', () => setPinned({ id, name, on: false }))];
    } else if (kind === 'drives') {
      // The drives icon: every USB stick and external drive, each with Open and Eject.
      const list = await listDrives().catch(() => []);
      template = [{ label: 'USB and external drives', enabled: false }, { type: 'separator' },
        ...(list.length ? driveItems(list) : [{ label: 'None connected', enabled: false }])];
    } else if (kind === 'tray') {
      // The status icons together (network, battery, notifications, mail, chat, sound) and the drives.
      const t = taskbarSettings();
      const shown = (k) => t.show[k] !== false;
      const status = await winctl.trayStatus().catch(() => ({}));
      const unread = notificationSummary().unread || 0;
      const glance = (what) => () => handlers['shell:glance'](what);
      const list = await listDrives().catch(() => []);
      template = [
        ...(shown('network') ? [item(status.network ? `Network: ${status.network}` : 'Network: not connected', glance('network'))] : []),
        ...(shown('battery') && typeof status.battery === 'number' ? [item(`Battery ${status.battery}%${status.charging ? ', charging' : ''}`, glance('battery'))] : []),
        ...(shown('notifications') ? [item(unread ? `Notifications (${unread} new)` : 'Notifications', glance('notifications'))] : []),
        ...(shown('mail') ? [item('Mail', glance('mail'))] : []),
        ...(shown('chat') ? [item('Chat with Scorpion', glance('chat'))] : []),
        ...(shown('volume') ? [item('Sound: mute or unmute', () => handlers['shell:volume']('mute'))] : []),
        // every icon that went into the dropdown, USB drives included (even when none is plugged in)
        ...(shown('drives') ? [{ type: 'separator' }, { label: 'USB and external drives', enabled: false }, ...(list.length ? driveItems(list) : [{ label: 'None connected', enabled: false }])] : [])];
    } else if (kind === 'group') {
      // A group's dropdown: its apps (one that's open comes to the front), then the group itself.
      const t = taskbarSettings();
      const g = t.groups.find((x) => x.id === id);
      const apps = g ? g.apps.map((a) => t.pinned.find((p) => sameApp(p.id, a))).filter(Boolean) : [];
      const open = await openWindows().catch(() => []);
      template = [{ label: g?.name || 'Group', enabled: false }, { type: 'separator' },
        ...(await Promise.all(apps.map(async (p) => {
          const wins = open.filter((w) => sameApp(w.exe, p.id));
          return { label: wins.length ? `${p.name}  (open)` : p.name, ...(await menuIcon(p.id)), click: () => Promise.resolve(wins.length ? winctl.windowByHandle(wins[0].hwnd, 'focus') : launch(p)).catch((err) => console.error(err)) };
        }))),
        { type: 'separator' },
        item('Open all', async () => { for (const p of apps) if (!open.some((w) => sameApp(w.exe, p.id))) await launch(p).catch(() => {}); }),
        { label: 'Take out of the group', submenu: apps.map((p) => item(p.name, () => setTaskbarLook({ ...t, groups: setGroup(t.groups, p.id, null) }))) },
        item('Ungroup', () => setTaskbarLook({ ...t, groups: t.groups.filter((x) => x.id !== id) }))];
    } else if (kind === 'windows') {
      // An app's windows: pick one to bring it to the front.
      const want = new Set((Array.isArray(hwnds) ? hwnds : []).map(String));
      const list = (await openWindows().catch(() => [])).filter((w) => want.has(String(w.hwnd)));
      template = [{ label: `${name || 'Windows'} (${list.length})`, enabled: false }, { type: 'separator' },
        ...(await Promise.all(list.map(async (w) => ({ label: `${short(w.title || name || 'Window')}${w.active ? '  (in front)' : ''}`, ...(await menuIcon(w.exe)), click: () => winctl.windowByHandle(String(w.hwnd), 'focus').catch((err) => console.error(err)) })))),
        { type: 'separator' },
        item('Minimize all', async () => { for (const w of list) await winctl.windowByHandle(String(w.hwnd), 'minimize').catch(() => {}); }),
        item('Close all', async () => { for (const w of list) await winctl.windowByHandle(String(w.hwnd), 'close').catch(() => {}); })];
    } else if (kind === 'bar') {
      // Customizing the taskbar (right-click on an empty part of it).
      const t = taskbarSettings();
      const set = (patch) => setTaskbarLook({ ...t, ...patch });
      const show = (k) => ({ label: { home: 'Scorpion button', apps: 'Apps button', settings: 'Settings button', power: 'Power button', network: 'Network', battery: 'Battery', volume: 'Volume', clock: 'Clock', notifications: 'Notifications', mail: 'Mail', chat: 'Chat with Scorpion', drives: 'USB and external drives' }[k], type: 'checkbox', checked: t.show[k] !== false, click: () => set({ show: { ...t.show, [k]: t.show[k] === false } }) });
      const autoHide = { label: 'Hide automatically', type: 'checkbox', checked: t.autoHide === true, click: () => set({ autoHide: t.autoHide !== true }) };
      const edges = [['bottom', 'Bottom'], ['top', 'Top'], ['left', 'Left'], ['right', 'Right']];
      const here = desktop.railEdge();
      const position = { label: 'Position', submenu: edges.map(([v, l]) => ({ label: l, type: 'radio', checked: here === v, click: () => set({ edge: v }) })) };
      const layoutMenu = { label: 'Layout', submenu: [['orbit', 'Edge rail'], ['bar', 'Classic bar']].map(([v, l]) => ({ label: l, type: 'radio', checked: t.layout === v, click: () => set({ layout: v }) })) };
      // Scorpion OS: the tail, which has choices of its own.
      if (desktop.hosted()) {
        const own = tailOptions(t.tail);
        const tail = (patch) => set({ tail: { ...own, ...patch } });
        template = [{ label: 'Scorpion tail', enabled: false }, { type: 'separator' },
          ...Object.entries(TAIL_CHOICES).map(([key, c]) => ({ label: c.label, submenu: c.values.map(([v, l]) => ({ label: l, type: 'radio', checked: own[key] === v, click: () => tail({ [key]: v }) })) })),
          ...Object.entries(TAIL_SWITCHES).map(([key, [label]]) => ({ label, type: 'checkbox', checked: own[key], click: () => tail({ [key]: !own[key] }) })),
          autoHide,
          { type: 'separator' },
          { label: 'Desktop background', submenu: backgroundMenu(item) },
          item('Add or remove apps…', () => showView('apps')),
          item('Customize…', () => showView('settings', { section: 'layout' }))];
      } else
      // The same choices for every taskbar.
      template = [{ label: 'Taskbar', enabled: false }, { type: 'separator' }, layoutMenu, position, autoHide,
        { label: 'Show app names', type: 'checkbox', checked: t.labels, click: () => set({ labels: !t.labels }) },
        { label: 'Center the apps', type: 'checkbox', checked: t.center, click: () => set({ center: !t.center }) },
        { label: 'Group the status icons in one dropdown', type: 'checkbox', checked: t.groupTray === true, click: () => set({ groupTray: t.groupTray !== true }) },
        { label: "Combine an app's windows", type: 'checkbox', checked: t.combine !== false, click: () => set({ combine: t.combine === false }) },
        { label: 'Size', submenu: ['small', 'normal', 'large'].map((v) => ({ label: v[0].toUpperCase() + v.slice(1), type: 'radio', checked: t.size === v, click: () => set({ size: v }) })) },
        { label: 'Look', submenu: [['holo', 'Holographic'], ['neon', 'Neon'], ['glass', 'Glass'], ['solid', 'Solid']].map(([v, l]) => ({ label: l, type: 'radio', checked: t.style === v, click: () => set({ style: v }) })) },
        { label: 'Show', submenu: [...['home', 'apps', 'settings', 'power'].map(show), { type: 'separator' }, ...['clock', 'network', 'battery', 'notifications', 'mail', 'chat', 'volume', 'drives'].map(show)] },
        item('Add a folder or file…', async () => {
          desktop.holdRail(true);
          const r = await dialog.showOpenDialog(owner, { title: 'Add to the taskbar', properties: ['openFile', 'openDirectory', 'multiSelections'] }).finally(() => desktop.holdRail(false));
          if (r.canceled || !r.filePaths.length) return;
          const known = new Set(t.links.map((l) => l.path));
          setTaskbarLook({ ...t, links: [...t.links, ...r.filePaths.filter((p) => !known.has(p)).map((p) => ({ path: p, name: path.basename(p) || p }))].slice(0, 24) });
        }),
        ...(t.links.length ? [item('Remove all folders and files', () => setTaskbarLook({ ...t, links: [] }))] : []),
        { type: 'separator' },
        { label: 'Desktop background', submenu: backgroundMenu(item) },
        item('Add or remove apps…', () => showView('apps')),
        item('Customize…', () => showView('settings', { section: 'layout' })),
        ...(t.pinned.length ? [item('Unpin all apps', () => setTaskbarLook({ ...t, pinned: [] }))] : [])];
    } else if (kind === 'desktop' || kind === 'files') {
      // Right-click on the desktop's background (Scorpion OS), or on a folder or an item in Files or on the desktop.
      const dir = kind === 'desktop' ? app.getPath('desktop') : String(dir0 || '');
      const target = path0 ? String(path0) : null;
      const refresh = item('Refresh', () => send('files:changed', { dir }));
      if (target) {
        template = [{ label: path.basename(target), enabled: false }, { type: 'separator' },
          item('Open', () => winctl.openPath(target)),
          item('Rename', () => send('files:changed', { dir, select: target, rename: true })),
          item('Move to the Recycle Bin', async () => { await winctl.recyclePath(target); send('files:changed', { dir }); }),
          item('Copy its path', () => clipboard.writeText(target)),
          { type: 'separator' }, newMenu(dir), refresh];
      } else {
        template = [...(dir ? [newMenu(dir), refresh, { type: 'separator' }] : []),
          ...(kind === 'desktop' ? [item('Open the Desktop folder in Files', () => showFolder(dir)), { type: 'separator' }, { label: 'Desktop background', submenu: backgroundMenu(item) }, item('Side menu options…', () => showView('sidemenu'))] : [])];
      }
    } else if (kind === 'clock') {
      template = [{ label: new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }), enabled: false }, { type: 'separator' },
        item('Set the date and time…', () => showView('settings', { section: 'clock' })),
        item(process.platform === 'win32' ? 'Windows date and time settings' : 'Date and time settings', () => winctl.openSettings('time'))];
    } else {
      const sw = desktopSwitchItem(process.platform, desktop.shellMode());
      template = [item('Lock', () => powerAction('lock')), item('Sleep', () => powerAction('sleep')),
        item('Sign out', () => powerAction('signout')), item('Restart', () => powerAction('restart')), item('Shut down', () => powerAction('shutdown')),
        ...(sw ? [{ type: 'separator' }, item(sw.label, () => (sw.action === 'taskbar-off' ? setTaskbarAlwaysOn(false) : powerAction(sw.action)))] : [])];
    }
    return template;
  }
  ipcMain.handle('shell:menu', async (e, arg) => {
    const owner = BrowserWindow.fromWebContents(e.sender);
    const template = await shellMenuTemplate(arg, owner);
    desktop.holdRail(true); // a hiding taskbar stays while its menu is up
    Menu.buildFromTemplate(template).popup({ window: owner, callback: () => { desktop.holdRail(false); } });
    return true;
  });
  // The native shell host shows menus itself: the menu as data, and what
  // each choice does kept here until it is picked (or for two minutes).
  const hostMenus = new Map();
  handlers['shell:menu'] = async (arg) => {
    const clicks = new Map();
    const describe = (items) => items.map((it, i) => {
      if (it.type === 'separator') return { type: 'separator' };
      const id = `${clicks.size}-${i}`;
      if (it.click) clicks.set(id, it.click);
      return { id, label: it.label, type: it.type || 'normal', enabled: it.enabled !== false, checked: Boolean(it.checked), ...(it.submenu ? { submenu: describe(it.submenu) } : {}) };
    });
    const items = describe(await shellMenuTemplate(arg));
    const token = crypto.randomBytes(8).toString('hex');
    hostMenus.set(token, clicks);
    setTimeout(() => hostMenus.delete(token), 120_000);
    return { token, items };
  };
  h('shell:menuPick', ({ token, id } = {}) => {
    const fn = hostMenus.get(token)?.get(id);
    hostMenus.delete(token);
    return fn ? Promise.resolve(fn()).then(() => true) : false;
  });

  // Notifications (the native shell host is the session's notification
  // server): the last 50, for the rail's bell and its list.
  h('shell:notifyIn', (n = {}) => {
    const note = { id: Number(n.id) || Date.now(), app: String(n.app || ''), summary: String(n.summary || '').slice(0, 300), body: String(n.body || '').slice(0, 2000), icon: n.icon || null, urgency: Number(n.urgency ?? 1), actions: Array.isArray(n.actions) ? n.actions.slice(0, 6) : [], at: Date.now(), read: false };
    notifications = [note, ...notifications.filter((x) => x.id !== note.id)].slice(0, 50);
    send('shell:notify', note);
    send('shell:notifications', notificationSummary());
    return true;
  });
  h('shell:notifyClosed', ({ id } = {}) => { notifications = notifications.filter((x) => x.id !== Number(id)); send('shell:notifications', notificationSummary()); return true; });
  h('shell:notifications', () => ({ ...notificationSummary(), list: notifications }));
  h('shell:notificationAct', ({ action, id } = {}) => {
    if (action === 'clear') notifications = [];
    else if (action === 'dismiss') notifications = notifications.filter((x) => x.id !== Number(id));
    else if (action === 'read') notifications = notifications.map((x) => ({ ...x, read: true }));
    send('shell:notifications', notificationSummary());
    return true;
  });
  // The native shell host is up: its panels replace Scorpion's own rail and dot.
  h('shell:hostReady', () => { desktop.useHost(true); sendTaskbarInset(); watchWindows(); return true; });
  // The apps' own icons on a Mac: the system gives each bundle's icon.
  let macIcons = null;
  const macAppIcons = async (fresh) => {
    if (macIcons && !fresh) return macIcons;
    const out = {};
    for (const a of await winctl.listApps({ fresh: Boolean(fresh) })) {
      try { const img = await app.getFileIcon(a.id, { size: 'normal' }); if (!img.isEmpty()) out[a.id] = img.resize({ width: 48, height: 48 }).toDataURL(); } catch { /* no icon: the initial shows */ }
    }
    macIcons = out;
    return out;
  };
  const iconsFor = (fresh) => (process.platform === 'linux' ? winctl.appIcons() : process.platform === 'darwin' ? macAppIcons(fresh) : appIcons.appIcons({ fresh: Boolean(fresh) }));
  h('shell:appIcons', async (fresh) => {
    const icons = await iconsFor(Boolean(fresh));
    return OS_DESKTOP ? { ...icons, [AI_APP]: ownIcon('orb'), [CONTACTS_APP]: ownIcon('contacts') } : icons;
  });
  h('orb:shortcut', (accel) => registerSummon(accel));
  h('shell:pin', ({ id, name, on }) => setPinned({ id, name, on }));
  // The start menu's Recent apps section: show it or hide it (a user preference).
  h('shell:setRecent', (on) => { store.updateSettings({ startRecent: on !== false }); return store.getSettings().startRecent; });
  // The Scorpion AI bar (search.html): a quick question answered right there by
  // the local model, with no tools and no chat history. A small answer; the bar
  // offers "Open in Scorpion AI" for anything longer.
  h('shell:ask', async (q) => {
    const text = String(q || '').trim().slice(0, 2000);
    if (!text) return { ok: false, error: 'empty' };
    if (activeSource().remote) return { ok: false, error: 'remote' }; // a remote model answers in the app, not inline
    if (!engine.isChatReady()) { try { await loadChat(); } catch { /* no model yet */ } }
    if (!engine.isChatReady()) return { ok: false, error: 'no-model' };
    try {
      const answer = await engine.complete({
        systemPrompt: 'You are Scorpion, a concise offline assistant on this computer. Answer the question directly and briefly — a few short sentences at most. If the question needs tools, files, or more room than that, say so in one line and suggest opening Scorpion AI.',
        text,
        maxTokens: 320,
        temperature: 0.3,
      });
      lastModelUse = Date.now();
      return { ok: true, answer: String(answer || '').trim() };
    } catch (err) {
      return { ok: false, error: err?.message || 'failed' };
    }
  });
  // The pinned apps with their icons, for the taskbar.
  h('shell:pinned', async () => {
    const known = await iconsFor(false).catch(() => ({}));
    return Promise.all(taskbarSettings().pinned.map(async (p) => ({ ...p, icon: known[p.id] || (/^[a-z]:\\/i.test(p.id) || p.id.endsWith('.app') ? await fileIcon(p.id) : null) })));
  });
  // Folders and files kept on the taskbar (Add a folder or file…): what each is, and its icon.
  h('shell:links', async () => Promise.all(taskbarSettings().links.map(async (l) => {
    let dir = false;
    try { dir = fs.statSync(l.path).isDirectory(); } catch { /* gone: still shown, it says so when opened */ }
    return { ...l, dir, icon: dir ? null : await fileIcon(l.path) };
  })));
  // Open one: a folder in Scorpion's Files (while Scorpion is the desktop) or the system's file manager, a file in its program.
  h('shell:linkOpen', (p) => { const target = String(p || ''); return fs.existsSync(target) && fs.statSync(target).isDirectory() ? openFolder(target) : winctl.openPath(target); });
  // Add a folder or file to the taskbar (the Customize panel in the orb's bar): the system's chooser, then they are kept on the bar.
  h('shell:addLinks', async () => {
    const owner = BrowserWindow.getFocusedWindow() || undefined;
    desktop.holdRail(true);
    const r = await dialog.showOpenDialog(owner, { title: 'Add to the taskbar', properties: ['openFile', 'openDirectory', 'multiSelections'] }).finally(() => desktop.holdRail(false));
    if (r.canceled || !r.filePaths.length) return false;
    const t = taskbarSettings();
    const known = new Set(t.links.map((l) => l.path));
    setTaskbarLook({ ...t, links: [...t.links, ...r.filePaths.filter((p) => !known.has(p)).map((p) => ({ path: p, name: path.basename(p) || p }))].slice(0, 24) });
    return true;
  });
  h('shell:apps', async (fresh) => {
    const list = (await winctl.listApps({ fresh: Boolean(fresh) })).map((a) => ({ id: a.id, name: a.name, removable: a.removable || null }));
    return OS_DESKTOP ? [...list, { id: AI_APP, name: 'Scorpion AI', removable: null }, { id: CONTACTS_APP, name: 'Contacts', removable: null }].sort((a, b) => a.name.localeCompare(b.name)) : list;
  });
  h('shell:launch', async ({ id, name }) => {
    if (OS_DESKTOP && id === AI_APP) { showView('ai'); return true; }
    if (OS_DESKTOP && id === CONTACTS_APP) { return showContacts(); }
    const done = await winctl.launchApp({ id, name }, { viaExplorer: desktop.shellMode() !== 'shell' });
    // For the start menu's "Recent" (kept quietly: nothing on screen changes).
    const t = store.getSettings().taskbar || {};
    store.updateSettings({ taskbar: { ...t, recent: addRecent(t.recent, id) } });
    return done;
  });
  h('shell:recent', () => store.getSettings().taskbar?.recent || []);
  // Scorpion OS's side menu (dashboard.js): whether it is out, and the free disk space.
  h('shell:dashboard', (arg) => {
    if (typeof arg?.open === 'boolean') store.updateSettings({ dashboardOpen: arg.open }); // its handle
    let freeGb = -1;
    try { const s = fs.statfsSync(app.getPath('home')); freeGb = Math.round((s.bavail * s.bsize) / 1e9); } catch { /* unknown */ }
    return { open: store.getSettings().dashboardOpen !== false, freeGb };
  });
  h('files:list', (dir) => listFolder(dir));
  // The start menu's search: your own files and folders by name.
  h('files:find', (q) => findNames(app.getPath('home'), String(q || '').slice(0, 100)));
  // Folder windows (folder.html).
  let fileClip = { items: [], move: false }; // cut or copied in one window, pasted in any
  const trashDir = () => path.join(app.getPath('home'), '.local', 'share', 'Trash', 'files');
  h('folder:places', () => ({ home: app.getPath('home'), desktop: app.getPath('desktop'), downloads: app.getPath('downloads'), documents: app.getPath('documents'), trash: trashDir() }));
  h('folder:clip', (next) => {
    if (next) fileClip = { items: (Array.isArray(next.items) ? next.items : []).map(String), move: Boolean(next.move) };
    return fileClip;
  });
  h('folder:restore', (items) => restoreFromTrash(trashDir(), (items || []).map(String)));
  h('folder:empty', () => emptyTrash(trashDir()));
  h('folder:changed', (dir) => { send('files:changed', {}); appWindows?.send('files:changed', { dir: String(dir || '') }); return true; });
  h('folder:open', (dir) => showFolder(String(dir), { fresh: true }));
  // The Contacts app's address book, kept on this computer (contacts.json).
  h('contacts:list', () => cleanContacts(store.readJson(store.paths.contacts, [])));
  h('contacts:save', (list) => { const clean = cleanContacts(Array.isArray(list) ? list : []); store.writeJson(store.paths.contacts, clean); return clean.length; });
  // What's on the desktop (the Desktop folder), for the desktop's icons.
  h('desktop:items', async () => {
    // A fresh account has none of these yet: without them their icons on the desktop open nothing.
    if (OS_DESKTOP) for (const n of ['desktop', 'downloads', 'documents']) fs.mkdirSync(app.getPath(n), { recursive: true });
    const list = await listFolder(app.getPath('desktop'));
    if (!OS_DESKTOP) return list;
    // Scorpion OS's desktop also has its own folders, which can't be renamed or removed.
    const bin = path.join(app.getPath('home'), '.local', 'share', 'Trash', 'files');
    fs.mkdirSync(bin, { recursive: true });
    const system = [['Files', app.getPath('home'), 'home'], ['Downloads', app.getPath('downloads'), 'download'], ['Documents', app.getPath('documents'), 'documents'], ['Recycle Bin', bin, 'trash']]
      .map(([name, p, emblem]) => ({ name, path: p, dir: true, system: true, emblem }));
    return { ...list, items: [...system, { name: 'Scorpion AI', path: AI_APP, dir: false, system: true, emblem: 'orb' }, ...(list.items || [])] };
  });
  // A new folder or document in a folder (Files and the desktop's right-click menu).
  h('files:new', ({ dir, kind }) => createItem(String(dir || ''), String(kind || '')));
  // macOS asks before an app reads Desktop, Documents, Downloads or other disks; Full Disk Access is how it is told
  // yes for everything. Only the system's own Privacy page is opened: the choice is the user's.
  h('files:privacy', () => (process.platform === 'darwin' ? shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles').then(() => true) : false));
  h('files:open', (p) => {
    // Scorpion OS: a folder opens in its own window, not by way of the system's file handler and a second start of the app.
    if (OS_DESKTOP && p === AI_APP) { showView('ai'); return p; }
    if (OS_DESKTOP && fs.statSync(String(p), { throwIfNoEntry: false })?.isDirectory()) return showFolder(String(p));
    return winctl.openPath(p);
  });
  h('local:ask', (ask) => localFiles(ask || {}));
  // A website (an orb bubble of your own), in the default browser: only web addresses.
  h('link:open', (url) => {
    const u = new URL(String(url));
    if (!/^https?:$/.test(u.protocol)) throw new Error('Only web addresses can be opened');
    showPreview(u.href, { web: true }); // Scorpion's own browser
    return true;
  });
  h('files:newFolder', ({ dir, name }) => { const p = path.join(dir, String(name || 'New folder').replace(/[\\/:*?"<>|]/g, '').trim() || 'New folder'); if (fs.existsSync(p)) throw new Error(`${path.basename(p)} already exists`); fs.mkdirSync(p); return p; });
  h('files:rename', ({ from, name }) => {
    const clean = String(name || '').replace(/[\\/:*?"<>|]/g, '').trim();
    if (!clean) throw new Error('Type a name');
    const to = path.join(path.dirname(from), clean);
    if (fs.existsSync(to)) throw new Error(`${clean} already exists`);
    fs.renameSync(from, to);
    return to;
  });
  h('files:paste', ({ items, dir, move }) => {
    const done = [];
    for (const from of items || []) {
      if (move) {
        const to = path.join(dir, path.basename(from));
        if (fs.existsSync(to)) throw new Error(`${path.basename(from)} already exists here`);
        try { fs.renameSync(from, to); } catch { winctl.copyPath(from, to); fs.rmSync(from, { recursive: true }); }
        done.push(to);
      } else done.push(winctl.copyPath(from, dir));
    }
    return done;
  });
  h('files:recycle', async (items) => { for (const p of items || []) await winctl.recyclePath(p); return true; });

  h('thread:create', (opts) => {
    const { agentId, mode, orb } = typeof opts === 'string' ? { agentId: opts } : opts || {};
    const t = store.createThread();
    if (orb) { t.orb = true; t.title = 'Orb conversation'; t.mode = 'chat'; store.saveThread(t); return t; } // voice and typing in the orb: kept apart from the chats
    if (agentId) t.agentId = agents.getAgent(agentId).id;
    if (['chat', 'plan', 'build'].includes(mode)) { t.mode = mode; if (mode !== store.getSettings().lastChatMode) store.updateSettings({ lastChatMode: mode }); }
    // The chat starts in the given workspace (which becomes the active one), or the active one.
    const wsId = typeof opts === 'object' && opts ? opts.workspaceId : null;
    if (wsId) send('settings:changed', workspaces.useWorkspace(wsId));
    t.workspace = store.getSettings().workspace || null;
    store.saveThread(t);
    return t;
  });
  h('thread:setAgent', ({ id, agentId }) => {
    const t = store.getThread(id);
    if (!t) throw new Error('Chat not found');
    t.agentId = agents.getAgent(agentId).id;
    store.saveThread(t);
    return t;
  });

  h('thread:setMode', ({ id, mode }) => {
    const t = store.getThread(id);
    if (!t) throw new Error('Chat not found');
    if (!['chat', 'plan', 'build'].includes(mode)) throw new Error('Unknown mode');
    t.mode = mode;
    store.saveThread(t);
    return t;
  });

  h('agents:save', (input) => agents.saveAgent(input));
  h('agents:delete', (id) => agents.deleteAgent(id));

  h('schedules:list', () => scheduleView());
  h('schedules:save', (input) => { const s = scheduler.saveSchedule(input); if (s.enabled) ensureTrayHint(); return s; });
  h('schedules:delete', (id) => scheduler.deleteSchedule(id));
  h('schedules:run', (id) => { scheduler.runNow(id).catch(() => {}); });
  h('dialog:folder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  h('app:setLoginStart', (mode) => setLoginStart(['tray', 'orb'].includes(mode) ? mode : 'off'));
  h('thread:get', (id) => liveThreads.get(id) || store.getThread(id));
  h('chat:typed', () => store.recentUserMessages());
  // ---- mods
  h('mods:state', () => ({ folder: mods.dir, safe: mods.safe, notice: mods.notice(), mods: mods.list() }));
  h('mods:payload', () => mods.payload());
  h('mods:error', ({ name, message } = {}) => { mods.recordError(name, message); return true; });
  h('mods:set', ({ name, enabled } = {}) => { const r = mods.setEnabled(name, enabled); if (r.reload) reloadScreens(); return r; });
  h('mods:rollback', ({ name } = {}) => { const r = mods.rollback(name); if (r.reload) reloadScreens(); return r; });
  h('mods:open', () => shell.openPath(mods.dir));
  h('mods:dismissNotice', () => { mods.dismissNotice(); return true; });
  h('mods:safeMode', () => { app.relaunch({ args: [...process.argv.slice(1).filter((a) => a !== '--safe-mode'), '--safe-mode'] }); app.exit(0); });
  h('thread:delete', (id) => { running.get(id)?.abort(); commandSessions.stop(id); store.deleteThread(id); memory.invalidateRecall(); });
  h('thread:rename', ({ id, title }) => { const t = store.getThread(id); if (t) { t.title = String(title).slice(0, 80); store.saveThread(t); } });

  h('chat:send', chatSend);
  h('chat:stop', (threadId) => running.get(threadId)?.abort());
  // An answer is yes, no, 'always' (this exact command), 'chat' (everything in this chat) or 'unrestricted' (Unrestricted mode, for every chat).
  h('chat:approve', ({ id, approved }) => {
    const answer = ['always', 'chat', 'unrestricted'].includes(approved) ? approved : Boolean(approved);
    approvals.get(id)?.(answer);
    if (LITE) controlOverlayAt?.task.asking(id, false);
    approvals.delete(id);
    approvalThreads.delete(id);
  });
  // Unrestricted mode for one chat, on or off (the strip across the top, and what "Allow for this chat" sets).
  h('thread:unrestricted', ({ threadId, on }) => {
    const t = store.getThread(threadId);
    if (!t) throw new Error('Chat not found');
    t.unrestricted = Boolean(on);
    store.saveThread(t);
    return t.unrestricted;
  });

  h('docs:add', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Add documents',
      filters: [{ name: 'Documents', extensions: rag.SUPPORTED_EXTENSIONS }],
      properties: ['openFile', 'multiSelections'],
    });
    if (r.canceled) return { added: [], errors: [] };
    const settings = store.getSettings();
    const added = [];
    const errors = [];
    for (const file of r.filePaths) {
      try { added.push(await rag.addDocument(file, settings, (p) => send('docs:progress', p))); } catch (err) { errors.push(`${path.basename(file)}: ${err.message}`); }
    }
    send('docs:progress', null);
    return { added, errors };
  });
  h('docs:remove', (id) => rag.removeDocument(id));

  h('memory:list', () => memory.listMemories());
  h('memory:add', (text) => memory.addMemory(text, 'user').memory);
  h('memory:update', ({ id, text }) => memory.updateMemory(id, text));
  h('memory:delete', (id) => memory.deleteMemory(id));
  h('memory:clear', () => memory.clearMemories());
}

// The UI may use the microphone (for voice chat), and the camera only while
// a feature you turned on needs it (hand gestures, faces, face lock). Nothing else: no screen, location or
// notifications from the page.
let cameraAllowed = false;
const cameraUsers = new Set(); // gestures, faces, enroll, lock
function allowMicAndGestureCamera() {
  const isOwnPage = (url) => String(url || '').startsWith('scorpion://');
  const allowedType = (t) => t === 'audio' || (t === 'video' && cameraAllowed);
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(isOwnPage(details?.requestingUrl ?? wc.getURL()) && permission === 'media'
      && (details?.mediaTypes ?? ['audio']).every(allowedType));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) => {
    return isOwnPage(origin) && permission === 'media' && allowedType(details?.mediaType ?? 'audio');
  });
}

// Starting minimized at login only makes sense if something is scheduled.
function ensureTrayHint() {
  if (keepsRunning()) ensureTray();
}

app.whenReady().then(async () => {
  if (!primary) return;
  store.initStore(app.getPath('userData'));
  // Scorpion Voice (lite): the first start turns the voice assistant on (flavor.js).
  if (LITE && !store.getSettings().liteInit) store.updateSettings(LITE_DEFAULTS);
  // Scorpion Voice answers quickly: after 1 s of quiet, not the 2.5 s Scorpion waits. A copy started before this keeps a pause the person chose.
  if (LITE && !store.getSettings().liteFastTalk) store.updateSettings({ liteFastTalk: true, ...(store.getSettings().talkPauseSec === 2.5 ? { talkPauseSec: 1 } : {}) });
  // Windows: the helper (windows, the mouse, the taskbar's room) is built and kept here.
  winHelper.initHelper(path.join(app.getPath('userData'), 'bin'));
  desktop.initShell({ plainDesktop: startsOnDesktop, hostExpected: () => OS_DESKTOP, BrowserWindow, screen, preload: path.join(__dirname, '..', 'preload.cjs'), dataDir: app.getPath('userData'), getMainWindow: () => win, showView, getLayout: () => taskbarSettings().layout, perf: currentPerf,
    autoHide: () => taskbarSettings().autoHide === true, railAway: () => store.getSettings().railAway !== false, edge: () => taskbarSettings().edge || null, tail: () => OS_DESKTOP || taskbarSettings().dock !== 'rail', railSize: (key) => taskbarSettings().sizes?.[key] ?? null });
  // Performance follows the power cable when "Light on battery" is on.
  applyPerf();
  powerMonitor.on('on-battery', applyPerf);
  powerMonitor.on('on-ac', applyPerf);
  setUpMouse(); // Scorpion's own mouse tool too, not only Voice's
  if (LITE) watchRest();
  winctl.setFolderOpener((dir, select) => showFolder(dir, { select }));
  if (OS_DESKTOP) appWindows = createAppWindows({ BrowserWindow, screen, preload: path.join(__dirname, '..', 'preload.cjs'), background: themeBg, icon: path.join(APP_ROOT, 'resources', 'icon.png'), onChange: sayBehind, savedBounds: savedWinBounds, rememberBounds: rememberWinBounds });
  // Apps inside the orb (orb-frame.js): the panel is given in CSS pixels of
  // Scorpion's window; Windows wants physical screen pixels.
  appIcons.initAppIcons({ app, nativeImage, dataDir: app.getPath('userData') });
  registerSummon();
  if (process.platform === 'win32') {
    dictation = createDictation({ BrowserWindow, screen, call: winHelper.call, url: 'scorpion://app/dictate.html', theme: () => store.getSettings().theme });
    registerDictationKey();
  }
  watchWindows();
  appFrame.initFrame({
    dataDir: app.getPath('userData'),
    panelToScreen: (r) => {
      const b = win.getContentBounds();
      const p = screen.dipToScreenRect(win, { x: Math.round(b.x + r.x), y: Math.round(b.y + r.y), width: Math.round(r.width), height: Math.round(r.height) });
      return { x: p.x, y: p.y, w: p.width, h: p.height };
    },
    notify: (v) => send('frame:changed', v),
    clips: () => store.getSettings().orbTileClip || {},
    setClip: (exe, dip) => store.updateSettings({ orbTileClip: { ...(store.getSettings().orbTileClip || {}), [exe]: dip } }),
  });
  if (process.platform === 'win32') appFrame.recover().catch(() => {});
  // Three starts as the desktop within three minutes means Scorpion keeps
  // failing: bring up the Windows desktop instead, so the PC stays usable.
  const asDesktop = shellLaunch && !desktop.recordShellStart();
  if (shellLaunch && !asDesktop) winctl.startExplorer().catch(() => {});
  if (asDesktop) process.on('uncaughtException', (err) => { console.error(err); winctl.explorerRunning().then((on) => on || winctl.startExplorer()).catch(() => {}); });
  if (!asDesktop) await desktop.recoverWorkArea().catch(() => {});
  secrets.initSecrets(safeStorage);
  voice.initVoice(store.paths.models);
  faces.initFaces(store.paths.models, app.getPath('userData'));
  insights.initFaceInsights(store.paths.models);
  initMediaModels(store.paths.models);
  initVision(store.paths.models);
  voiceCopy.initVoiceCopy(store.paths.models, app.getPath('userData'));
  library.initLibrary(app.getPath('userData'), {
    decode: decodeInWindow,
    busy: () => running.size > 0, // the scan waits while Scorpion is answering
    onStatus: (s) => send('library:status', s),
    onLowCpu: (on) => { libraryLowCpu = on; applyLowCpu(); },
  });
  library.watchFolders(true); // new, changed and deleted files are picked up live
  lock.initLock(app.getPath('userData'));
  skills.initSkills(path.join(APP_ROOT, 'src', 'skills'), app.getPath('userData'));
  // Mods: is this a safe-mode start (two unhealthy starts in a row, --safe-mode, or SCORPION_SAFE_MODE=1)? Then no mod loads.
  mods = createMods(path.join(app.getPath('userData'), 'mods'));
  const modsBoot = mods.boot({ forceSafe: process.argv.includes('--safe-mode') || process.env.SCORPION_SAFE_MODE === '1' });
  if (modsBoot.safe) console.error('[mods] safe mode:', modsBoot.recovered.join('; ') || 'mods are off');
  persona.initPersona(app.getPath('userData'));
  setInterval(() => runHeartbeat().catch(() => {}), 60_000); // check-ins, when due
  setInterval(() => runDream().catch(() => {}), 10 * 60_000); // dreaming, once a day when idle
  setInterval(() => unloadIfIdle().catch(() => {}), 30_000); // the model's memory, freed after the idle time in Settings
  gestures.initGestures(store.paths.models);
  allowMicAndGestureCamera();
  await autoSelectModels();
  serveApp();
  registerIpc();
  // Scorpion OS's session: the local connection for the native shell host,
  // once every handler it may call is registered.
  if (process.platform === 'linux' && process.env.XDG_SESSION_DESKTOP === 'scorpion') {
    startShellApi({ handlers, roots: [path.join(__dirname, '..', 'renderer'), path.join(__dirname, '..', 'shared')], gone: () => { desktop.useHost(false); sendTaskbarInset(); } }).catch((err) => console.error('shell API:', err));
  }
  createWindow();
  win.webContents.on('render-process-gone', () => { modsUnhealthy = true; });
  if (!LITE) loadMainMods().catch((err) => console.error('[mods]', err.message)); // Scorpion Voice has no mods
  // A start counts as healthy once it has run for a while without the screens crashing (or the person quit normally after a moment).
  setTimeout(() => { if (!modsUnhealthy) mods?.markHealthy(); }, 25_000);
  orbPet = createOrbPet({ BrowserWindow, screen, preload: path.join(__dirname, '..', 'preload.cjs'), windowRects: winctl.windowRects, enabled: () => store.getSettings().orbPet !== false,
    onClick: () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } } });
  if (!LITE) {
    orbFloat = createOrbFloat({ BrowserWindow, screen, preload: path.join(__dirname, '..', 'preload.cjs'), getSaved: () => store.getSettings().orbFloatPlace, save: (p) => store.updateSettings({ orbFloatPlace: p }), onMode: (m) => send('float:mode', { ...m, desktop: OS_DESKTOP }), });
    for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, () => orbFloat.keep());
    floatSync({ again: true });
  }
  if (asDesktop) await desktop.startShell('shell').then(() => orbPet.start()).catch((err) => { console.error(err); return winctl.startExplorer(); });
  else if (!LITE && process.platform === 'win32' && store.getSettings().taskbarAlwaysOn !== false) desktop.startShell('bar').then(() => { desktop.raiseTaskbar(); sendTaskbarInset(); }).catch((err) => console.error(err));
  if (!LITE) scheduler.startScheduler(runScheduled); // Scorpion Voice has no schedules
  // Accessibility from last time: Scorpion's zoom everywhere; on Scorpion OS
  // also the screen reader and keyboard (Windows starts its own).
  win.webContents.once('did-finish-load', () => applyAccess(accessSettings(), process.platform === 'linux' ? ACCESS_FEATURES : ['bigText']).catch((err) => console.error('accessibility:', err.message)));
  // A new screen or resolution (Automatic interface size follows it).
  screen.on('display-metrics-changed', () => { if (store.getSettings().uiScale === 'auto') applyZoom().catch(() => {}); });
  if (process.platform === 'linux') {
    updates = createUpdates({ sys: winctl, send, getSettings: store.getSettings, updateSettings: store.updateSettings, onInstallAsked: () => showView('settings', { section: 'system' }) });
    updates.start();
  } else { // Scorpion Voice (lite) updates from its own releases (app-updates.js voice)
    // Scorpion Voice updates inside itself (code-update.js): started by boot.js, which says which version is the installed one.
    const inApp = LITE && app.isPackaged && !portableDir && globalThis.scorpionInstalled;
    if (inApp) setTimeout(() => { try { healthyCode(app.getPath('userData'), app.getVersion(), globalThis.scorpionInstalled); } catch { /* next start */ } }, 10_000);
    appUpdates = createAppUpdates({
      voice: LITE,
      relaunch: () => { app.relaunch(); quitting = true; app.quit(); },
      code: inApp ? createCodeUpdates({
        data: app.getPath('userData'), resources: process.resourcesPath, installed: globalThis.scorpionInstalled,
        fetchJson: async (url) => { const res = await net.fetch(url); if (!res.ok) throw new Error(`GitHub answered ${res.status}`); return res.json(); },
        fetchBytes: async (url, onPercent) => {
          const res = await net.fetch(url);
          if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
          const total = Number(res.headers.get('content-length')) || 0, parts = [];
          let got = 0;
          for await (const c of res.body) { got += c.length; if (got > 64 * 1024 * 1024) throw new Error('The update is too big.'); parts.push(Buffer.from(c)); if (total) onPercent(Math.min(100, Math.round((got / total) * 100))); }
          return Buffer.concat(parts);
        },
      }) : null,
      // What the updater does, a line each (which version, how much it downloads: only the changes or the whole file); the file stays small.
      log: (level, message) => {
        try {
          const f = path.join(app.getPath('userData'), 'updater.log');
          if (fs.existsSync(f) && fs.statSync(f).size > 200 * 1024) fs.renameSync(f, `${f}.old`);
          fs.appendFileSync(f, `${new Date().toISOString()} ${level} ${String(message).split('\n')[0].slice(0, 300)}\n`);
        } catch { /* a log that cannot be written is not worth stopping an update for */ }
      },
      version: app.getVersion(),
      packaged: app.isPackaged,
      portable: Boolean(portableDir) && !process.env.SCORPION_DATA_DIR,
      getSettings: store.getSettings,
      saveSettings: (patch) => { store.updateSettings(patch); },
      send,
      openExternal: (url) => shell.openExternal(url),
      // macOS: only a copy signed with an Apple Developer ID can replace itself (docs/signing-mac.md).
      macSigned: () => new Promise((resolve) => {
        const bundle = path.resolve(process.execPath, '..', '..', '..');
        execFileCb('codesign', ['-dv', '--verbose=2', bundle], { timeout: 8000 }, (err, out, errOut) => resolve(!err && /Authority=Developer ID Application/.test(`${out}${errOut}`)));
      }),
      notify: ({ title, body, onClick }) => {
        if (!Notification.isSupported()) return;
        const n = new Notification({ title, body, silent: false });
        n.on('click', () => { if (onClick) onClick(); else showWindow(); });
        n.show();
      },
      fetchJson: async (url) => {
        const res = await net.fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': `${LITE ? 'ScorpionVoice' : 'Scorpion'}/${app.getVersion()}` } });
        if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
        return res.json();
      },
    });
    appUpdates.start();
  }
  for (const server of store.getSettings().mcpServers || []) if (server.enabled) connectMcp(server).catch(() => {});
  startTelegram().catch(() => {});
  if (rcAvailable && rcSettings().enabled) getRc().start().catch(() => {});
  // Pick up new and changed files a little after start-up.
  if (!LITE) setTimeout(() => { if (library.libraryStatus().folders.length) library.scan().catch(() => {}); }, 20000);
  ensureTrayHint();
  if (startHidden && !keepsRunning()) showWindow();
  // Full mode from the start (once the window is on screen, so nothing flashes).
  if (!LITE && !startHidden && store.getSettings().fullModeAtStart !== false && !OS_DESKTOP && !accessSettings().keyboard) { if (win.isVisible()) setFullMode(true); else win.once('show', () => setFullMode(true)); }
  // Signed in with "Open the orb": Scorpion fills the screen with the orb.
  // Scorpion Voice (lite) always starts as the orb: it is a voice assistant first.
  if (LITE && !asDesktop) showView('orb', { signin: true }); // the small orb stays small
  else if (startOrb && !asDesktop) { win.maximize(); showView('orb', { signin: true }); }
  app.on('activate', showWindow);
});

// Starting Scorpion again brings it forward; a few words in the command line
// are commands from the system (Scorpion OS's session keys, labwc rc.xml):
// --orb the orb with search ready, --exit-full leaves full mode.
app.on('second-instance', (e, argv) => {
  if (argv.includes('--exit-full')) { setFullMode(false); return; }
  // --osd volume|brightness: the session's keys changed a level; show it.
  if (argv.includes('--osd')) { showOsd(argv[argv.indexOf('--osd') + 1] || 'volume'); return; }
  // --start (Super+S): the start menu in the tail's corner; Apps where there is no tail.
  if (argv.includes('--start')) {
    if (desktop.hosted()) send('shell:start', true); else showView('apps');
    return;
  }
  // --panel=quick|notify (Super+A, Super+N): the panel beside the clock.
  const panel = argv.find((a) => a.startsWith('--panel='));
  if (panel) { const name = panel.slice('--panel='.length); if (['quick', 'notify', 'power'].includes(name)) send('shell:start', name); return; }
  if (argv.includes('--settings')) { showView('settings'); return; } // Super+I
  // --files=<folder> (Scorpion Files, usr/lib/scorpion-os/scorpion-files).
  const folder = argv.find((a) => a.startsWith('--files='));
  if (folder) { showFolder(folder.slice('--files='.length) || app.getPath('home'), { fresh: true }); return; }
  showWindow();
  if (argv.includes('--orb')) { if (navReady) send('nav:view', { view: 'orb', search: true }); else pendingNav = { view: 'orb', search: true }; }
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin' && !keepsRunning() && !desktop.shellMode()) app.quit(); });
app.on('will-quit', () => { voiceCopy.stopSpeech(); orbPet?.stop(); orbFloat?.stop(); rc?.stop().catch(() => {}); siteServer.stopAll().catch(() => {}); stopKeyWatch(); globalShortcut.unregisterAll(); winHelper.stopHelper(); });
app.on('before-quit', (e) => {
  if (!modsUnhealthy && process.uptime() > 8) mods?.markHealthy();
  // Leaving the desktop: put the screen area back (and the Windows desktop,
  // when Scorpion was it) before quitting.
  if (appFrame.framed()) { e.preventDefault(); appFrame.setPanel(null).finally(() => app.quit()); return; }
  leaving = true;
  orbFloat?.stop();
  desktop.setAway(false);
  commandSessions.stopAll();
  devServers.stopAll(); // servers started from Scorpion stop with it
  previewPane?.destroy();
  if (desktop.shellMode()) { e.preventDefault(); for (const w of BrowserWindow.getAllWindows()) w.hide(); desktop.stopShell().finally(() => app.quit()); return; }
  winctl.stopPsKept();
  quitting = true; scheduler.stopScheduler(); for (const m of mcp.allStatus()) mcp.disconnect(m.id); tg?.stop(); for (const c of running.values()) c.abort(); engine.shutdown(); });
