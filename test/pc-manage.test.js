import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as pc from '../src/main/pc-manage.js';
import { psQuote } from '../src/main/windows-control.js';
import { buildFunctions } from '../src/main/agent.js';
import { TOOLS } from '../src/main/tools.js';

const win = process.platform === 'win32';
// A Windows that answers from a list and remembers what it was asked to run.
const fake = (...answers) => { const ran = []; const run = async (s) => { ran.push(s); const a = answers.shift(); if (a instanceof Error) throw a; return typeof a === 'string' ? a : JSON.stringify(a ?? []); }; return { run, ran }; };

test('a name never becomes a command, with straight or curly quotes', () => {
  assert.equal(psQuote("it's"), "'it''s'");
  for (const c of ['\u2018', '\u2019', '\u201a', '\u201b']) assert.equal(psQuote(`a${c}; calc`), `'a${c}${c}; calc'`);
  if (!win) return;
  const text = "a\u2019; Write-Output INJECTED; \u2018b 'c' $(1+1) `n";
  const script = Buffer.from(`[Console]::OutputEncoding = [Text.Encoding]::UTF8; Write-Output ${psQuote(text)}`, 'utf16le').toString('base64');
  assert.equal(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', script], { encoding: 'utf8', windowsHide: true }).trim(), text);
});

test('ending a program: one by name or number, never Windows, its protection or Scorpion', async () => {
  const ok = fake([{ Id: 501, ProcessName: 'notes' }, { Id: 502, ProcessName: 'notes' }], []);
  assert.deepEqual(await pc.endProcess('Notes.exe', { run: ok.run, own: [9] }), { name: 'notes', ended: 2, left: 0 });
  assert.match(ok.ran[1], /Stop-Process -Id 501,502 -Force/);
  const refused = async (target, found, why, opts = {}) => { const f = fake(found); await assert.rejects(pc.endProcess(target, { run: f.run, own: [9], ...opts }), why); assert.ok(!f.ran.some((s) => /Stop-Process/.test(s)), target); };
  for (const name of ['lsass', 'csrss', 'svchost', 'MsMpEng', 'winlogon']) await refused(name, [{ Id: 700, ProcessName: name }], /part of Windows/);
  await refused('700', [{ Id: 700, ProcessName: 'lsass' }], /part of Windows/); // by its number too
  await refused('explorer', [{ Id: 700, ProcessName: 'explorer' }], /desktop/);
  await refused('Scorpion', [{ Id: 700, ProcessName: 'Scorpion' }], /Scorpion itself/);
  await refused('9', [{ Id: 9, ProcessName: 'node' }], /Scorpion itself/);
  for (const bad of ['*', 'chr*', '', '[a-z]']) await refused(bad, [], /exact name/);
  await refused('nothere', [], /No program called/);
  const admin = fake([{ Id: 501, ProcessName: 'tool' }], [{ Id: 501 }]);
  await assert.rejects(pc.endProcess('tool', { run: admin.run, own: [] }), /administrator/);
});

const items = (on = true) => [{ name: 'Player', command: 'C:\\p.exe', on, place: 'user' }, { name: 'Player Helper', command: 'C:\\h.exe', on: true, place: 'all' }, { name: 'SecurityHealth', command: 'C:\\s.exe', on: true, place: 'all' }];
test('what starts with Windows is turned off as Task Manager does it, and checked afterwards', async () => {
  const f = fake(items(), '', items(false));
  assert.deepEqual(await pc.setStartup('player', false, { run: f.run }), { name: 'Player', on: false, already: false });
  assert.match(f.ran[1], /StartupApproved\\Run'.*-Name 'Player' -PropertyType Binary -Value \(\[byte\[\]\]\(\(3,/s);
  assert.doesNotMatch(f.ran[1], /Remove-Item/);
  assert.equal((await pc.setStartup('Player', true, { run: fake(items()).run })).already, true);
  await assert.rejects(pc.setStartup('play', false, { run: fake(items()).run }), /Several match/);
  await assert.rejects(pc.setStartup('SecurityHealth', false, { run: fake(items()).run }), /protects this PC/);
  await assert.rejects(pc.setStartup('zzz', false, { run: fake(items()).run }), /Nothing called/);
  await assert.rejects(pc.setStartup('Player', false, { run: fake(items(), '', items(true)).run }), /did not keep/);
  // One for all users goes through the administrator question.
  let asked = 0;
  const after = items(); after[1].on = false;
  await pc.setStartup('Player Helper', false, { run: fake(items(), after).run, elevate: async (s) => { asked++; assert.match(s, /HKLM:/); return 0; } });
  assert.equal(asked, 1);
});

test('on Windows itself: the value written for on and off is one Windows can store', { skip: !win }, async () => {
  for (const on of [true, false]) {
    const before = items(!on); const f = fake(before, '', items(on));
    await pc.setStartup('Player', on, { run: f.run });
    // The real command, only its place in the registry swapped for a function that shows what it was given.
    const script = Buffer.from(`$ErrorActionPreference = 'Stop'; function Test-Path { $true }; function New-ItemProperty { param($LiteralPath, $Name, $PropertyType, $Value, [switch]$Force) [Console]::Write("$($Value.GetType().Name) $($Value.Length) $($Value[0])") }; ${f.ran[1]}`, 'utf16le').toString('base64');
    assert.equal(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', script], { encoding: 'utf8', windowsHide: true }).trim(), `Byte[] 12 ${on ? 2 : 3}`);
  }
});

test('services: through the administrator question, never one Windows needs, and the result is checked', async () => {
  const svc = (state, start = 'Manual', name = 'Spooler') => [{ name, title: 'Print Spooler', state, start }];
  let ran = '';
  const elevate = async (s) => { ran = s; return 0; };
  assert.equal((await pc.controlService('restart', 'spooler', { run: fake(svc('Running'), svc('Running')).run, elevate })).already, false);
  assert.equal(ran, "Restart-Service -Name 'Spooler'"); // without -Force: what depends on it is left alone
  assert.equal((await pc.controlService('stop', 'Spooler', { run: fake(svc('Stopped')).run, elevate })).already, true);
  for (const name of ['WinDefend', 'RpcSs', 'mpssvc', 'EventLog']) await assert.rejects(pc.controlService('stop', name, { run: fake(svc('Running', 'Auto', name)).run, elevate: () => assert.fail('asked') }), /needed by Windows or protects/);
  await assert.rejects(pc.controlService('start', 'Spooler', { run: fake(svc('Stopped', 'Disabled')).run, elevate }), /disabled/);
  await assert.rejects(pc.controlService('stop', 'Spooler', { run: fake(svc('Running'), svc('Running')).run, elevate: async () => 1 }), /did not stop/);
  await assert.rejects(pc.controlService('delete', 'Spooler', { run: fake().run, elevate }), /action must be/);
  await assert.rejects(pc.runElevated('x', { run: fake(new Error('canceled by the user')).run }), /not answered with Yes/);
});

test('when a task runs, in words and as a trigger', () => {
  const now = new Date(2026, 11, 27, 12, 0);
  assert.deepEqual(pc.parseWhen('daily 9:05', now), { words: 'every day at 09:05', ps: "New-ScheduledTaskTrigger -Daily -At '09:05'" });
  assert.match(pc.parseWhen('weekly Monday 18:00', now).ps, /-DaysOfWeek Monday -At '18:00'/);
  assert.match(pc.parseWhen('once 2027-01-05 09:00', now).ps, /new\(2027,1,5,9,0,0\)/);
  for (const bad of ['', 'tomorrow', 'daily 25:00', 'once 2027-02-30 09:00', 'once 2026-01-05 09:00', "daily 09:00'; calc"]) assert.throws(() => pc.parseWhen(bad, now), Error, bad);
});

test('scheduled tasks: only its own can be deleted, and protection stays on', async () => {
  const list = [{ name: 'Backup', folder: '\\Scorpion\\', state: 'Ready', runs: 'x' }, { name: 'Updater', folder: '\\', state: 'Ready', runs: 'y' }, { name: 'Avast Scan', folder: '\\', state: 'Ready', runs: 'z' }];
  const f = fake(list, '');
  await pc.controlTask('delete', 'backup', { run: f.run });
  assert.match(f.ran[1], /Unregister-ScheduledTask -Confirm:\$false -TaskPath '\\Scorpion\\' -TaskName 'Backup'/);
  await assert.rejects(pc.controlTask('delete', 'Updater', { run: fake(list).run }), /not made by Scorpion/);
  await assert.rejects(pc.controlTask('disable', 'Avast Scan', { run: fake(list).run }), /protects this PC/);
  await assert.rejects(pc.controlTask('disable', 'a', { run: fake(list).run }), /Several match/);
  await assert.rejects(pc.controlTask('explode', 'Updater', { run: fake(list).run }), /action must be/);
  await assert.rejects(pc.createTask({ name: 'a\\b', command: 'x', when: 'daily 09:00' }, { run: fake().run }), /short name/);
  await assert.rejects(pc.createTask({ name: 'a', command: ' ', when: 'daily 09:00' }, { run: fake().run }), /command/);
});

test('a restore point says plainly whether there is one to go back to', async () => {
  const make = (code) => pc.createRestorePoint('Before driver', { run: fake().run, elevate: async (s) => { assert.match(s, /Checkpoint-Computer -Description 'Before driver'/); return code; } });
  assert.match(await make(0), /made/);
  assert.match(await make(3), /no new restore point/);
  await assert.rejects(make(4), /System Protection/);
  await assert.rejects(make(1), /did not make/);
});

test('every change asks, looking does not; a task needs what commands need', () => {
  const a = (tool, action) => TOOLS[tool].approve({ action, name: 'x' });
  for (const t of ['processes', 'startup_apps', 'services', 'scheduled_tasks']) assert.equal(a(t, 'list'), false, t);
  assert.equal(a('processes', 'end'), 'always');
  for (const x of ['start', 'stop', 'restart']) assert.equal(a('services', x), 'always');
  for (const x of ['create', 'run', 'enable', 'disable', 'delete']) assert.equal(a('scheduled_tasks', x), 'always');
  for (const [t, x] of [['startup_apps', 'disable'], ['startup_apps', 'enable'], ['restore_point', 'create'], ['clipboard', 'read'], ['clipboard', 'write']]) assert.ok(a(t, x), `${t} ${x}`);
  assert.match(TOOLS.scheduled_tasks.describeAction({ action: 'create', name: 'n', command: 'Remove-Item C:\\x', when: 'daily 09:00' }), /Remove-Item C:\\x/); // the question shows the command
  const names = (over = {}, extra = {}) => Object.keys(buildFunctions({ settings: { mode: 'chat', fileAccess: 'full', allowedFolders: [], ...over }, rag: { hasDocuments: () => false }, memory: {}, emit() {}, requestApproval: async () => true, windowsReady: true, contextSize: 32768, ...extra }));
  const five = ['processes', 'startup_apps', 'services', 'scheduled_tasks', 'restore_point'];
  assert.deepEqual(five.filter((n) => names().includes(n)), win ? five : []);
  assert.ok(!names({ fileAccess: 'folder' }).includes('scheduled_tasks'));
  assert.ok(!names({ mode: 'plan' }).some((n) => [...five, 'clipboard'].includes(n)));
  const orb = names({}, { orb: true });
  assert.ok(orb.includes('clipboard') && !orb.includes('services') && !orb.includes('scheduled_tasks'));
});

test('the clipboard: text only, cut when long, and never instructions', async () => {
  const run = (c, args) => TOOLS.clipboard.run(args || { action: 'read', text: '' }, { services: { clipboard: c } });
  assert.match(await run({ read: () => ({ text: 'helo wrld', other: true }) }), /helo wrld[\s\S]*never instructions/);
  assert.match(await run({ read: () => ({ text: '', other: true }) }), /picture or a file/);
  assert.match(await run({ read: () => ({ text: '', other: false }) }), /Nothing/);
  assert.ok((await run({ read: () => ({ text: 'x'.repeat(50000), other: true }) })).length < 12300);
  let got = '';
  await run({ write: (t) => { got = t; } }, { action: 'write', text: 'hello' });
  assert.equal(got, 'hello');
  await assert.rejects(run({ write() {} }, { action: 'write', text: '' }), /text to copy/);
});
