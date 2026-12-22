// Scorpion Voice's hand on the mouse (Windows and Mac): move, click, double and right click, drag and scroll, at a control's name or a place on the screen
// ("center", "top right", "30% 60%"), and windows sent to a side or to the other screen. Used by the screen_mouse tool and by plain spoken orders
// (shared/voice-mouse.js). On Windows it goes through Scorpion's own helper (win-helper.cs), on a Mac through osascript, which needs Accessibility.
// Safety: it never clicks or drags on Scorpion itself (a click there could answer its own question), and on Windows it looks at what is under a spot
// before clicking it: something that deletes, sends or pays needs its own clear yes.
import * as win from './windows-control.js';
import * as macControl from './mac-control.js';
import * as control from './screen-control.js';
import { call as helperCall } from './win-helper.js';
import { jxaMouse } from './remote-input.js';
import { spotOf } from '../shared/voice-mouse.js';

const NOTCHES = { little: 2, normal: 5, lot: 15, end: 120 };
const NUDGE = { little: 0.04, normal: 0.12, lot: 0.35 }; // how far "move it left" goes, of the screen
export const notchesOf = (amount) => NOTCHES[amount] || Math.min(60, Math.max(1, Math.round(Number(amount)) || 1) * 5);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// The points the pointer passes on its way, so the eye can follow it.
export function path(from, to, steps = 10) {
  return Array.from({ length: steps }, (_, i) => { const t = (i + 1) / steps, e = t * t * (3 - 2 * t); return { x: Math.round(from.x + (to.x - from.x) * e), y: Math.round(from.y + (to.y - from.y) * e) }; });
}

// ---------- macOS scripts (fixed text; only numbers go in) ----------
const POST = "ObjC.import('ApplicationServices'); function go(t, x, y) { $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, t, { x: x, y: y }, $.kCGMouseButtonLeft)); }";
export function jxaPath(points, { drag = false } = {}) {
  const list = JSON.stringify(points.map((p) => [Number(p.x), Number(p.y)]));
  const start = drag ? `go($.kCGEventLeftMouseDown, ${Number(drag.x)}, ${Number(drag.y)}); delay(0.15);` : '';
  const end = drag ? 'delay(0.15); go($.kCGEventLeftMouseUp, last[0], last[1]);' : '';
  return `${POST} var pts = ${list}, last = pts[pts.length - 1]; ${start} pts.forEach(function (p) { go($.kCGEvent${drag ? 'LeftMouseDragged' : 'MouseMoved'}, p[0], p[1]); delay(0.02); }); ${end}`;
}
export function jxaScroll(x, y, up, left) {
  return `${POST} go($.kCGEventMouseMoved, ${Number(x)}, ${Number(y)}); $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateScrollWheelEvent(null, $.kCGScrollEventUnitLine, 2, ${Number(up) * 3}, ${Number(left) * 3}));`;
}
const MAC_PLACE = `function run(argv) { var r = argv.slice(1).map(Number), p = Application('System Events').applicationProcesses.whose({ frontmost: true })[0];
if (p.unixId() !== Number(argv[0])) return 'moved'; var w = p.windows[0]; w.position = [r[0], r[1]]; w.size = [r[2], r[3]]; w.position = [r[0], r[1]]; return 'ok'; }`;

// screens(): [{ x, y, width, height, work: {…} }] and cursor(), both in the mouse's own units (pixels on Windows, points on a Mac).
// own(): where Scorpion's windows are. shown(kind, point, screen): draws it on the screen (control-overlay.js).
export function createMouse({ screens, cursor, own = () => [], shown = () => {}, mac = process.platform === 'darwin', call = helperCall, osa = (args) => macControl.osaScript(args), screen = control, underPoint = null, wait = pause }) {
  const inside = (p, r) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
  const screenAt = (p) => screens().find((s) => inside(p, s)) || screens()[0];
  const overScorpion = (p) => own().some((r) => inside(p, r));
  const js = (script) => osa(['-l', 'JavaScript', '-e', script]);
  const under = underPoint || ((p) => (mac ? null : screen.nameAt(p.x, p.y)));

  // Where something is: a place on the screen the pointer is on, the pointer itself, or a control by its name (its app comes to the front).
  async function find(target, window) {
    const s = spotOf(target);
    if (!s) return { ...(await screen.locate(target, { window })), named: true };
    if (window) await screen.frontApp(window);
    const at = cursor();
    if (s.here) return at;
    const now = screenAt(at);
    if (s.other) {
      const next = screens().find((x) => x !== now);
      if (!next) throw new Error('Only one screen is connected.');
      return { x: Math.round(next.x + next.width / 2), y: Math.round(next.y + next.height / 2) };
    }
    return { x: Math.round(now.x + now.width * s.nx), y: Math.round(now.y + now.height * s.ny) };
  }
  const show = (kind, p) => { try { shown(kind, p, screenAt(p)); } catch { /* showing it is never worth an error */ } };
  async function glide(to) {
    show({ type: 'move' }, to);
    if (mac) return js(jxaPath(path(cursor(), to)));
    for (const p of path(cursor(), to)) { await call('move', p.x, p.y); await wait(12); }
  }
  const risk = (what, name) => Object.assign(new Error(what), { risk: name || 'something I can\'t read' });
  // Clicking or dropping on a spot: what is there? (Windows. On a Mac it can't be read; the tool asks every time instead: approveMouse.)
  async function check(p, confirmed, drop = false) {
    if (overScorpion(p)) throw new Error('That is Scorpion itself, so I left it alone. Point at the app, or say the name of the button.');
    if (mac || confirmed) return;
    const name = await Promise.resolve(under(p)).catch(() => null);
    if (name === null) throw risk('I could not check what is there. Use screen_click with the name of the control instead.', '');
    if (drop ? /recycle bin|trash/i.test(name) : screen.clickRisk(name)) throw risk(`That is "${name}". Use screen_click with exactly that name, so the user is asked first.`, name);
  }

  // confirmed: the person just said yes to this one. Returns what was done, in words.
  async function act({ action = 'click', target = '', to = '', direction = '', amount = 'normal', window, confirmed = false } = {}) {
    if (action === 'scroll') {
      const n = notchesOf(amount), dir = ['up', 'down', 'left', 'right'].includes(direction) ? direction : 'down';
      // Scrolling is for the window: a name that is the window's own, or that nothing there has, means the window itself.
      const own = target && window && String(window).toLowerCase().includes(String(target).toLowerCase());
      let p = await find(own ? '' : target, window).catch((err) => { if (/control called|Several controls/.test(err.message)) return screen.frontCenter(window); throw err; });
      if (window && (own || spotOf(target)?.here)) p = await screen.frontCenter(window); // "scroll down in Chrome"
      else if (overScorpion(p)) p = await screen.frontCenter(); // the pointer is on the orb: the app behind it is meant
      show({ type: 'wheel' }, p);
      const up = dir === 'up' ? n : dir === 'down' ? -n : 0, left = dir === 'left' ? n : dir === 'right' ? -n : 0;
      if (mac) await js(jxaScroll(p.x, p.y, up, left));
      else if (up) await call('wheel', p.x, p.y, up, 0);
      else await call('hwheel', p.x, p.y, -left);
      return `Scrolled ${dir}.`;
    }
    if (action === 'move') {
      let p;
      if (direction && !target) {
        const at = cursor(), s = screenAt(at), px = Number(amount);
        const dx = px || Math.round(s.width * (NUDGE[amount] || NUDGE.normal)), dy = px || Math.round(s.height * (NUDGE[amount] || NUDGE.normal));
        p = { x: at.x + (direction === 'left' ? -dx : direction === 'right' ? dx : 0), y: at.y + (direction === 'up' ? -dy : direction === 'down' ? dy : 0) };
        p = { x: Math.min(s.x + s.width - 2, Math.max(s.x, p.x)), y: Math.min(s.y + s.height - 2, Math.max(s.y, p.y)) };
      } else p = await find(target, window);
      await glide(p);
      return 'Moved the mouse.';
    }
    if (action === 'drag') {
      const from = await find(target, window);
      const end = await find(to, window);
      if (spotOf(to)?.here) throw new Error('Say where to drag it to.');
      await check(from, true);
      await check(end, confirmed, true);
      await glide(from);
      show({ type: 'down' }, end);
      if (mac) await js(jxaPath(path(from, end, 24), { drag: from }));
      else {
        await call('down', from.x, from.y);
        try { await wait(150); for (const p of path(from, end, 24)) { await call('move', p.x, p.y); await wait(14); } await wait(150); } finally { await call('up', end.x, end.y); } // never left holding the button
      }
      return 'Dragged it.';
    }
    const button = action === 'right_click' ? 'right' : 'left', count = action === 'double_click' ? 2 : 1;
    const did = count === 2 ? 'Double-clicked' : button === 'right' ? 'Right-clicked' : 'Clicked';
    if (!spotOf(target)) { // a control: by its name, the way screen_click does it
      if (screen.clickRisk(target) && !confirmed) throw risk(`"${target}" needs its own yes.`, target);
      const r = await screen.clickControl(target, { window, button, double: count === 2 });
      if (r.at) show({ type: 'click', button, count }, r.at);
      return `${did} ${r.clicked} in ${r.front.title}.`;
    }
    const p = await find(target, window);
    await check(p, confirmed);
    if (!spotOf(target).here) await glide(p);
    show({ type: 'click', button, count }, p);
    if (mac) await js(jxaMouse('click', p.x, p.y, button, count));
    else await call('click', p.x, p.y, button === 'right' ? 1 : 0, count);
    return `${did}.`;
  }

  // A window to the left or right half, or to the other screen.
  async function place(where, window) {
    if (!['left', 'right', 'other_screen'].includes(where)) throw new Error('where must be left, right or other_screen');
    if (where === 'other_screen' && screens().length < 2) throw new Error('Only one screen is connected.');
    const front = await screen.frontApp(window);
    if (!mac) { // Windows' own shortcuts: Windows+Left, Windows+Right, Windows+Shift+Right (16: an extended key, 8: Windows, 4: Shift)
      await call('key', where === 'left' ? 37 : 39, where === 'other_screen' ? 28 : 24);
      return front;
    }
    const c = await screen.frontCenter(), now = screenAt(c);
    const w = (where === 'other_screen' ? screens().find((s) => s !== now) : now).work;
    const half = Math.round(w.width / 2);
    const r = where === 'other_screen' ? [w.x, w.y, w.width, w.height] : [where === 'left' ? w.x : w.x + half, w.y, half, w.height];
    if ((await osa(['-l', 'JavaScript', '-e', MAC_PLACE, String(front.pid), ...r.map(String)])).trim() === 'moved') throw new Error('Another app came to the front, so I did nothing. Try again.');
    return front;
  }
  return { act, place, flash: show };
}

// The one the tools and the spoken orders use (main.js sets it up).
let mouse = null;
export function initMouse(deps) { mouse = createMouse(deps); return mouse; }
const ready = () => { if (!mouse) throw new Error('The mouse can only be controlled in Scorpion Voice on Windows and Mac.'); return mouse; };
export const act = (a) => ready().act(a);
export const place = (where, window) => ready().place(where, window);
export const flash = (kind, p) => mouse?.flash(kind, p);

// What the screen_mouse tool asks: 'always' (its own clear yes) for a control that deletes, sends or pays, the bin, and on a Mac any click on a bare spot.
export function approveMouse({ action = 'click', target, to } = {}, mac = process.platform === 'darwin') {
  if (action === 'move' || action === 'scroll') return true;
  if (action === 'drag') return /recycle bin|trash/i.test(String(to || '')) || (mac && Boolean(spotOf(to))) ? 'always' : true;
  if (!spotOf(target)) return control.clickRisk(target) ? 'always' : true;
  return mac ? 'always' : true;
}
