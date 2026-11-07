import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import * as store from '../src/main/store.js';
import * as agents from '../src/main/agents.js';
import * as kids from '../src/main/kids.js';
import { buildFunctions, buildSystemPrompt } from '../src/main/agent.js';
import { isLocalUrl } from '../src/main/remote.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-kids-'));
store.initStore(dir);
kids.initKids(dir);

// Everything a grown-up's Build chat could be offered, on, so Kids mode has to take it away.
const everything = {
  ...store.getSettings(), mode: 'build', online: true, browserEnabled: true, workspace: os.tmpdir(), fileAccess: 'full', autoApprove: true, memoryEnabled: true,
};
const extraTools = {
  mcp_github__create_issue: { access: 'exec', description: 'An MCP tool.', params: { type: 'object' }, run: () => 'ran' },
  browser_open: { access: 'web', description: 'The agent browser.', params: { type: 'object' }, run: () => 'ran' },
};
const ctx = (settings) => ({
  settings, agent: agents.getAgent('scorpion'), rag: { hasDocuments: () => true }, memory: kids.kidsMemory, emit() {},
  requestApproval: async () => true, requestFolderAccess: async () => null, runHelper: async () => 'helper ran', streamedText: () => '',
  facesReady: true, libraryReady: true, mediaReady: true, windowsReady: true, extraTools,
});

test('a child\'s chat is offered only the calculator and the child\'s memory', () => {
  const grownUp = Object.keys(buildFunctions(ctx(everything)));
  for (const n of ['run_command', 'write_file', 'edit_file', 'move_file', 'run_code', 'web_search', 'read_webpage', 'mcp_github__create_issue', 'browser_open', 'ask_agent']) {
    assert.ok(grownUp.includes(n), `${n} is there for grown-ups (so the next check means something)`);
  }
  const child = Object.keys(buildFunctions(ctx(kids.kidsTurnSettings(everything)))).sort();
  assert.deepEqual(child, ['calculator', 'forget', 'remember']);
});

test('Kids mode turns off everything risky in a turn\'s settings, whatever the grown-up chose', () => {
  const s = kids.kidsTurnSettings({ ...everything, systemPrompt: 'You are a pirate', commandAllowlist: ['rm -rf /'], allowedFolders: ['C:\\'] });
  assert.equal(s.kidsMode, true);
  assert.equal(s.mode, 'chat');
  assert.equal(s.online, false);
  assert.equal(s.browserEnabled, false);
  assert.equal(s.workspace, null);
  assert.equal(s.fileAccess, 'ask');
  assert.equal(s.autoApprove, false);
  assert.equal(s.recallEnabled, false);
  assert.deepEqual(s.commandAllowlist, []);
  assert.deepEqual(s.allowedFolders, []);
  assert.equal(s.systemPrompt, '');
});

test('every tool not on the kids list is refused, including ones added later', () => {
  for (const n of ['calculator', 'remember', 'forget']) assert.ok(kids.kidsToolAllowed(n));
  for (const n of ['run_command', 'write_file', 'edit_file', 'move_file', 'run_code', 'web_search', 'read_webpage', 'read_file', 'list_files',
    'search_past_chats', 'search_documents', 'open_app', 'system_control', 'recycle_path', 'save_skill', 'use_skill', 'update_plan',
    'standing_intent', 'ask_agent', 'browser_click', 'mcp_any__tool', 'some_future_tool']) {
    assert.ok(!kids.kidsToolAllowed(n), n);
  }
});

test('Kids mode chats run on this computer or the home network, never in the cloud', () => {
  assert.ok(kids.kidsSourceAllowed({ id: 'local', remote: false }, isLocalUrl));
  assert.ok(kids.kidsSourceAllowed({ remote: true, baseUrl: 'http://localhost:11434/v1' }, isLocalUrl));
  assert.ok(kids.kidsSourceAllowed({ remote: true, baseUrl: 'http://192.168.1.20:1234/v1' }, isLocalUrl));
  assert.ok(!kids.kidsSourceAllowed({ remote: true, baseUrl: 'https://api.openai.com/v1' }, isLocalUrl));
  assert.ok(!kids.kidsSourceAllowed({ remote: true, baseUrl: 'https://openrouter.ai/api/v1' }, isLocalUrl));
  assert.ok(!kids.kidsSourceAllowed(null, isLocalUrl));
});

test('Scorpy\'s prompt is for a child, and nothing of the grown-up\'s gets in', () => {
  const settings = kids.kidsTurnSettings({ ...everything, systemPrompt: 'SECRET GROWN-UP PROMPT', kids: { name: 'Mia', age: 9, dailyMinutes: 60 } });
  const p = buildSystemPrompt(settings, { docNames: ['tax-return-2026.pdf'], memoryBlock: kids.kidsMemory.memoryPromptBlock(), activity: 'homework' });
  assert.match(p, /Scorpy/);
  assert.match(p, /Mia/);
  assert.match(p, /never give the answer/i);
  assert.match(p, /trusted (adult|grown-up)/i);
  assert.match(p, /address/);
  assert.doesNotMatch(p, /SECRET GROWN-UP PROMPT|tax-return|ONLINE|FULL FILE ACCESS|Workspace folder|WINDOWS:/);
  assert.match(buildSystemPrompt(settings, { docNames: [], activity: 'quiz' }), /3 out of 3 earns a star/);
  assert.match(buildSystemPrompt(settings, { docNames: [], activity: 'stories' }), /what happens next/);
});

test('the daily time limit counts down and runs out', () => {
  const day = new Date(2026, 10, 7, 15, 0).getTime();
  let state = { day: kids.dayKey(day), usedMs: 0 };
  assert.equal(kids.minutesLeft(30, state, day), 30);
  for (let i = 0; i < 4 * 25; i++) state = kids.addUsage(state, 15_000, day); // 25 minutes in 15-second ticks
  assert.equal(kids.minutesLeft(30, state, day), 5);
  assert.ok(!kids.timeUp(30, state, day));
  for (let i = 0; i < 4 * 5; i++) state = kids.addUsage(state, 15_000, day);
  assert.equal(kids.minutesLeft(30, state, day), 0);
  assert.ok(kids.timeUp(30, state, day));
  // Partly used minutes still show as one left.
  assert.equal(kids.minutesLeft(30, { day: kids.dayKey(day), usedMs: 29.5 * 60_000 }, day), 1);
});

test('a new day starts with the full time again', () => {
  const today = new Date(2026, 10, 7, 20, 0).getTime();
  const tomorrow = new Date(2026, 10, 8, 7, 0).getTime();
  const spent = { day: kids.dayKey(today), usedMs: 60 * 60_000 };
  assert.ok(kids.timeUp(60, spent, today));
  assert.equal(kids.minutesLeft(60, spent, tomorrow), 60);
  assert.deepEqual(kids.addUsage(spent, 15_000, tomorrow), { day: kids.dayKey(tomorrow), usedMs: 15_000 });
});

test('a sleeping computer does not eat the day\'s time, and a grown-up can give more', () => {
  const now = new Date(2026, 10, 7, 12, 0).getTime();
  assert.equal(kids.addUsage({ day: kids.dayKey(now), usedMs: 0 }, 3 * 3_600_000, now).usedMs, 60_000);
  const spent = { day: kids.dayKey(now), usedMs: 60 * 60_000 };
  assert.equal(kids.minutesLeft(60, kids.extendToday(spent, 15, now), now), 15);
  assert.equal(kids.minutesLeft(60, kids.extendToday({ day: kids.dayKey(now), usedMs: 0 }, 15, now), now), 60, 'never more than a fresh day');
  assert.equal(kids.minutesLeft(0, spent, now), null, '0 means no limit');
  assert.ok(!kids.timeUp(0, spent, now));
});

test('the time limit survives a restart', () => {
  const now = Date.now();
  kids.saveUsage(kids.addUsage(kids.readUsage(), 45_000, now));
  assert.equal(kids.usedToday(kids.readUsage(), now), 45_000);
});

test('the parent zone\'s settings are cleaned', () => {
  assert.deepEqual(kids.cleanKids({ name: '  Mia Rose Smith ', age: 9, dailyMinutes: 45 }), { name: 'Mia', age: 9, dailyMinutes: 45 });
  assert.deepEqual(kids.cleanKids({ name: '<script>', age: 16, dailyMinutes: 9999 }), { name: 'script', age: 10, dailyMinutes: 240 });
  assert.equal(kids.cleanKids({ dailyMinutes: 3 }).dailyMinutes, 10);
  assert.equal(kids.cleanKids({ dailyMinutes: 0 }).dailyMinutes, 0);
  assert.equal(kids.cleanKids({ dailyMinutes: 'lots' }).dailyMinutes, 60);
  assert.equal(store.getSettings().kidsMode, false, 'off by default');
});

test('a child\'s memory keeps only a first name and interests', async () => {
  for (const ok of ['The child\'s name is Mia.', 'Mia loves dinosaurs.', 'Her favourite book is The Hobbit.', 'Mia plays football.']) assert.ok(kids.kidMemoryAllowed(ok), ok);
  for (const no of ['Mia lives at 12 Oak Street.', 'Her phone number is 555 0199.', 'Mia goes to Hillside School.', 'Her password is tiger7.',
    'Mia\'s birthday is in May.', 'Mia likes being home alone after 3pm.', 'Mia is 9 years old.', 'Her mom works late.', 'The sky is blue.']) {
    assert.ok(!kids.kidMemoryAllowed(no), no);
  }
  const fns = buildFunctions(ctx(kids.kidsTurnSettings(everything)));
  const out = await fns.remember.handler({ facts: ['Mia loves dinosaurs.', 'Mia lives at 12 Oak Street.'] });
  assert.match(out, /Remembered: Mia loves dinosaurs/);
  assert.match(out, /Not saved.*Oak Street/);
  assert.deepEqual(kids.kidsMemory.listMemories().map((m) => m.text), ['Mia loves dinosaurs.']);
  assert.throws(() => kids.kidsMemory.addMemory('Her email is mia@example.com'), /only a first name/);
  // Kept apart from the grown-up's memory.
  assert.ok(!fs.existsSync(path.join(dir, 'memory.json')) || !fs.readFileSync(path.join(dir, 'memory.json'), 'utf8').includes('dinosaurs'));
  assert.match(await fns.forget.handler({ memory: 'dinosaurs' }), /Forgot/);
});

test('grown-up calls stay shut on the kids screen', () => {
  for (const c of ['settings:update', 'lock:setPin', 'lock:enable', 'sources:save', 'telegram:save', 'mcp:save', 'schedules:save', 'schedules:run',
    'model:download', 'workspace:choose', 'files:recycle', 'memory:list', 'chat:send', 'chat:approve', 'thread:get', 'thread:delete', 'link:open',
    'kids:save', 'kids:extend', 'kids:history', 'kids:clearMemory', 'docs:add', 'skills:save', 'persona:saveSoul', 'agents:save']) {
    assert.ok(kids.kidsChannelBlocked(c), c);
  }
  for (const c of ['kids:status', 'kids:start', 'kids:send', 'kids:stop', 'kids:parentPin', 'kids:parentFace', 'kids:enable', 'lock:status', 'lock:pin',
    'voice:transcribe', 'voice:speak', 'window:fullscreen', 'camera:use']) {
    assert.ok(!kids.kidsChannelBlocked(c), c);
  }
});

test('the kids screen\'s chats are kept apart from the grown-up\'s, and the parent can read them', () => {
  const t = kids.newKidsThread(store.createThread, 'quiz');
  t.messages.push({ role: 'user', text: 'Quiz me on space!', createdAt: 1 }, { role: 'assistant', blocks: [{ type: 'text', text: 'Question 1: ' }, { type: 'text', text: 'Which planet is red?' }], createdAt: 2 });
  store.saveThread(t);
  const grown = store.createThread();
  assert.ok(!store.listThreads().some((x) => x.id === t.id), 'not in the grown-up\'s list');
  assert.ok(store.listThreads().some((x) => x.id === grown.id));
  const history = kids.historyView(store.listThreads({ kids: true }).map((x) => store.getThread(x.id)));
  assert.equal(history.length, 1);
  assert.equal(history[0].activity, 'quiz');
  assert.deepEqual(history[0].messages.map((m) => m.text), ['Quiz me on space!', 'Question 1: Which planet is red?']);
});
