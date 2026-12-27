import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCommand } from '../src/main/tools.js';
import { createCommandSessions, surelyAsks, cleanText, looksLikeQuestion, sessionText, shellFor } from '../src/main/command-session.js';
import { buildFunctions, buildSystemPrompt, LITE_TOOLS } from '../src/main/agent.js';
import { initStore } from '../src/main/store.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'session-'));
initStore(dir);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const WIN = process.platform === 'win32';
const node = (js) => `${WIN ? '& ' : ''}'${process.execPath}' -e "${js}"`;

test('one window for a chat: the folder and variables stay, and the exit code is told', async (t) => {
  const seen = [];
  const c = createCommandSessions({ onData: (_id, text) => seen.push(text) });
  t.after(() => c.stopAll());
  const sub = path.join(dir, "it's a folder");
  fs.mkdirSync(sub);
  let r = await c.run('a', WIN ? `cd "${sub}"; $x = 'kept é'` : `cd "${sub}"; x='kept é'`, { cwd: dir });
  assert.equal(r.state, 'done');
  assert.equal(path.basename(r.cwd), "it's a folder");
  r = await c.run('a', WIN ? '$x; cmd /c "exit 7"' : 'echo "$x"; (exit 7)');
  assert.equal(r.output, 'kept é');
  assert.equal(r.exitCode, 7);
  r = await c.run('a', 'if (1) {'); // broken on every shell: it ends, and the window is still there
  assert.notEqual(r.exitCode, 0);
  assert.equal((await c.run('a', 'echo still-here')).output, 'still-here');
  assert.ok(!seen.join('').includes('@@'), 'the mark is never shown');
  assert.equal(c.list().length, 1);
});

test('a question is answered, and an answer is never run as a command', async (t) => {
  const c = createCommandSessions({ quietMs: 300 });
  t.after(() => c.stopAll());
  const r = await c.run('a', node("process.stdout.write('Continue? (y/n) ');process.stdin.once('data',d=>{console.log('got '+String(d).trim());process.exit(3)})"), { cwd: dir });
  assert.equal(r.state, 'asks');
  assert.match(sessionText(r), /Continue\? \(y\/n\)[\s\S]*waiting for an answer/);
  await assert.rejects(c.run('a', 'echo no'), /still running/);
  const done = await c.type('a', 'y');
  assert.equal(done.output, 'got y');
  assert.equal(done.exitCode, 3);
  await assert.rejects(c.type('a', 'echo oops'), /Nothing is waiting/);
});

test('a long command goes on after the wait, and Stop ends it', async (t) => {
  const c = createCommandSessions();
  t.after(() => c.stopAll());
  const slow = node("let n=0;setInterval(()=>console.log('line '+(++n)),150);setTimeout(()=>process.exit(0),2500)");
  let r = await c.run('a', slow, { cwd: dir, ms: 300 });
  assert.equal(r.state, 'running');
  while (!r.output) r = await c.read('a', { ms: 100 }); // a busy computer starts the program later
  assert.equal(r.state, 'running');
  assert.match(r.output, /line 1$/m);
  r = await c.read('a');
  assert.equal(r.state, 'done');
  assert.doesNotMatch(r.output, /line 1$/m, 'only what is new');
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 500);
  await assert.rejects(c.run('a', node('setInterval(()=>{},1000)'), { signal: stop.signal }), /Stopped by the user/);
  assert.equal(c.list().length, 0);
  assert.equal(c.stop('a'), null);
});

test('output as a person sees it', () => {
  assert.equal(cleanText('\u001b[32mok\u001b[0m\r\n10%\r50%\r100%\r\nend'), 'ok\n100%\nend');
  for (const q of ['Continue? (y/n) ', 'Name: ', '>>> ', 'a\nPassword:']) assert.ok(looksLikeQuestion(q), q);
  for (const q of ['done\n', 'Building', '', 'Step 1: done\nworking']) assert.ok(!looksLikeQuestion(q), q);
  assert.ok(!shellFor('win32', '@@m').line("'; rm x").includes('rm x'), 'a command cannot break out of its line');
  assert.match(shellFor('linux', '@@m').line("echo 'a'"), /eval 'echo '\\''a'\\'''/);
});

test('run_command does not hang on a question it cannot answer', async () => {
  for (const q of ['Install? ', 'Overwrite [Y/n] ', 'Go on (yes/no): ', "Password for me: "]) assert.ok(surelyAsks(q), q);
  for (const q of ['Compiling: ', 'Step 3 >', 'done?\n', '[####]']) assert.ok(!surelyAsks(q), q);
  const r = await runCommand(node("process.stdout.write('Install it? (y/n) ');process.stdin.once('data',()=>{});setTimeout(()=>{},60000)"), dir, undefined, 30000, undefined, 500);
  assert.equal(r.exitCode, -1);
  assert.match(r.output, /Install it\?[\s\S]*command_session/);
});

// What asks, and where commands are offered.
function kit(settings, { orb = false, answer = true } = {}) {
  const asked = [];
  const ran = [];
  const sessions = { run: async (_k, text) => { ran.push(text); return { state: 'done', exitCode: 0, output: 'x', command: text }; }, read: async () => ({ state: 'done', exitCode: 0, output: '', command: '' }), stop: () => null, type: async (_k, text) => { ran.push(text); return { state: 'done', exitCode: 0, output: '', command: '' }; } };
  const fns = buildFunctions({ settings: { workspace: dir, fileAccess: 'full', ...settings }, orb, agent: null, rag: { hasDocuments: () => false }, emit() {}, streamedText: () => '', requestApproval: async (i) => { asked.push(i); return answer; }, requestFolderAccess: async () => null, windowsReady: true, contextSize: 65536, threadId: 't', services: { commandSessions: sessions } });
  return { fns, asked, ran };
}

test('commands in Chat and the orb: every one asks, also with Auto-approve and in a trusted folder', async () => {
  for (const orb of [false, true]) {
    const k = kit({ mode: 'chat', autoApprove: true, trustedFolders: [dir] }, { orb });
    await k.fns.command_session.handler({ action: 'run', text: 'echo one' });
    await k.fns.command_session.handler({ action: 'run', text: 'echo two' });
    await k.fns.command_session.handler({ action: 'type', text: 'y' });
    await k.fns.run_command.handler({ command: 'echo three', subdir: '.' });
    assert.equal(k.asked.length, 4);
    assert.ok(k.asked.every((a) => a.risky), 'the orb reads it back and wants a clear yes');
    assert.match(k.asked[0].summary, /echo one/);
    await k.fns.command_session.handler({ action: 'read', text: '' });
    await k.fns.command_session.handler({ action: 'stop', text: '' });
    assert.equal(k.asked.length, 4, 'waiting and stopping do not ask');
  }
  const no = kit({ mode: 'chat', autoApprove: true }, { answer: false });
  assert.match(await no.fns.command_session.handler({ action: 'run', text: 'echo no' }), /denied/);
  assert.deepEqual(no.ran, []);
  const known = kit({ mode: 'chat', commandAllowlist: ['echo hi'] });
  assert.match(await known.fns.run_command.handler({ command: 'echo hi', subdir: '.' }), /exit code 0/);
  assert.equal(known.asked.length, 0, 'only the exact command allowed for good');
});

test('Build keeps its own rules, and Plan and a limited Chat run nothing', async () => {
  const auto = kit({ mode: 'build', autoApprove: true });
  await auto.fns.command_session.handler({ action: 'run', text: 'echo a' });
  assert.equal(auto.asked.length, 0);
  const ask = kit({ mode: 'build' });
  await ask.fns.command_session.handler({ action: 'run', text: 'echo a' });
  assert.equal(ask.asked.length, 1);
  for (const k of [kit({ mode: 'plan' }), kit({ mode: 'plan' }, { orb: true }), kit({ mode: 'chat', fileAccess: 'ask' }), kit({ mode: 'chat', fileAccess: 'ask' }, { orb: true })]) assert.ok(!k.fns.run_command && !k.fns.command_session);
  assert.ok(LITE_TOOLS.has('run_command') && !LITE_TOOLS.has('command_session'), 'Scorpion Voice is unchanged');
});

test('the model hears about commands exactly where it has them', () => {
  const prompt = (s, more = {}) => buildSystemPrompt({ fileAccess: 'full', ...s }, { docNames: [], ...more });
  assert.match(prompt({ mode: 'chat' }), /COMMANDS: you can run/);
  assert.match(prompt({ mode: 'chat' }, { orb: true }), /COMMANDS: you can run/);
  for (const p of [prompt({ mode: 'plan' }), prompt({ mode: 'plan' }, { orb: true }), prompt({ mode: 'chat', fileAccess: 'ask' })]) assert.doesNotMatch(p, /COMMANDS: you can run/);
});

test('the session is in the Terminal panel, and ends with the chat and with Scorpion', () => {
  const main = read('../src/main/main.js');
  assert.match(main, /\[\.\.\.devServers\.list\(\), \.\.\.commandSessions\.list\(\)\]/);
  assert.match(main, /'thread:delete', \(id\) => \{ running\.get\(id\)\?\.abort\(\); commandSessions\.stop\(id\);/);
  assert.match(main, /commandSessions\.stopAll\(\);/);
});
