import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCommand, runProcess } from '../src/main/tools.js';

// 0.1.102: Stop ends what a tool started (commands with everything under them, downloads, helpers), not only the model.
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (ok, ms = 8000) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 50)); return ok(); };

// A program that starts another one and waits for both, like npm starting node: the second writes its process id down.
function tree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-stop-'));
  const pidFile = path.join(dir, 'pid').replace(/\\/g, '/');
  fs.writeFileSync(path.join(dir, 'child.js'), `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);`);
  fs.writeFileSync(path.join(dir, 'parent.js'), `console.log('started'); require('child_process').spawn(process.execPath, ['child.js'], { stdio: 'inherit' }); setInterval(() => {}, 1000);`);
  const pid = () => { try { return Number(fs.readFileSync(pidFile, 'utf8')); } catch { return 0; } };
  return { dir, pid, clean: () => { if (pid() && alive(pid())) process.kill(pid()); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp */ } } };
}

test('Stop ends a command and everything it started, at once', async () => {
  const t = tree();
  try {
    const stop = new AbortController();
    const running = runProcess(process.execPath, ['parent.js'], { cwd: t.dir }, stop.signal);
    assert.ok(await until(() => t.pid() > 0), 'the second program is running');
    const at = Date.now();
    stop.abort();
    const { exitCode, output } = await running;
    assert.ok(Date.now() - at < 4000, 'the answer does not wait for it');
    assert.equal(exitCode, -1);
    assert.match(output, /started[\s\S]*\[stopped by the user\]/);
    assert.ok(await until(() => !alive(t.pid())), 'nothing is left running');
  } finally { t.clean(); }
});

test('the time limit ends the whole command too', async () => {
  const t = tree();
  try {
    const { exitCode, output } = await runProcess(process.execPath, ['parent.js'], { cwd: t.dir, timeoutMs: 2500 });
    assert.equal(exitCode, -1);
    assert.match(output, /\[timed out after 3s\]/);
    assert.ok(await until(() => !alive(t.pid())), 'nothing is left running');
  } finally { t.clean(); }
});

test('nothing starts after Stop, and a finished command is as before', async () => {
  const stop = new AbortController();
  stop.abort();
  assert.match((await runProcess(process.execPath, ['-e', 'console.log(1)'], {}, stop.signal)).output, /before it ran/);
  const ok = await runProcess(process.execPath, ['-e', 'console.log(42)'], {}, new AbortController().signal);
  assert.deepEqual([ok.exitCode, ok.output], [0, '42']);
  assert.equal((await runCommand('echo hello', os.tmpdir())).output, 'hello');
});

test('tools, helpers and downloads follow Stop', () => {
  const read = (f) => fs.readFileSync(new URL(`../src/main/${f}`, import.meta.url), 'utf8');
  assert.match(read('agent.js'), /if \(signal\?\.aborted\) \{[^\n]*STOPPED_TEXT[^\n]*\n\s*const result = await raceAbort\(Promise\.resolve\(\)\.then\(\(\) => tool\.run\(args, \{/);
  assert.match(read('agent.js'), /const answer = await raceAbort\(runHelper\(\{/);
  assert.match(read('engine.js'), /if \(signal\?\.aborted\) return ''; \/\/ stopped before the helper began/);
  assert.match(read('models.js'), /downloader\.download\(\{ signal \}\)/);
  assert.match(read('main.js'), /const cancel = \(\) => models\.cancelDownload\(cat\.id\);/);
  assert.match(read('main.js'), /models\.downloadUri\(src, undefined, \{ signal \}\)/);
});

// 0.1.102 release fix: a re-run of the publish job (after a later step failed) puts the files on the release that is already there, and the Cloudflare copies try three times.
test('the release workflow can run again and retries the Cloudflare copies', () => {
  const wf = (f) => fs.readFileSync(new URL(`../.github/workflows/${f}`, import.meta.url), 'utf8');
  const rel = wf('release.yml');
  assert.match(rel, /if gh release view "\$GITHUB_REF_NAME" >\/dev\/null 2>&1; then\s+gh release upload "\$GITHUB_REF_NAME" [^\n]*--clobber/);
  assert.match(rel, /else\s+gh release create "\$GITHUB_REF_NAME"/);
  for (const f of [rel, wf('linux-update.yml')]) assert.match(f, /put\(\) \{ for try in 1 2 3; do aws s3 cp [^\n]*&& return 0;/);
});
