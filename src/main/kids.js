// Kids mode: Scorpion for a child, with a grown-up's PIN in charge. What a
// child may do is decided here, in the main process, so the kids screen is
// only the face of it: the agent is offered a short list of safe tools, chats
// run on this computer only, the day's time limit is counted and enforced
// here, and grown-up settings refuse to change until the parent zone is open.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson, newId } from './store.js';

// The only tools a child's chat is offered. No shell, files, code, web,
// computer control, delegation, skills, MCP or browser tools: everything not
// listed is left out, so a tool added to Scorpion later is off for kids too.
export const KIDS_TOOLS = new Set(['calculator', 'remember', 'forget']);
export const kidsToolAllowed = (name) => KIDS_TOOLS.has(name);

export const AGES = [8, 9, 10];
export const ACTIVITIES = ['ask', 'homework', 'stories', 'quiz']; // chats; Pictures (pictures.js) is not a chat
export const DEFAULT_KIDS = { name: '', age: 10, dailyMinutes: 60 };
export const MAX_MINUTES = 240;

// The parent zone's settings, cleaned: a first name only, an age from 8 to 10,
// a daily limit from 10 minutes to 4 hours (0 = no limit).
export function cleanKids(input = {}) {
  const k = { ...DEFAULT_KIDS, ...(input || {}) };
  const name = String(k.name || '').replace(/[^\p{L}\p{M}' -]/gu, '').trim().split(/\s+/)[0] || '';
  const age = AGES.includes(Number(k.age)) ? Number(k.age) : DEFAULT_KIDS.age;
  let minutes = Math.round(Number(k.dailyMinutes));
  if (!Number.isFinite(minutes) || minutes < 0) minutes = DEFAULT_KIDS.dailyMinutes;
  if (minutes > 0) minutes = Math.min(MAX_MINUTES, Math.max(10, minutes));
  return { name: name.slice(0, 30), age, dailyMinutes: minutes };
}

// The settings a child's turn runs with: a plain chat, offline, nothing
// approved by itself, no workspace, no instructions from the grown-up's chats.
export function kidsTurnSettings(base) {
  return {
    ...base,
    kidsMode: true,
    kids: cleanKids(base.kids),
    mode: 'chat',
    online: false,
    browserEnabled: false,
    workspace: null,
    fileAccess: 'ask',
    allowedFolders: [],
    autoApprove: false,
    commandAllowlist: [],
    recallEnabled: false, // the grown-up's other chats are never brought in
    systemPrompt: '',
    temperature: Math.min(Number(base.temperature) || 0.6, 0.7),
  };
}

// Chats in Kids mode run on this computer, or on a server on the home network
// (Ollama, LM Studio); never on a cloud service.
export function kidsSourceAllowed(src, isLocalUrl) {
  if (!src) return false;
  if (!src.remote) return true;
  return Boolean(src.baseUrl && isLocalUrl(src.baseUrl));
}

// IPC channels that stay shut while Kids mode is on and the parent zone is
// closed: grown-up settings, models, files, connections, schedules, memory,
// installing things, and opening links on the internet.
const BLOCKED_PREFIXES = [
  'settings:', 'skills:', 'persona:', 'intents:', 'sources:', 'telegram:', 'browser:', 'mcp:', 'library:', 'faces:',
  'insights:', 'model:', 'workspace', 'agents:', 'schedules:', 'docs:', 'memory:', 'files:', 'const:', 'sys:', 'chat:',
];
const BLOCKED = new Set([
  'lock:setPin', 'lock:enable', 'thread:get', 'thread:create', 'thread:delete', 'thread:rename', 'thread:setAgent', 'thread:setMode',
  'dialog:folder', 'app:setLoginStart', 'link:open', 'shell:install', 'voice:install', 'voice:uninstall', 'voice:installLanguage',
  'gestures:install', 'gestures:uninstall', 'desktop:addBackgrounds', 'desktop:setBackground', 'desktop:removeBackground', 'desktop:pickWallpaper',
]);
// Grown-up calls of Kids mode itself (the rest of kids:* is the child's screen).
const PARENT_CHANNELS = new Set(['kids:save', 'kids:extend', 'kids:history', 'kids:clearMemory', 'kids:installPictures', 'kids:uninstallPictures', 'kids:pictureHistory', 'kids:progress']);
export function kidsChannelBlocked(channel) {
  const c = String(channel || '');
  return BLOCKED.has(c) || PARENT_CHANNELS.has(c) || BLOCKED_PREFIXES.some((p) => c.startsWith(p));
}
export const isParentChannel = (channel) => PARENT_CHANNELS.has(channel);

// ---------- the daily time limit ----------
// Usage is kept per local calendar day: { day: 'YYYY-MM-DD', usedMs }.
export function dayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const usedToday = (state, now = Date.now()) => (state?.day === dayKey(now) ? Math.max(0, Number(state.usedMs) || 0) : 0);
export function addUsage(state, ms, now = Date.now()) {
  // A long gap (the computer slept) counts at most one tick, never hours.
  const add = Math.max(0, Math.min(Number(ms) || 0, 60_000));
  return { day: dayKey(now), usedMs: usedToday(state, now) + add };
}
// A grown-up gives extra time today (or takes it back with a negative number).
export function extendToday(state, minutes, now = Date.now()) {
  return { day: dayKey(now), usedMs: Math.max(0, usedToday(state, now) - Math.round(Number(minutes) || 0) * 60_000) };
}
// Whole minutes left today (rounded up, so "1 min" shows until it's gone);
// null when there is no limit.
export function minutesLeft(dailyMinutes, state, now = Date.now()) {
  const limit = Number(dailyMinutes) || 0;
  if (limit <= 0) return null;
  return Math.max(0, Math.ceil((limit * 60_000 - usedToday(state, now)) / 60_000));
}
export const timeUp = (dailyMinutes, state, now = Date.now()) => minutesLeft(dailyMinutes, state, now) === 0;

// ---------- a child's memory ----------
// Kept apart from the grown-up's memory, and only two kinds of fact: the
// child's first name and what they like. Anything that looks like a way to
// find or reach them (address, school, phone, email, passwords, birthdays)
// is never saved.
const PERSONAL_RE = /\b(address|street|road|avenue|lane|live[sd]?|living|house|home|apartment|flat|zip|postcode|postal|city|town|village|school|class(room)?|teacher|phone|mobile|cell|number|email|e-mail|@|password|passcode|pin|secret|login|username|birthday|born|age|years? old|surname|last name|family name|mom|mum|dad|parents?|brother|sister|location|gps|instagram|tiktok|snapchat|discord)\b/i;
const NAME_RE = /\b(name is|called|goes by)\b/i;
const INTEREST_RE = /\b(likes?|loves?|enjoys?|favou?rite|interested in|into|fan of|plays?|collects?|wants to be|dreams of|good at|hobby|hobbies)\b/i;
export function kidMemoryAllowed(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 160) return false;
  if (/\d{3,}/.test(t) || PERSONAL_RE.test(t)) return false;
  return NAME_RE.test(t) || INTEREST_RE.test(t);
}

let dir = null;
export function initKids(dataDir) { dir = dataDir; }
const timeFile = () => path.join(dir, 'kids-time.json');
const memoryFile = () => path.join(dir, 'kids-memory.json');

export const readUsage = () => readJson(timeFile(), { day: dayKey(), usedMs: 0 });
export const saveUsage = (state) => writeJson(timeFile(), state);

const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// The same calls as memory.js, so the remember and forget tools work on it.
export const kidsMemory = {
  listMemories: () => readJson(memoryFile(), []),
  addMemory(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!kidMemoryAllowed(clean)) throw new Error('Kids mode keeps only a first name and what the child likes');
    const list = kidsMemory.listMemories();
    const existing = list.find((m) => norm(m.text) === norm(clean));
    if (existing) return { memory: existing, duplicate: true };
    const memory = { id: newId(), text: clean, source: 'agent', createdAt: Date.now() };
    writeJson(memoryFile(), [...list, memory].slice(-30));
    return { memory, duplicate: false };
  },
  forgetMemory(query) {
    const list = kidsMemory.listMemories();
    const q = norm(query);
    const target = list.find((m) => m.id === query) || list.find((m) => norm(m.text).includes(q) || q.includes(norm(m.text)));
    if (!target) return null;
    writeJson(memoryFile(), list.filter((m) => m.id !== target.id));
    return target;
  },
  clear: () => writeJson(memoryFile(), []),
  memoryPromptBlock() {
    const list = kidsMemory.listMemories();
    return list.length ? `What you remember about the child (use it kindly; don't recite it):\n${list.map((m) => `- ${m.text}`).join('\n')}` : '';
  },
  invalidateRecall() {},
};

// The remember tool in a child's chat: facts that aren't a first name or an
// interest are turned down before they reach any file.
export function kidsTool(name, tool) {
  if (name !== 'remember') return tool;
  return {
    ...tool,
    description: 'Save the child\'s first name or something they like (a hobby, a favourite animal or book). Never anything else: no address, school, phone, passwords or family details.',
    run(args, ctx) {
      const facts = [].concat(args?.facts || []);
      const ok = facts.filter(kidMemoryAllowed);
      const refused = facts.filter((f) => !kidMemoryAllowed(f)).map((f) => `Not saved (Kids mode keeps only a first name and interests): ${f}`);
      const saved = ok.length ? tool.run({ ...args, facts: ok }, ctx) : '';
      return [saved, ...refused].filter(Boolean).join('\n') || 'Nothing to remember.';
    },
  };
}

// A new chat on the kids screen.
export function newKidsThread(createThread, activity) {
  const t = createThread();
  t.kids = true;
  t.mode = 'chat';
  t.activity = ACTIVITIES.includes(activity) ? activity : 'ask';
  t.title = { ask: 'Ask me', homework: 'Homework', stories: 'Story time', quiz: 'Quiz' }[t.activity];
  t.workspace = null;
  return t;
}

// The pictures the child made (pictures.js), kept so a grown-up can see them:
// kids-pictures/<id>.png and an index with what was asked and the seed.
const picturesDir = () => path.join(dir, 'kids-pictures');
const picturesIndex = () => path.join(picturesDir(), 'index.json');
const MAX_PICTURES = 200;
export const kidsPictures = {
  list: () => readJson(picturesIndex(), []),
  save(png, { prompt, seed }) {
    fs.mkdirSync(picturesDir(), { recursive: true });
    const entry = { id: newId(), prompt: String(prompt).slice(0, 200), seed, at: Date.now() };
    fs.writeFileSync(path.join(picturesDir(), `${entry.id}.png`), png);
    const list = [...kidsPictures.list(), entry];
    for (const old of list.splice(0, Math.max(0, list.length - MAX_PICTURES))) fs.rmSync(path.join(picturesDir(), `${old.id}.png`), { force: true });
    writeJson(picturesIndex(), list);
    return entry;
  },
  dataUrl(id) {
    if (!/^[a-z0-9]+$/i.test(String(id))) return null;
    try { return `data:image/png;base64,${fs.readFileSync(path.join(picturesDir(), `${id}.png`)).toString('base64')}`; } catch { return null; }
  },
};

// What a grown-up sees of the child's chats: who said what, and when.
export function historyView(threads) {
  return threads.filter((t) => t?.kids && t.messages?.length).map((t) => ({
    id: t.id, title: t.title, activity: t.activity, updatedAt: t.updatedAt,
    messages: (t.messages || []).map((m) => ({
      role: m.role,
      createdAt: m.createdAt,
      text: (m.role === 'user' ? m.text : (m.blocks || []).filter((b) => b.type === 'text').map((b) => b.text).join('') || m.error || '').trim(),
    })),
  })).sort((a, b) => b.updatedAt - a.updatedAt);
}
