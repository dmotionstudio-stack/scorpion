// After each click, key or typed text, Scorpion looks again and tells the model what changed, or that nothing did. Small models rarely look
// again by themselves: they went on after a click that had no effect, or said a task was done halfway. Windows only (it reads the words on
// the window with Windows' own text recognition); elsewhere the tools answer as before. Tested in test/screen-check.test.js.
import * as win from './windows-control.js';
import { windowLines } from './screen-text.js';
import { whichWindow } from './screen-control.js';
import { focus, ours } from './screen-focus.js';

const MAX = 450;
const key = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const cut = (s, n = MAX) => (s.length > n ? `${s.slice(0, n)}…` : s);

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

export function createScreenCheck({ supported = process.platform === 'win32', listWindows = () => win.listWindows({ kept: true }), which = whichWindow, sameApp = focus.sameApp, lines = (h) => windowLines(h, { kept: true }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now } = {}) {
  const look = async (w) => ({ hwnd: w.hwnd, pid: w.pid, process: w.process, title: w.title, text: (await lines(w.hwnd)).map((l) => l.text) });
  let last = null; // what the previous step left on the screen: the next one starts from it, so a step looks once instead of twice
  return {
    // Looks at the window that is about to be used. Never stops the action: without a look there is just no report.
    async before(target) {
      if (!supported) return null;
      try {
        const w = await which(target); // the app of the task (screen-focus.js)
        if (!w || w.minimized) return null;
        const open = (await listWindows()).map((x) => String(x.hwnd));
        return last && String(last.hwnd) === String(w.hwnd) && now() - last.at < 60_000 ? { ...last, title: w.title, open } : { ...(await look(w)), open };
      } catch { return null; }
    },
    async after(seen) {
      if (!seen) return '';
      try {
        await wait(450); // a menu or a dialog needs a moment to open
        const wins = (await listWindows()).filter((w) => !ours(w));
        const front = wins.find((x) => x.active);
        const own = wins.find((x) => String(x.hwnd) === String(seen.hwnd));
        // Another app in front is not part of the task just because it is there: what it says is only told when this step opened it.
        const other = front && !sameApp(front, seen) ? front : null;
        if (other && own) {
          const change = await look(own).then((a) => { last = { ...a, at: now() }; return describeChange(seen, a); });
          const opened = !seen.open?.includes(String(other.hwnd));
          return `${change} "${cut(other.title, 80)}" ${opened ? 'opened in front of it' : 'came to the front, but it is not part of the task'}. The next step goes back to "${cut(own.title, 80)}" by itself${opened ? `; to use the new window instead, give window "${cut(other.title, 60)}"` : ''}.`.trim();
        }
        const w = other ? null : front || own;
        if (!w) { last = null; return `The window "${cut(seen.title, 80)}" is closed.${other ? ` "${cut(other.title, 80)}" is in front now: use it only if the task needs it, by naming it in window.` : ''}`; }
        const after = await look(w);
        last = { ...after, at: now() };
        return describeChange(seen, after);
      } catch { return ''; }
    },
  };
}
