// Which app a task on the screen is about. Without this, a step that names no app went to whatever was in front, or right behind Scorpion:
// often another assistant's window, or Scorpion itself. The app is chosen once a request (named in it, opened for it, or the one the person
// was using) and every step goes back to it, whatever else comes to the front. Another app is used only when a step names it.
// No Windows calls in here: screen-control.js gives it the open windows (front to back). Tested in test/screen-focus.test.js.
import { matchByName } from './windows-control.js';

export const ours = (w) => w.pid === process.pid || /^scorpion( voice)?$/i.test(w.process || '');
// Other assistants are never picked by themselves: only when the person's own words name them, or when they are what the person is using.
const ASSISTANT = /^(claude|chatgpt|codex|copilot|m365copilot|perplexity)$/i;
export const isAssistant = (w) => ASSISTANT.test(w.process || '') || (w.process === 'Store app' && ASSISTANT.test(w.title.trim()));

const norm = (s) => ` ${String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const NOT = / (not|dont|t|never|ignore|except|without|avoid|stop|leave|instead of|away from)( \S+){0,4} $/;
// What an app is called: its program, and the last part of its title ("notes.txt - Notepad"), also without the maker's name.
export function namesOf(w) {
  const last = String(w.title || '').split(/ [-–—|] /).pop().trim();
  const names = [w.process === 'Store app' ? '' : w.process, last.length <= 40 ? last : '', last.length <= 40 ? last.replace(/^(microsoft|google|mozilla|adobe)\s+/i, '') : ''];
  return [...new Set(names.map((n) => norm(n).trim()).filter((n) => n.length >= 3))];
}
export const appName = (w) => { const last = String(w.title || '').split(/ [-–—|] /).pop().trim(); return (last && last.length <= 40 ? last : w.process === 'Store app' ? w.title : w.process) || w.title; };
// Where the request names this app, or -1. "Don't switch to Claude" does not name it.
function mention(request, w) {
  const text = norm(request);
  let first = -1;
  for (const n of namesOf(w)) {
    for (let at = text.indexOf(` ${n} `); at >= 0; at = text.indexOf(` ${n} `, at + 1)) if (!NOT.test(text.slice(0, at + 1)) && (first < 0 || at < first)) first = at;
  }
  return first;
}
// Windows of one program. Store apps all share one program, so there only the window itself counts.
const sameApp = (a, b) => String(a.hwnd) === String(b.hwnd) || (a.pid === b.pid && a.process === b.process && a.process !== 'Store app');

export function createFocus({ now = Date.now } = {}) {
  let request = '';
  let task = null; // { win, known: hwnds that were open when it was chosen, titles: what it was called }
  let kept = null; // the app of the request before: "now click Save"
  let opening = null; // an app that was just opened: its window may still have to come
  const has = (wins, w) => wins.find((x) => String(x.hwnd) === String(w.hwnd));

  function set(w, wins = []) {
    const titles = task && String(task.win.hwnd) === String(w.hwnd) ? task.titles : new Set();
    titles.add(norm(w.title));
    opening = null;
    task = { win: w, titles, known: task && sameApp(task.win, w) ? new Set([...task.known, String(w.hwnd)]) : new Set(wins.map((x) => String(x.hwnd))), at: now() };
    return w;
  }
  // The task's window as it is now: a new window of the same app that came to the front (a dialog, a new document) is part of the task.
  function current(all) {
    if (!task) return null;
    const wins = all.filter((w) => !ours(w));
    const fresh = wins.find((w) => w.active && sameApp(w, task.win) && !task.known.has(String(w.hwnd)));
    return fresh || has(wins, task.win) || wins.find((w) => sameApp(w, task.win)) || null;
  }

  return {
    // A new request from the person.
    begin(text = '') { if (task) kept = { win: task.win, at: task.at }; task = null; opening = null; request = String(text || ''); },
    set,
    current,
    active: () => Boolean(task || opening),
    named: (w) => mention(request, w) >= 0,
    // open_app: the next step waits for its window.
    expect(name, wins) { opening = { name, had: new Set(wins.map((w) => String(w.hwnd))), until: now() + 10_000 }; },
    // The window that was opened: { win } when it is there, { wait: true } while it may still come, null when nothing is being opened.
    opened(all) {
      if (!opening) return null;
      const wins = all.filter((w) => !ours(w));
      const isNew = (w) => !opening.had.has(String(w.hwnd));
      const byName = matchByName(opening.name, wins, (w) => `${w.title} ${w.process}`);
      const list = [byName.best, ...byName.others].filter(Boolean);
      const w = list.find(isNew) || list.find((x) => x.active) || (now() > opening.until - 7000 ? wins.find((x) => isNew(x) && !isAssistant(x)) : null) || (now() > opening.until ? byName.best : null);
      if (w) return { win: w };
      if (now() <= opening.until) return { wait: true };
      return { late: opening.name }; // until a step names a window
    },
    // The window a step is for. Throws, in words for the model, rather than guess.
    pick(all, target = '') {
      const wins = all.filter((w) => !ours(w));
      const cur = current(all);
      const open = () => wins.map((w) => w.title).slice(0, 15).join(' | ') || 'none';
      if (target) {
        const want = norm(target);
        if (cur && (task.titles.has(want) || namesOf(cur).includes(want.trim()) || norm(cur.title) === want)) return cur;
        // The program's own name first: "Notepad" is Notepad, not a window whose title happens to say so.
        const byApp = wins.filter((w) => namesOf(w).includes(want.trim()));
        const full = byApp.length ? byApp : wins.filter((w) => norm(`${w.title} ${w.process}`).includes(want));
        const w = (cur && full.find((x) => String(x.hwnd) === String(cur.hwnd))) || (full.length ? full[0] : matchByName(target, wins, (x) => `${x.title} ${x.process}`).best);
        if (!w) {
          if (/^ ?scorpion/.test(want)) throw new Error(`That is Scorpion itself.${cur ? ` The task is in "${cur.title}": go on there.` : ' Say which other app.'}`);
          throw new Error(`No open window matches "${target}". ${cur ? `The task is in "${cur.title}". ` : ''}Open windows: ${open()}`);
        }
        if (isAssistant(w) && !w.active && request && mention(request, w) < 0 && !(cur && sameApp(cur, w))) throw new Error(`"${appName(w)}" is another assistant, and the user did not ask for it.${cur ? ` The task is in "${cur.title}": go on there.` : ' Use the app the task is about.'}`);
        return w;
      }
      if (cur) return cur;
      if (task) throw new Error(`The window of this task ("${task.win.title}") is closed. If the task needs another app, name it in window. Open windows: ${open()}`);
      const said = wins.map((w) => ({ w, at: mention(request, w) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at || Number(b.w.active) - Number(a.w.active));
      if (said.length) return said[0].w;
      const front = wins.find((w) => w.active);
      if (front) return front;
      const before = kept && now() - kept.at < 10 * 60_000 && has(wins, kept.win);
      if (before) return before;
      const next = wins.find((w) => !w.minimized && !isAssistant(w));
      if (next) return next;
      throw new Error(wins.length ? `I can't tell which app is meant. Name it in window. Open windows: ${open()}` : 'No other app is open on the screen. Use where "desktop" to see what is there.');
    },
    sameApp,
  };
}
export const focus = createFocus();
