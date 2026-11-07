// Persistence for settings and chat threads. Everything lives in the OS app-data
// folder (Electron's userData), so Scorpion never needs a server or an account.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DEFAULT_SETTINGS = {
  chatModel: null, // absolute path to a .gguf
  chatSource: 'local', // 'local' (the .gguf above) or the id of one of the providers below
  providers: [], // other model sources: { id, kind, name, baseUrl, model, contextSize } (keys live in secrets.json)
  telegram: { enabled: false, allowed: [], pending: [] }, // phone chats: allowed { chatId, name, threadId }, pending { chatId, name, code }
  mcpServers: [], // MCP tool servers: { id, name, transport: 'stdio'|'http'|'sse', command, args, url, enabled, trusted }
  fallbackSource: null, // used when the chosen source fails before answering: 'local', a provider id, or null
  embedModel: null, // absolute path to an embedding .gguf (for documents)
  workspace: null, // the active workspace: the folder new chats start in
  workspaces: [], // saved workspaces: { id, name, path, addedAt, lastUsed }
  allowedFolders: [], // other folders the user chose "Always allow" for
  online: false, // Online mode: web search and page reading for the agent
  browserEnabled: true, // in Online mode, the agent may also use its own browser window
  fileAccess: 'ask', // 'ask' = workspace + allowed folders; 'full' = every file on the computer
  contextSize: 8192,
  gpuLayers: 'auto', // 'auto' or how many model layers to run on the GPU (0 = CPU only)
  temperature: 0.6,
  preciseAnswers: true, // questions of fact are answered with low randomness (temperature 0.2)
  thinking: 'auto', // gpt-oss reasoning effort: 'auto' (low for conversation, medium for Plan/Build), 'low', 'medium', 'high'
  voiceModel: 'auto', // model for spoken turns: 'auto' (a fast one when the chat model is slow here), 'same', or a .gguf path
  lastChatMode: 'build',
  faceInsightsLive: true, // Interact's face camera shows expression, age and gender (when installed)
  lockLiveness: true, // face lock refuses photos and screens (when liveness is installed) // mode of the newest chat, used to warm the model up for the next one
  autoApprove: false, // run write/exec tools without asking
  commandAllowlist: [], // exact commands the user chose "Always allow" for
  memoryEnabled: true, // saved memories + remember/forget tools
  recallEnabled: true, // bring back relevant snippets from other chats
  dreamingEnabled: true, // once a day, when idle, turn recent chats into lasting memories
  systemPrompt: '',
  heartbeatEnabled: false, // check-ins: review HEARTBEAT.md on a timer
  heartbeatMinutes: 60,
  heartbeatHours: '08:00-22:00', // active hours; outside them no check-ins
  heartbeatThreadId: null, // the "Check-ins" chat
  theme: 'classic', // classic | hellfire | bloodmoon | smoke | molten | bone
  glass: 'auto', // 'auto' (native glass where the OS supports it) or 'off'
  voiceSpeak: false, // read replies aloud
  voiceName: 'af_heart', // Kokoro voice id
  voiceSpeed: 1, // 0.5–2
  voiceLanguage: 'en', // the language you speak and Scorpion replies in (see voice.js LANGUAGES)
  // The summon wheel (Settings → Windows and taskbar): its size and the
  // button's, the recent windows around it, the frosted glass behind it.
  wheel: { size: 'normal', button: 'normal', recent: true, frosted: true },
  backgrounds: [], // pictures added for the desktop background (paths)
  background: null, // the one chosen, or null for the system's own
  fullWallpaper: 'system', // full mode's desktop background: 'system' (the desktop's picture), 'theme' (the theme's colours), 'none', or a picture's path
  fullModeAtStart: true, // Scorpion starts in full mode: the whole screen, over every window (Ctrl+Esc or Esc twice to leave, F11 back)
  constellationShortcut: 'Super+Space', // summons the constellation launcher (falls back to Win+Alt+Space)
  // The constellation map: recommendations (relevance ordering and suggestions), motion, bigger items, high contrast.
  constellation: { recommend: true, motion: true, large: false, contrast: false },
  // Scorpion's taskbar: pinned apps ({ id, name }: a Start menu app or a program path), app
  // names or icons only, centered, size, look, hiding by itself until the pointer reaches
  // its edge, and which items show.
  taskbar: { pinned: [], labels: true, center: false, size: 'normal', style: 'holo', autoHide: false, show: { network: true, battery: true, volume: true, clock: true, notifications: true, mail: true, chat: true } },
  taskbarAlwaysOn: true, // Windows: the holographic taskbar in place of the Windows one whenever Scorpion runs
  orbDesktop: true, // as the Windows desktop, show the orb (false: the Home page)
  orbGreet: true, // at sign-in, the orb greets the person it recognizes (face recognition installed)
  orbSpeakEvents: false, // the orb says PC events out loud (battery, downloads, schedules, check-ins)
  orbApps: true, // while the orb is open, apps open inside it (framed in its panel)
  orbBubbles: null, // the bubbles around the orb (orb-bubbles.js; null: the usual ones)
  orbLook: 'classic', // the orb's screen: 'classic' (the 3D sphere) or 'constellation' (a map of your projects)
  performance: 'full', // 'full' | 'balanced' | 'light' (Settings → General → Performance)
  performanceOnBattery: false, // Light while running on battery
  welcomeDone: false, // the spoken first start was shown (welcome.js)
  access: { bigText: false, screenReader: false, keyboard: false }, // accessibility (main.js applyAccess)
  summonDot: true, // Windows: the summon dot floats over the desktop while Scorpion's window is away
  railAway: true, // Windows: and the rail (open windows, clock, notifications) with it
  dotAt: null, // where the summon dot was dragged ({ x, y } as fractions of the screen; null: its corner)
  stage: true, // Stage, the windows' strip from the left edge (Windows; Scorpion OS)
  appsFull: true, // an app's window fills the screen when it opens (Windows; Scorpion OS)
  minimizeToStage: true, // a window minimized flies into Stage's strip
  updatesAnnounced: '', // Scorpion OS: the set of updates last announced (updates.js), so each is said once
  appUpdates: true, // Windows and macOS: look for new versions of Scorpion on GitHub by itself (app-updates.js)
  handsAlwaysOn: true, // hand gestures on (camera; off while minimized); on Windows the hand is the mouse everywhere
  wakeWord: false, // saying "Scorpion" starts listening while the orb is open
  kidsMode: false, // Kids mode: the kids screen and a child's safe agent (kids.js); changed only behind the PIN
  kids: { name: '', age: 10, dailyMinutes: 60 }, // its parent zone: the child's first name, age level (8–10), daily minutes (0 = no limit)
  settingsVersion: 0, // which of the steps below these settings have been through
};

// Settings carry a version. Each step brings settings written by an older
// Scorpion up to date, once, the first time they're read (and the file is
// saved at the new version). Add a step at the end when the meaning of a
// setting changes; never edit or reorder the ones already shipped.
const MIGRATIONS = [
  // 1. The stones-on-a-horizon taskbar ("gravity") was removed: the edge rail instead.
  (s) => { if (s.taskbar?.layout === 'gravity') s.taskbar = { ...s.taskbar, layout: 'orbit' }; },
  // 2. The summon wheel's settings gained keys: an older, partial one gets the rest.
  (s) => { if (s.wheel && typeof s.wheel === 'object') s.wheel = { ...DEFAULT_SETTINGS.wheel, ...s.wheel }; },
  // 3. The taskbar's settings gained keys (notifications, mail and chat among
  //    what it shows): fill in what an older one is missing, keep what it has.
  (s) => {
    if (!s.taskbar || typeof s.taskbar !== 'object') return;
    s.taskbar = { ...DEFAULT_SETTINGS.taskbar, ...s.taskbar, show: { ...DEFAULT_SETTINGS.taskbar.show, ...(s.taskbar.show || {}) } };
  },
];
export const SETTINGS_VERSION = MIGRATIONS.length;
// Settings as read from disk, brought up to the current version (a copy).
// Settings from a newer Scorpion are left as they are.
export function migrateSettings(raw) {
  const s = { ...(raw || {}) };
  let v = Math.max(0, Number(s.settingsVersion) || 0);
  if (v >= SETTINGS_VERSION) return s;
  for (; v < SETTINGS_VERSION; v++) MIGRATIONS[v](s);
  s.settingsVersion = SETTINGS_VERSION;
  return s;
}

let dataDir = null;

export function initStore(dir) {
  dataDir = dir;
  fs.mkdirSync(path.join(dataDir, 'threads'), { recursive: true });
}

export const paths = {
  get data() { return dataDir; },
  get models() { return path.join(dataDir, 'models'); },
  get rag() { return path.join(dataDir, 'rag'); },
  get settings() { return path.join(dataDir, 'settings.json'); },
  thread(id) { return path.join(dataDir, 'threads', `${safeId(id)}.json`); },
};

function safeId(id) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid id');
  return id;
}

// Tolerates a UTF-8 byte-order mark (Notepad and PowerShell like to add one).
export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return fallback; }
}

// Write to a temp file then rename, so a crash mid-write never corrupts data.
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1));
  fs.renameSync(tmp, file);
}

export function getSettings() {
  const raw = readJson(paths.settings, null);
  // A first start: nothing to bring up to date.
  if (!raw) return { ...DEFAULT_SETTINGS, settingsVersion: SETTINGS_VERSION };
  const s = migrateSettings(raw);
  if (s.settingsVersion !== raw.settingsVersion) writeJson(paths.settings, s);
  return { ...DEFAULT_SETTINGS, ...s };
}

export function updateSettings(patch) {
  const allowed = Object.keys(DEFAULT_SETTINGS);
  const next = getSettings();
  for (const [k, v] of Object.entries(patch || {})) if (allowed.includes(k)) next[k] = v;
  writeJson(paths.settings, next);
  return next;
}

export function newId() {
  return Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}

export function createThread() {
  const now = Date.now();
  const thread = { id: newId(), title: 'New chat', createdAt: now, updatedAt: now, messages: [], history: null };
  writeJson(paths.thread(thread.id), thread);
  return thread;
}

export function getThread(id) {
  return readJson(paths.thread(id), null);
}

export function saveThread(thread) {
  thread.updatedAt = Date.now();
  writeJson(paths.thread(thread.id), thread);
}

export function deleteThread(id) {
  fs.rmSync(paths.thread(id), { force: true });
}

// The grown-up's chats; with { kids: true }, the kids screen's chats instead.
// Kept apart, so a child's chats never show in the sidebar, recall or dreams.
export function listThreads({ kids = false } = {}) {
  const dir = path.join(dataDir, 'threads');
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => readJson(path.join(dir, f), null))
    .filter((t) => t && Boolean(t.kids) === kids)
    .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

// The app used to be called Kenzo. On first start under the new name, move the
// old data folder over (chats, memory, settings, models) and repoint settings
// that hold absolute paths into it. Never deletes anything.
export function migrateFromKenzo(newDir, oldDir) {
  if (fs.existsSync(path.join(newDir, 'settings.json')) || !fs.existsSync(path.join(oldDir, 'settings.json'))) return false;
  let moved = false;
  if (!fs.existsSync(newDir)) {
    // Same drive, so a rename is instant even with gigabytes of models.
    try { fs.renameSync(oldDir, newDir); moved = true; } catch { /* in use: copy below */ }
  }
  if (!moved) fs.cpSync(oldDir, newDir, { recursive: true, force: false, errorOnExist: false });
  const file = path.join(newDir, 'settings.json');
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    for (const key of ['chatModel', 'embedModel']) {
      if (typeof s[key] === 'string' && s[key].toLowerCase().startsWith(oldDir.toLowerCase())) s[key] = newDir + s[key].slice(oldDir.length);
    }
    fs.writeFileSync(file, JSON.stringify(s, null, 1));
  } catch { /* unreadable settings: defaults apply */ }
  return true;
}
