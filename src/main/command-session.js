// A command window that stays open for a chat (command_session in tools.js): one PowerShell (bash elsewhere) keeps its folder and
// variables between commands, a long command goes on while the chat does, and a program's questions can be answered. What runs in it is
// listed in the Terminal panel, where the person can read, answer or stop it. Every command and every answer goes through the same
// permission as run_command (agent.js); nothing starts by itself. Tested in test/command-session.test.js.
import { spawn as nodeSpawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { killTree } from './devserver.js';

const MAX_KEEP = 200_000; // characters of one command's output kept
const MAX_SESSIONS = 6;
const IDLE_MS = 30 * 60_000; // a session with nothing running closes after this

const psQuote = (s) => `'${String(s).replace(/['‘’‚‛]/g, (c) => c + c)}'`;
const shQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// PowerShell's own Read-Host shows no question when its input is not a window, so this one writes it.
const PS_START = '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::InputEncoding=[Text.UTF8Encoding]::new($false); $OutputEncoding=[Text.UTF8Encoding]::new($false); $ProgressPreference="SilentlyContinue"; '
  + 'function global:Read-Host { param([Parameter(Position=0)]$Prompt, [switch]$AsSecureString) if ($AsSecureString) { throw "A password is asked for: the user has to run this in their own PowerShell window." }; if ($Prompt) { [Console]::Out.Write("${Prompt}: ") }; [Console]::In.ReadLine() }';

// How each shell is started and how a command is handed to it: as one line, whatever the command holds, followed by a mark with the exit code and the folder.
export function shellFor(platform, mark) {
  if (platform === 'win32') {
    return {
      file: 'powershell.exe', args: ['-NoProfile', '-NoLogo', '-ExecutionPolicy', 'Bypass', '-Command', '-'], start: PS_START,
      line: (c) => `$global:LASTEXITCODE=0; try { . ([scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(c).toString('base64')}')))) | Out-Default; $__ok=$? } catch { [Console]::Out.WriteLine(($_ | Out-String).Trim()); $__ok=$false }; [Console]::Out.Write("${mark} $(if ($LASTEXITCODE) { $LASTEXITCODE } elseif ($__ok) { 0 } else { 1 }) $($PWD.ProviderPath)\`n")`,
      cd: (dir) => `Set-Location -LiteralPath ${psQuote(dir)}`,
    };
  }
  return {
    file: '/bin/bash', args: ['-l'], start: 'exec 2>&1',
    line: (c) => `eval ${shQuote(c)}; printf '%s %s %s\\n' '${mark}' "$?" "$PWD"`,
    cd: (dir) => `cd ${shQuote(dir)}`,
  };
}

// What a person would see: no colour codes, and of a line that rewrites itself (a progress bar) only how it ended.
export function cleanText(text) {
  return String(text || '').replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '').replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r+\n/g, '\n')
    .split('\n').map((l) => l.replace(/\r+$/, '').split('\r').pop()).join('\n');
}

// The last thing written is a question still waiting on its line: "Continue? (y/n) ", "Name: ", ">>> ".
export function looksLikeQuestion(text) {
  const last = cleanText(text).split('\n').pop();
  return last.trim().length > 0 && last.length < 300 && /[?:>\])]\s*$/.test(last);
}

// Surely a question for a person, not a progress line: "Install it? (y/n) ", "Overwrite [Y/n]", "Password: ".
export function surelyAsks(text) {
  const last = cleanText(text).split('\n').pop();
  return last.length < 300 && /(\?|[([]\s*y(es)?\s*\/\s*n(o)?\s*[)\]]|\bpass(word|phrase)\b[^:]{0,60})\s*[:>]?\s*$/i.test(last);
}

const abortError = () => new Error('Stopped by the user. The command was ended.');

export function createCommandSessions({ spawn = nodeSpawn, platform = process.platform, onData = () => {}, onExit = () => {}, onStart = () => {}, idleMs = IDLE_MS, quietMs = 2000 } = {}) {
  const sessions = new Map(); // key (the chat) -> session
  let count = 0;

  function open(key, cwd) {
    if (sessions.size >= MAX_SESSIONS) {
      const idle = [...sessions.entries()].filter(([, s]) => !s.busy).sort((a, b) => a[1].usedAt - b[1].usedAt)[0];
      if (!idle) throw new Error(`${MAX_SESSIONS} command sessions are busy in other chats. Stop one first (the Terminal panel).`);
      close(idle[0]);
    }
    const mark = `@@${randomBytes(8).toString('hex')}`;
    const shell = shellFor(platform, mark);
    const dir = [cwd, os.homedir()].find((d) => { try { return d && fs.statSync(d).isDirectory(); } catch { return false; } });
    const child = spawn(shell.file, shell.args, { cwd: dir, windowsHide: true, detached: platform !== 'win32', env: { ...process.env, NO_COLOR: '1', PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } });
    const s = { key, id: `Session ${++count}`, child, shell, mark, cwd: dir, busy: false, command: '', raw: '', out: '', read: 0, cut: false, exitCode: null, startedAt: Date.now(), usedAt: Date.now(), lastAt: Date.now(), alive: true, waiters: new Set(), idle: 0 };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { s.raw += d; take(s); });
    child.stderr.on('data', (d) => { s.errors = true; add(s, d); });
    child.stdin.on('error', () => {}); // it closed while something was written to it
    const gone = (code) => {
      if (!s.alive) return;
      s.alive = false;
      add(s, s.raw);
      s.raw = '';
      if (s.busy) { s.busy = false; s.exitCode = code ?? -1; }
      clearTimeout(s.idle);
      if (sessions.get(key) === s) sessions.delete(key);
      onExit(s.id, code);
      wake(s);
    };
    child.on('error', (err) => { add(s, `[could not start: ${err.message}]\n`); gone(-1); });
    child.on('close', gone);
    child.stdin.write(`${shell.start}\n`);
    sessions.set(key, s);
    onStart(s.id);
    return s;
  }
  const wake = (s) => { for (const w of [...s.waiters]) w(); };
  function add(s, text) {
    if (!text) return;
    s.out += text;
    if (s.out.length > MAX_KEEP) { const over = s.out.length - MAX_KEEP; s.out = s.out.slice(over); if (s.read < over) s.cut = true; s.read = Math.max(0, s.read - over); }
    s.lastAt = Date.now();
    onData(s.id, text);
    wake(s);
  }
  // Output up to the mark; the mark itself is never shown, not even while only its first letters have arrived.
  function take(s) {
    const at = s.raw.indexOf(s.mark);
    if (at < 0) {
      let keep = 0;
      for (let n = Math.min(s.mark.length - 1, s.raw.length); n > 0; n--) if (s.raw.endsWith(s.mark.slice(0, n))) { keep = n; break; }
      const now = s.raw.slice(0, s.raw.length - keep);
      s.raw = s.raw.slice(s.raw.length - keep);
      add(s, now);
      return;
    }
    add(s, s.raw.slice(0, at));
    s.raw = s.raw.slice(at);
    const end = s.raw.indexOf('\n');
    if (end < 0) return;
    const [, code, dir] = /^\S+ (-?\d+) (.*?)\r?$/.exec(s.raw.slice(0, end)) || [];
    s.raw = s.raw.slice(end + 1);
    // Errors come through another pipe: a moment for the last of them.
    setTimeout(() => {
      if (!s.alive) return;
      s.busy = false;
      s.exitCode = Number(code ?? 0);
      if (dir) s.cwd = dir;
      s.usedAt = Date.now();
      rest(s);
      wake(s);
    }, 60);
    if (s.raw) take(s);
  }
  function rest(s) {
    clearTimeout(s.idle);
    s.idle = setTimeout(() => { if (!s.busy) close(s.key); }, idleMs);
    s.idle.unref?.();
  }
  function close(key) {
    const s = sessions.get(key);
    if (!s) return null;
    sessions.delete(key);
    clearTimeout(s.idle);
    killTree(s.child.pid, { platform });
    return s;
  }
  // Waits until the command ends, asks something, or `ms` have gone by. Stop ends the command, as it does for run_command.
  function settle(s, { ms, signal, progress }) {
    return new Promise((resolve, reject) => {
      const from = Date.now();
      let timer = 0;
      const done = (fn, v) => { clearInterval(timer); s.waiters.delete(look); signal?.removeEventListener('abort', stop); fn(v); };
      const fresh = () => s.out.slice(s.read);
      const look = () => {
        if (!s.busy || !s.alive) return done(resolve, 'done');
        const line = progress && cleanText(fresh()).split('\n').map((l) => l.trim()).filter(Boolean).pop();
        if (line) progress(line);
        if (Date.now() - s.lastAt >= quietMs && fresh() && looksLikeQuestion(s.out)) return done(resolve, 'asks');
        if (Date.now() - from >= ms) return done(resolve, 'running');
      };
      const stop = () => { close(s.key); done(reject, abortError()); };
      if (signal?.aborted) return stop();
      signal?.addEventListener('abort', stop, { once: true });
      s.waiters.add(look);
      timer = setInterval(look, 200);
      look();
    });
  }
  function report(s, state) {
    const output = cleanText(s.out.slice(s.read)).trim();
    const cut = s.cut;
    s.read = s.out.length;
    s.cut = false;
    return { id: s.id, state, output, cut, exitCode: state === 'done' ? s.exitCode : null, cwd: s.cwd, command: s.command, errors: Boolean(s.errors), ended: !s.alive, seconds: Math.round((Date.now() - s.startedAt) / 1000) };
  }
  function begin(s, command) {
    s.busy = true;
    s.command = command;
    s.exitCode = null;
    s.errors = false;
    s.out = '';
    s.read = 0;
    s.cut = false;
    s.startedAt = Date.now();
    s.lastAt = Date.now();
    clearTimeout(s.idle);
    onData(s.id, `\n> ${command}\n`);
    s.child.stdin.write(`${s.shell.line(command)}\n`);
  }
  const need = (key) => { const s = sessions.get(key); if (!s) throw new Error('Nothing is running in the session. Use action "run" with a command.'); return s; };
  const byId = (id) => [...sessions.values()].find((s) => s.id === id);

  return {
    async run(key, command, { cwd, ms = 90_000, signal, progress } = {}) {
      const text = String(command || '').trim();
      if (!text) throw new Error('Give the command to run in text.');
      if (signal?.aborted) throw abortError();
      const was = sessions.get(key);
      if (was?.busy) throw new Error(`The session is still running: ${was.command.slice(0, 120)}. Use "read" to wait for it, "type" to answer it, or "stop" to end it.`);
      const s = was || open(key, cwd);
      begin(s, text);
      return report(s, await settle(s, { ms, signal, progress }));
    },
    // An answer to what is running. Never typed into an idle shell, where it would run as a command.
    async type(key, text, { ms = 90_000, signal, progress } = {}) {
      const s = need(key);
      if (!s.busy) throw new Error('Nothing is waiting for an answer: the last command has ended. Use "run" for a command.');
      s.read = s.out.length;
      s.lastAt = Date.now();
      onData(s.id, `${text}\n`);
      s.child.stdin.write(`${String(text ?? '').replace(/[\r\n]+/g, ' ')}\n`);
      return report(s, await settle(s, { ms, signal, progress }));
    },
    async read(key, { ms = 90_000, signal, progress } = {}) {
      const s = need(key);
      return report(s, await settle(s, { ms, signal, progress }));
    },
    stop(key) { const s = close(key); return s ? { id: s.id, command: s.command, wasRunning: s.busy, cwd: s.cwd } : null; },
    // The Terminal panel: the same shape as devserver.js.
    has: (id) => Boolean(byId(id)),
    list: () => [...sessions.values()].map((s) => ({ id: s.id, name: s.id, command: s.command, cwd: s.cwd, url: null, running: s.alive, busy: s.busy, exitCode: s.exitCode, startedAt: s.startedAt })),
    logs(id) { const s = byId(id); return { id, name: id, running: Boolean(s?.alive), output: s ? `> ${s.command}\n${cleanText(s.out)}` : '' }; },
    stopById(id) { const s = byId(id); if (s) close(s.key); return { id, name: id, running: false }; },
    // The person's own line: an answer while something runs, otherwise a command.
    write(id, text) {
      const s = byId(id);
      if (!s) throw new Error(`"${id}" is not running.`);
      const line = String(text ?? '').replace(/[\r\n]+$/, '');
      if (!s.busy) { if (line.trim()) begin(s, line); return; }
      onData(s.id, `${line}\n`);
      s.child.stdin.write(`${line}\n`);
    },
    stopAll() { for (const k of [...sessions.keys()]) close(k); },
  };
}

// What the model is told.
export function sessionText(r) {
  const where = r.cwd ? ` Folder: ${r.cwd}` : '';
  const out = `${r.cut ? '[earlier output left out]\n' : ''}${r.output || (r.state === 'done' ? '(no output)' : '(no new output)')}`;
  if (r.state === 'done') return `${r.ended ? 'The session closed' : 'Done'} (exit code ${r.exitCode}${r.errors && !r.exitCode ? ', but it wrote errors: check them' : ''}).${where}\n${out}`;
  if (r.state === 'asks') return `${out}\n\n[It is waiting for an answer. Use action "type" with the answer; ask the user first when it is their decision. Never type a password.]`;
  return `${out}\n\n[Still running after ${r.seconds} s: ${r.command.slice(0, 120)}. Use action "read" to wait for more, or tell the user it goes on by itself (Terminal panel) and end your answer. It may also be waiting for an answer it did not show.]`;
}
