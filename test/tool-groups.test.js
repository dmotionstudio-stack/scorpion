import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from '../src/main/store.js';
import * as agents from '../src/main/agents.js';
import { buildFunctions, buildSystemPrompt } from '../src/main/agent.js';
import { CORE_TOOLS, COMPACT_MAX_CONTEXT, isCompact, checkArgs } from '../src/main/tool-groups.js';
import { parseTextToolCalls } from '../src/main/engine.js';
import { initSkills, saveSkill } from '../src/main/skills.js';
import { TOOLS } from '../src/main/tools.js';

// Build on an 8K context (Dec 2026): tools and instructions took about 8,400 tokens. Now the everyday tools are direct and the others
// are behind more_tools.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-groups-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
store.initStore(dir);
initSkills(fileURLToPath(new URL('../src/skills', import.meta.url)), dir);
const settings = { mode: 'build', workspace: dir, memoryEnabled: true, allowedFolders: [] };
const make = (extra = {}) => buildFunctions({
  settings, agent: agents.getAgent('scorpion'), rag: { hasDocuments: () => true }, memory: {}, emit() {}, requestApproval: async () => true, runHelper: async () => 'done',
  streamedText: () => '', windowsReady: true, libraryReady: true, facesReady: true, mediaReady: true, visionReady: true, contextSize: 8192, ...extra,
});
const size = (fns) => JSON.stringify(Object.entries(fns).map(([n, f]) => [n, f.description, f.params])).length;

test('with little room, every tool is still there: direct, or named in more_tools', () => {
  const extraTools = { mcp_notes_add: { access: 'read', noWorkspace: true, description: 'Add a note to the notebook. More words.', params: { type: 'object', properties: { text: { type: 'string' } } }, run: () => 'ok' } };
  for (const online of [false, true]) {
    const s = { ...settings, online };
    const full = Object.keys(make({ settings: s, extraTools, contextSize: 32768 }));
    const small = make({ settings: s, extraTools });
    assert.ok(full.length > 60 && !full.includes('more_tools'));
    for (const name of full) assert.ok(small[name] || small.more_tools.description.includes(`\n${name}(`), `${name} is lost`);
    assert.ok(Object.keys(small).length < 30);
    assert.match(small.more_tools.description, /mcp_notes_add\(text\): Add a note to the notebook/);
  }
  for (const name of CORE_TOOLS) assert.ok(TOOLS[name], `${name} does not exist`);
});

test('tools and instructions take less than half of what they did', () => {
  const o = { docNames: [], agent: agents.getAgent('scorpion') };
  const before = size(make({ contextSize: 32768 })) + buildSystemPrompt(settings, { ...o, contextSize: 32768 }).length;
  const after = size(make()) + buildSystemPrompt(settings, { ...o, contextSize: 8192 }).length;
  assert.ok(after < before / 2, `${after} of ${before} characters`);
  assert.ok(after < 13000, `${after} characters: a new tool belongs in more_tools, and new instructions in its description`);
});

test('only Build on a small working memory is shortened, for an agent that has every tool', () => {
  const all = { mode: 'build', contextSize: 8192, agent: { tools: ['*'] } };
  assert.ok(isCompact(all) && isCompact({ ...all, contextSize: COMPACT_MAX_CONTEXT }) && isCompact({ ...all, agent: null }));
  for (const change of [{ mode: 'chat' }, { mode: 'plan' }, { contextSize: 32768 }, { contextSize: null }, { agent: { tools: ['mod_apply'] } }, { orb: true }, { tidy: 'steps' }]) assert.ok(!isCompact({ ...all, ...change }), JSON.stringify(change));
  assert.ok(make({ agent: agents.getAgent('selfdev') }).mod_apply, "a specialist's own tools stay direct");
  const p = (contextSize) => buildSystemPrompt(settings, { docNames: [], contextSize });
  assert.equal(p(32768), p(null));
  assert.match(p(8192), /BUILD MODE/);
});

test('a call through more_tools is the real call: same permission question, same events', async () => {
  const asked = [];
  const events = [];
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
  const answers = [false, true];
  const { more_tools: more } = make({ emit: (e) => events.push(e), requestApproval: async (i) => { asked.push(i.name); return answers.shift(); } });
  const add = { name: 'greet', description: 'Greets', instructions: 'Say hello' };
  assert.match(await more.handler({ tool: 'save_skill', args: add }), /denied/);
  assert.ok(!fs.existsSync(path.join(dir, 'skills/greet')));
  assert.doesNotMatch(await more.handler({ tool: 'save_skill', args: add }), /denied|Error/);
  assert.ok(fs.existsSync(path.join(dir, 'skills/greet/SKILL.md')));
  assert.deepEqual(asked, ['save_skill', 'save_skill']);
  assert.ok(events.filter((e) => e.type === 'tool').every((e) => e.name === 'save_skill'));
  assert.match(await more.handler({ tool: 'convert_units', args: { value: '10', from: 'km', to: 'mi' } }), /6\.21/, 'a number written as text is accepted');
  assert.match(await more.handler({ tool: 'ask_agent', args: { agent: 'Writer', task: 'x' } }), /Writer replied/);
});

test('a wrong call through more_tools runs nothing and explains the tool', async () => {
  const events = [];
  const { more_tools: more } = make({ emit: (e) => events.push(e) });
  const help = await more.handler({ tool: 'recycle_path', args: {} });
  assert.match(help, /Recycle Bin[^]*"path"/);
  assert.doesNotMatch(help, /Not run/);
  assert.match(await more.handler({ tool: 'recycle_path', args: { file: 'a.txt' } }), /Not run: "path" is missing; there is no argument "file"/);
  assert.match(await more.handler({ tool: 'system_control', args: { action: 'explode', amount: 1 } }), /must be one of/);
  assert.match(await more.handler({ tool: 'nothing_here', args: {} }), /no tool "nothing_here"[^]*music_player/);
  assert.match(await more.handler({ tool: 'read_file', args: { path: 'a.txt' } }), /call it directly/);
  assert.match(await more.handler({ tool: 'constructor', args: {} }), /no tool/);
  await more.handler(undefined);
  assert.equal(events.length, 0);
  for (let i = 0; i < 3; i++) await more.handler({ tool: 'recycle_path', args: {} });
  assert.match(await more.handler({ tool: 'recycle_path', args: {} }), /same result each time/);
});

test('arguments are checked as the grammar would', () => {
  const fn = { params: { type: 'object', properties: { list: { type: 'array', items: { type: 'string' } }, on: { type: 'boolean' }, n: { type: 'integer' }, s: { type: 'string' } } } };
  assert.deepEqual(checkArgs(fn, { list: 'one', on: 'true', n: '3', s: 5 }), { args: { list: ['one'], on: true, n: 3, s: '5' }, wrong: [] });
  assert.equal(checkArgs(fn, { list: [1], on: 'maybe', n: 1.5, s: {} }).wrong.length, 4);
});

test('a call to one of them written as text goes through more_tools', () => {
  const text = '<tool_call>{"name":"list_windows","arguments":{}}</tool_call><tool_call>{"name":"read_file","arguments":{"path":"a"}}</tool_call>';
  assert.deepEqual(parseTextToolCalls(text, make()), [{ name: 'more_tools', params: { tool: 'list_windows', args: {} } }, { name: 'read_file', params: { path: 'a' } }]);
  assert.deepEqual(parseTextToolCalls(text, { read_file: {} }).map((c) => c.name), ['read_file']);
});

test("short instructions name every skill, and keep the person's own descriptions", () => {
  saveSkill({ name: 'my-way', description: 'How I like my invoices', body: 'steps' });
  const p = buildSystemPrompt(settings, { docNames: [], contextSize: 8192 });
  for (const s of fs.readdirSync(fileURLToPath(new URL('../src/skills', import.meta.url)))) assert.ok(p.includes(s), s);
  assert.match(p, /my-way: How I like my invoices/);
});

test('the warm-up reads the same tools and instructions as a turn', () => {
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  const warm = main.slice(main.indexOf('async function warmUp('), main.indexOf('async function warmUp(') + 2200);
  assert.match(warm, /engine\.engineInfo\(\)/);
  assert.match(warm, /buildFunctions\(\{\s*contextSize,/);
  assert.match(warm, /promptFor\(settings, agent, \{[^}]*contextSize \}/);
  assert.equal(main.match(/contextSize: info\.contextSize/g).length >= 3, true);
});
