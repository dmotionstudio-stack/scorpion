// After each click, key or typed text, Scorpion looks again and tells the model what changed, or that nothing did. Small models rarely look
// again by themselves: they went on after a click that had no effect, or said a task was done halfway. Windows only (it reads the words on
// the window with Windows' own text recognition); elsewhere the tools answer as before. Tested in test/screen-check.test.js.
import * as win from './windows-control.js';
import { windowLines } from './screen-text.js';

const MAX = 450;
const key = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const cut = (s, n = MAX) => (s.length > n ? `${s.slice(0, n)}…` : s);
const ours = (w) => w.pid === process.pid || /^scorpion voice$/i.test(w.process);

// The lines that are there now and were not before (text recognition varies in spaces and marks: only letters and digits count).
export function newLines(before, after) {
  const had = new Map();
  for (const l of before) had.set(key(l), (had.get(key(l)) || 0) + 1);
  return after.filter((l) => { const k = key(l); if (!k) return false; const n = had.get(k) || 0; if (n) { had.set(k, n - 1); return false; } return true; });
}

// before / after: { hwnd, title, text: [lines] } of the window that is used, and the one in front afterwards.
export function describeChange(before, after) {
  if (!before || !after) return '';
  const quote = (lines) => cut(lines.join(' / '));
  if (String(before.hwnd) !== String(after.hwnd)) return `Now "${cut(after.title, 80)}" is in front${after.text.length ? `. It says: ${quote(after.text)}` : ''}.`;
  const fresh = newLines(before.text, after.text);
  const gone = newLines(after.text, before.text);
  const title = before.title !== after.title ? `The title is now "${cut(after.title, 80)}". ` : '';
  if (fresh.length) return `${title}New on it: ${quote(fresh)}.`;
  if (gone.length) return `${title}No longer on it: ${quote(gone)}.`;
  if (title) return title.trim();
  return before.text.length || after.text.length ? 'Nothing that can be read on it changed. If something should have, use screen_read before the next step.' : '';
}

export function createScreenCheck({ supported = process.platform === 'win32', listWindows = () => win.listWindows({ kept: true }), matchByName = win.matchByName, lines = (h) => windowLines(h, { kept: true }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now } = {}) {
  const look = async (w) => ({ hwnd: w.hwnd, title: w.title, text: (await lines(w.hwnd)).map((l) => l.text) });
  let last = null; // what the previous step left on the screen: the next one starts from it, so a step looks once instead of twice
  return {
    // Looks at the window that is about to be used. Never stops the action: without a look there is just no report.
    async before(target) {
      if (!supported) return null;
      try {
        const wins = (await listWindows()).filter((w) => !ours(w));
        const w = target ? matchByName(target, wins, (x) => `${x.title} ${x.process}`).best : wins.find((x) => x.active) || wins.find((x) => !x.minimized);
        if (!w || w.minimized) return null;
        return last && String(last.hwnd) === String(w.hwnd) && now() - last.at < 60_000 ? { ...last, title: w.title } : await look(w);
      } catch { return null; }
    },
    async after(seen) {
      if (!seen) return '';
      try {
        await wait(450); // a menu or a dialog needs a moment to open
        const wins = (await listWindows()).filter((w) => !ours(w));
        const w = wins.find((x) => x.active) || wins.find((x) => String(x.hwnd) === String(seen.hwnd));
        if (!w) { last = null; return `The window "${cut(seen.title, 80)}" is closed.`; }
        const after = await look(w);
        last = { ...after, at: now() };
        return describeChange(seen, after);
      } catch { return ''; }
    },
  };
}
