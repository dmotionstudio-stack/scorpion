import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keepPausedCalls, compactHistory } from '../src/main/engine.js';
import { fileURLToPath } from 'node:url';
import { buildFunctions, buildSystemPrompt } from '../src/main/agent.js';
import { isTidyRequest, tidyGuide } from '../src/main/file-tidy.js';
import { initSkills, saveSkill } from '../src/main/skills.js';
import { TOOLS } from '../src/main/tools.js';
import { nextRound, roundMark } from '../src/main/plan-runner.js';

// "Sort this folder" with a 4B model and an 8K context (Dec 2026): each tool call filled the context, the reply was paused, and the
// call with its result was lost from the history. The model read the same skill until nothing fitted, and moved no file.
const call = (name, params, result) => ({ type: 'functionCall', name, params, result });

test('a reply paused after a tool call keeps the call and its result', () => {
  const history = [{ type: 'system', text: 's' }, { type: 'user', text: 'sort it' }, { type: 'model', response: ['Looking.'] }];
  const made = [{ name: 'list_files', description: 'd', params: { path: '.' }, result: 'a.jpg\nb.pdf' }];
  const out = keepPausedCalls(history, made);
  assert.equal(out[2].response[0], 'Looking.');
  assert.equal(out[2].response[1].type, 'functionCall');
  assert.equal(out[2].response[1].result, 'a.jpg\nb.pdf');
  assert.equal(history[2].response.length, 1, 'the input is not changed');
});

test('calls that are already in the history are not added twice', () => {
  const history = [{ type: 'user', text: 'go' }, { type: 'model', response: [call('list_files', {}, 'x'), 'then'] }];
  const made = [{ name: 'list_files', params: {}, result: 'x' }, { name: 'read_file', params: { path: 'x' }, result: 'text' }];
  const names = (h) => h.at(-1).response.filter((p) => p.type).map((p) => p.name);
  assert.deepEqual(names(keepPausedCalls(history, made)), ['list_files', 'read_file']);
  assert.deepEqual(names(keepPausedCalls(history, made.slice(0, 1))), ['list_files']);
});

test("a skill's instructions stay whole while its steps are done; an older copy of them is trimmed", () => {
  const long = 'step '.repeat(200);
  const steps = [1, 2, 3, 4].map((i) => call('move_file', { from: `${i}` }, 'm'.repeat(900)));
  const out = compactHistory([{ type: 'model', response: [call('use_skill', { name: 'a' }, long), call('use_skill', { name: 'a' }, long), ...steps] }]);
  assert.match(out[0].response[0].result, /trimmed/);
  assert.equal(out[0].response[1].result, long);
  assert.match(out[0].response[2].result, /trimmed/);
});

test('a round that only repeats a call it already made is stuck, not progress', () => {
  const steps = [{ title: 'sort', status: 'in_progress' }];
  const read = { type: 'tool', name: 'use_skill', args: { name: 'organize-folder' }, output: 'guide' };
  const before = roundMark(steps, [read]);
  assert.equal(nextRound({ mode: 'build', steps, round: 2, before, blocks: [read, { ...read }] }).why, 'stuck');
  assert.ok(nextRound({ mode: 'build', steps, round: 2, before, blocks: [read, { ...read, name: 'move_files' }] }).go);
});

test('move_files sorts several files in one step, never overwrites, and says what stayed', async (t) => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-sort-'));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  for (const f of ['a.jpg', 'b.png', 'c.pdf']) fs.writeFileSync(path.join(ws, f), f);
  fs.mkdirSync(path.join(ws, 'Photos'));
  fs.writeFileSync(path.join(ws, 'Photos/b.png'), 'the first b');
  const ctx = { workspace: ws, allowed: [] };
  const out = TOOLS.move_files.run({ files: ['a.jpg', 'b.png', 'gone.gif', '../out.txt'], folder: 'Photos' }, ctx);
  assert.match(out, /^Moved 1 to Photos: a\.jpg\nNot moved: b\.png .*already there.*gone\.gif .*does not exist.*out\.txt/s);
  assert.equal(fs.readFileSync(path.join(ws, 'Photos/b.png'), 'utf8'), 'the first b');
  assert.ok(fs.existsSync(path.join(ws, 'b.png')));
  assert.match(out, /Still not in a folder \(2\): b\.png, c\.pdf/, 'what was overlooked is named');
  assert.doesNotMatch(out, /same type/, 'a file that could not be moved is not suggested again');
  for (const f of ['one.txt', 'two.txt']) fs.writeFileSync(path.join(ws, f), f);
  assert.match(TOOLS.move_files.run({ files: ['one.txt'], folder: 'Notes' }, ctx), /same type as what you just moved: two\.txt\. Move them to Notes too/);
  fs.rmSync(path.join(ws, 'two.txt'));
  assert.throws(() => TOOLS.move_files.run({ files: [], folder: 'Photos' }, ctx), /empty/);
  assert.throws(() => TOOLS.move_files.run({ files: ['c.pdf'], folder: '../elsewhere' }, ctx), /outside the workspace/);
  assert.throws(() => TOOLS.move_files.run({ files: ['c.pdf'], folder: 'a/../b.png' }, ctx), /is a file/);

  // One question for the whole move, and none of the files in a folder the person did not allow.
  const asked = [];
  const make = (mode, extra = {}) => buildFunctions({ settings: { workspace: ws, mode, allowedFolders: [] }, rag: { hasDocuments: () => false }, emit() {}, requestApproval: async (i) => { asked.push(i.summary); return true; }, streamedText: () => '', ...extra });
  assert.match(await make('build').move_files.handler({ files: ['c.pdf', 'b.png'], folder: 'Docs' }), /Moved 2 to Docs[^]*No loose files are left/);
  assert.deepEqual(asked, ['2 files → Docs: c.pdf, b.png']);
  let folderAsked = 0;
  const no = await make('build', { requestFolderAccess: async () => { folderAsked++; return null; } }).move_files.handler({ files: [path.join(os.homedir(), 'x.txt')], folder: 'Docs' });
  assert.equal(folderAsked, 1);
  assert.match(no, /did not allow access/);
  assert.ok(!make('plan').move_files && !make('chat').move_files, 'only Build moves files');
});

test('only a clear request to tidy files gets the short tool list', () => {
  for (const t of ['Sort the files in this folder into Photos, Documents and Music.', 'organize my Downloads', 'Please tidy up this folder', 'Range mes fichiers par type', 'Organiza los archivos de esta carpeta', 'Ranje fichye sa yo']) assert.ok(isTidyRequest(t), t);
  for (const t of ['Sort the files in this folder, then write a report', 'organize the code in this folder into classes', 'sort the rows in this file by date', 'Clean up my PC', 'Group the photos in this folder by person', 'Delete the files in this folder', 'Build a page that lists my files', 'What is in this folder?', '']) assert.ok(!isTidyRequest(t), t);
});

test('tidying on a small working memory: file tools and steps only; everything else keeps every tool', (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-tidy-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  initSkills(fileURLToPath(new URL('../src/skills', import.meta.url)), data);
  const ask = { text: 'Sort the files in this folder by type', mode: 'build', agent: { tools: ['*'] }, contextSize: 8192 };
  const tidy = tidyGuide(ask);
  assert.match(tidy, /move_files once per folder/);
  assert.equal(tidyGuide({ ...ask, contextSize: 32768 }), null);
  assert.equal(tidyGuide({ ...ask, mode: 'plan' }), null);
  assert.equal(tidyGuide({ ...ask, agent: { tools: ['list_files'] } }), null);
  const settings = { workspace: data, mode: 'build', allowedFolders: [] };
  const fns = Object.keys(buildFunctions({ tidy, settings, rag: { hasDocuments: () => false }, emit() {}, requestApproval: async () => true, runHelper: async () => '', windowsReady: true, streamedText: () => '' }));
  assert.ok(fns.includes('list_files') && fns.includes('move_files') && fns.length <= 7, fns.join());
  const prompt = buildSystemPrompt(settings, { docNames: [], tidy });
  assert.ok(prompt.includes(data) && prompt.includes('move_files once per folder'));
  assert.ok(prompt.length < 3000, `${prompt.length} characters`);
  saveSkill({ name: 'organize-folder', description: 'mine', body: 'my own way' });
  assert.equal(tidyGuide(ask), null, "the person's own version of the skill may use any tool");
});
