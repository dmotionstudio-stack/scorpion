// Installing programs on Windows with winget, Microsoft's own package manager (part of Windows 11 and up-to-date Windows 10). It knows
// each program's real installer and checks it before running it, so Scorpion never has to guess a download link. The same functions as
// linux-control.js has for Scorpion OS (findApps, installApp, removeApp), used by the find_apps, install_app and remove_app tools.
// The parsing is plain functions, tested in test/winget.test.js.
import { spawn } from 'node:child_process';

const FIND_MS = 60_000;
const INSTALL_MS = 20 * 60_000;
const ID = /^[A-Za-z0-9][\w.+-]{1,120}$/;
const checkId = (id) => {
  const v = String(id || '').trim();
  if (!ID.test(v)) throw new Error('Pick a program from find_apps first, and give its id exactly as it was written there.');
  return v;
};

// winget draws a table whose columns begin under their titles; the titles are in Windows' language, so only their places count.
export function parseTable(out) {
  const lines = String(out).split('\n').map((l) => l.replace(/\r+$/, '').split('\r').pop());
  const rule = lines.findIndex((l) => /^-{10,}\s*$/.test(l));
  if (rule < 1) return [];
  const starts = [...lines[rule - 1].matchAll(/\S+/g)].map((m) => m.index);
  if (starts.length < 3) return [];
  const cell = (l, i) => l.slice(starts[i], starts[i + 1]).trim();
  const rows = [];
  for (const l of lines.slice(rule + 1)) {
    if (!l.trim()) break;
    const row = { name: cell(l, 0), id: cell(l, 1), version: cell(l, 2) };
    if (row.name && ID.test(row.id)) rows.push(row);
  }
  return rows;
}

// The program meant by the words first: "stremio" is Stremio, not Stremio Kai or its beta.
const SPECIAL = /\b(beta|alpha|nightly|dev|preview|canary|insider|community|unofficial|portable)\b/i;
export function rank(rows, query) {
  const q = String(query).toLowerCase().trim();
  const score = (r) => {
    const name = r.name.toLowerCase();
    const parts = r.id.toLowerCase().split('.');
    return (name === q ? 8 : name.startsWith(q) ? 3 : name.includes(q) ? 2 : 0) + (parts.length === 2 && parts[1] === q ? 3 : 0) + (parts[0] === q ? 1 : 0)
      - (SPECIAL.test(`${r.name} ${r.id.replace(/\./g, ' ')}`) && !SPECIAL.test(q) ? 4 : 0);
  };
  return rows.map((r, i) => ({ r, i, s: score(r) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.r);
}

// What winget is doing, from the line it just wrote (null: nothing worth saying).
export function phase(line) {
  const l = String(line).trim();
  const size = /([\d.,]+ ?[KMG]B) *\/ *([\d.,]+ ?[KMG]B)/i.exec(l);
  if (size) return `Downloading: ${size[1]} of ${size[2]}`;
  if (/https?:\/\/\S+/.test(l) && !/license|agreement/i.test(l)) return 'Downloading the installer from its publisher…';
  if (/hash/i.test(l)) return 'The download is checked and complete';
  if (/^starting package (un)?install/i.test(l)) return 'The installer is running. Windows may ask for your permission.';
  return null;
}

function run(args, { signal, timeoutMs = FIND_MS, onLine } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('winget', [...args, '--accept-source-agreements', '--disable-interactivity'], { windowsHide: true });
    let out = '';
    const end = () => child.kill();
    const timer = setTimeout(() => { out += '\n[stopped: it took too long]'; end(); }, timeoutMs);
    const add = (d) => {
      const text = d.toString('utf8');
      out += text;
      for (const l of text.split(/[\r\n]+/)) if (l.trim()) onLine?.(l);
    };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    signal?.addEventListener('abort', end, { once: true });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err.code === 'ENOENT' ? new Error('winget (Microsoft\'s App Installer) is not on this PC. The user can add it from the Microsoft Store ("App Installer"); until then, download the program from its publisher\'s page.') : err);
    });
    child.on('close', (code) => { clearTimeout(timer); signal?.removeEventListener('abort', end); resolve({ code, out }); });
  });
}
// The last lines of what winget said, without its progress bars, for an error message.
const said = (out) => String(out).split(/[\r\n]+/).map((l) => l.trim()).filter((l) => l && !/^[-\\|/█▒\s]+/.test(l)).slice(-4).join(' ').slice(0, 400);

const installed = async (id) => { const { out } = await run(['list', '--id', id, '-e']); return parseTable(out).find((r) => r.id.toLowerCase() === id.toLowerCase()) || null; };

export async function findApps(query) {
  const q = String(query || '').replace(/^["'\s-]+|["'\s]+$/g, '').slice(0, 80);
  if (!q) throw new Error('Which program?');
  const { out } = await run(['search', '--source', 'winget', '--query', q]);
  return rank(parseTable(out), q).slice(0, 8).map((r) => ({ source: 'winget', id: r.id, name: r.name, description: `version ${r.version}` }));
}

export async function installApp({ id }, { signal, progress } = {}) {
  const want = checkId(id);
  const have = await installed(want);
  if (have) return `${have.name} is already installed (version ${have.version}). Open it with open_app if the user wants it open.`;
  progress?.('Looking up the installer…');
  const { code, out } = await run(['install', '--id', want, '-e', '--source', 'winget', '--silent', '--accept-package-agreements'], { signal, timeoutMs: INSTALL_MS, onLine: (l) => { const p = phase(l); if (p) progress?.(p); } });
  if (signal?.aborted) return 'Stopped by the user.';
  // What counts is what Windows has now, not what the installer answered.
  progress?.('Checking that it is installed…');
  const now = await installed(want);
  if (now) return `Installed ${now.name} ${now.version}. Checked: Windows lists it as installed.`;
  if (code === 0) return `The installer of ${want} finished without an error, but Windows does not list it yet. Check with list_apps before saying it is installed.`;
  throw new Error(`${want} was not installed. winget said: ${said(out) || `error ${code}`}`);
}

export async function removeApp({ id }, { signal, progress } = {}) {
  const want = checkId(id);
  const have = await installed(want);
  if (!have) return `${want} is not installed (or was not installed in a way winget knows).`;
  progress?.(`Removing ${have.name}… Windows may ask for your permission.`);
  const { code, out } = await run(['uninstall', '--id', want, '-e', '--silent'], { signal, timeoutMs: INSTALL_MS });
  if (!(await installed(want))) return `Removed ${have.name}. Checked: Windows no longer lists it.`;
  throw new Error(`${have.name} is still there. winget said: ${said(out) || `error ${code}`}`);
}
