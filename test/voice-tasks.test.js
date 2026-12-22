import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SCORPION_LITE = '1';
const { buildFunctions, buildSystemPrompt, internetQuestion } = await import('../src/main/agent.js');
const { research, parseQueries, pickPages, reportHtml, saveNew, fileName } = await import('../src/main/research.js');
const { keywords } = await import('../src/main/web.js');
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

function voice(settings = {}, { answer = true, orb = true, services = {} } = {}) {
  const asked = [], logged = [];
  const fns = buildFunctions({
    orb, windowsReady: true, rag: { hasDocuments: () => false }, memory: {}, emit() {}, services,
    requestApproval: async (i) => { asked.push(i); return answer; }, requestFolderAccess: async () => null, onUnrestricted: (e) => logged.push(e.name), allowedFolders: [os.tmpdir()],
    runHelper: async () => 'text', settings: { mode: 'chat', fileAccess: 'full', workspace: os.tmpdir(), memoryEnabled: false, online: false, ...settings },
  });
  return { fns, asked, logged };
}

test('a voice turn really has the commands, the web, research and documents', () => {
  const { fns } = voice();
  for (const n of ['run_command', 'move_file', 'research', 'web_search', 'read_webpage', 'download_file', 'save_document', 'update_plan', 'count_files']) assert.ok(fns[n], n);
  const chat = voice({}, { orb: false }).fns;
  for (const n of ['run_command', 'research', 'save_document', 'web_search']) assert.ok(!chat[n], `${n} is not in an ordinary chat`);
});

test('counting files is one call, and asks for nothing', async () => {
  const got = [];
  const v = voice({}, { services: { localFiles: async (a) => { got.push(a); return 'You have 3 pictures.'; } } });
  assert.match(await v.fns.count_files.handler({ what: 'count', kind: 'pictures' }), /You have 3 pictures/);
  assert.deepEqual(got, [{ what: 'count', kind: 'pictures', folder: 'pictures' }]);
  assert.equal(v.asked.length, 0);
});

test('offline: the internet is asked for once a task, and a no is kept', async () => {
  const services = { research: async () => ({ file: 'r.html', text: 'Found.' }) };
  const yes = voice({}, { services });
  assert.match(await yes.fns.research.handler({ question: 'bees' }), /Found\./);
  await yes.fns.research.handler({ question: 'wasps' });
  assert.deepEqual(yes.asked.map((a) => a.summary), ['use the internet to research bees']);
  const no = voice({ autoApprove: true }, { answer: false, services });
  assert.match(await no.fns.research.handler({ question: 'bees' }), /offline/);
  assert.equal(no.asked.length, 1, 'Auto-approve does not switch the internet on');
  const on = voice({ online: true }, { services });
  await on.fns.research.handler({ question: 'bees' });
  assert.equal(on.asked.length, 0);
  assert.match(internetQuestion('download_file', { url: 'https://a.b/c' }), /download https:/);
});

test('a command asks first, and in Unrestricted mode it runs and is logged', async () => {
  const normal = voice({}, { answer: false });
  assert.match(await normal.fns.run_command.handler({ command: 'echo hi', subdir: '.' }), /denied/);
  assert.equal(normal.asked[0].risky, true);
  const free = voice({ unrestricted: true, online: true, autoApprove: true });
  assert.match(await free.fns.run_command.handler({ command: 'echo hi', subdir: '.' }), /exit code 0/);
  assert.equal(free.asked.length, 0);
  assert.deepEqual(free.logged, ['run_command']);
  assert.match(buildSystemPrompt({ mode: 'chat', unrestricted: true, online: true }, { docNames: [], orb: true }), /only when the user asked for exactly that/);
});

test('research: searches, reads, writes and saves a report, and says so when there is no connection', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-research-'));
  try {
    const write = async (system) => (/queries/.test(system) ? '1. bee facts\n- "honey bees"' : 'Bees fly [1].\n## Findings\n- <script>x</script> **big** [1]');
    const search = async (q) => [{ title: 'Bees', url: 'https://a.org/bees', snippet: q }, { title: 'More', url: 'javascript:alert(1)', snippet: 's' }];
    const r = await research({ question: 'what are bees?', search, read: async () => ({ text: 'x'.repeat(300) }), write, dir });
    const html = fs.readFileSync(r.file, 'utf8');
    assert.match(html, /&lt;script&gt;/);
    assert.ok(!/<script/i.test(html) && !/href="javascript/i.test(html));
    assert.match(html, /default-src 'none'/);
    const again = await research({ question: 'what are bees?', search, read: async () => { throw new Error('403'); }, write, dir });
    assert.notEqual(again.file, r.file, 'never over an older report');
    await assert.rejects(research({ question: 'q', search: async () => { throw new Error('fetch failed'); }, read: null, write, dir }), /say that you are offline/);
    await assert.rejects(research({ question: 'q', search: async () => { throw Object.assign(new Error('429'), { status: 429 }); }, read: null, write, dir }), /not offline/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepEqual(parseQueries('Here:\n1. one two\n2. "one two"', 'Q here'), ['Q here', 'one two']);
  const l = [1, 2, 3].map((n) => ({ url: `https://a.org/${n}` }));
  assert.equal(pickPages([l, l]).length, 2);
  assert.equal(fileName('a/b:c?'), 'a b c');
  assert.equal(fileName('con'), 'Document con');
  assert.match(reportHtml({ title: 't', text: '[9]', sources: [] }), /\[9\]/);
  assert.equal(typeof saveNew, 'function');
  assert.equal(keywords('Why does honey never spoil?'), 'honey spoil');
  assert.equal(keywords('who is it'), 'who is it');
});

test('Settings in Scorpion Voice: the switches, and every way back to the orb', () => {
  const html = read('../src/renderer/index.html'), app = read('../src/renderer/app.js'), main = read('../src/main/main.js');
  for (const id of ['lite-online', 'lite-unrestricted', 'lite-log']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /id="lite-back"[^>]*>.*Back to the orb/);
  assert.match(app, /api\.onLiteBack\(/);
  assert.match(app, /e\.stopImmediatePropagation\(\);[\s\S]{0,400}backToOrb\(\);/);
  assert.match(main, /if \(win\.isResizable\(\)\) send\('lite:back'\)/);
  assert.match(main, /tray\.on\('click', fromTray\)/);
});
