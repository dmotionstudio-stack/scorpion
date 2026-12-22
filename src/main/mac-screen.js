// Scorpion Voice takes the screen on a Mac: the same four things screen-control.js does on Windows (read what is in front, click a control
// by its name, type, press shortcuts), through macOS's Accessibility (System Events) from osascript. The script is fixed text; what varies
// is one JSON argument, never pasted into it. macOS asks once for Accessibility and for controlling System Events (mac-control.js).
import * as mac from './mac-control.js';
import { jxaMouse } from './remote-input.js';

// ---------- keys (pure: tested on any system) ----------

const MODS = {
  cmd: 'command down', command: 'command down', meta: 'command down', super: 'command down', win: 'command down', windows: 'command down',
  ctrl: 'control down', control: 'control down', alt: 'option down', option: 'option down', opt: 'option down', shift: 'shift down',
};
// macOS key codes. "delete" on a Mac is the key that erases to the left; the other one is "del" (or "forwarddelete").
const CODES = {
  enter: 36, return: 36, tab: 48, space: 49, backspace: 51, delete: 51, del: 117, forwarddelete: 117, esc: 53, escape: 53,
  left: 123, right: 124, down: 125, up: 126, home: 115, end: 119, pageup: 116, pgup: 116, pagedown: 121, pgdn: 121,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
};
const CHARS = { plus: '+', minus: '-', comma: ',', period: '.', slash: '/' };
const SAY = 'Say the keys like "cmd+s", "cmd+tab" or "enter".';

// "cmd+shift+s" -> { using: ['command down', 'shift down'], char: 's', label: 'Cmd+Shift+S' }. Anything it does not know is an error (never guessed).
export function parseMacKeys(text) {
  if (/\+\s*$/.test(String(text || ''))) throw new Error(SAY);
  const parts = String(text || '').toLowerCase().replace(/\s*\+\s*/g, '+').trim().split('+').filter(Boolean);
  if (!parts.length || parts.length > 5) throw new Error(SAY);
  const last = parts.pop();
  const using = [];
  for (const p of parts) {
    if (!Object.hasOwn(MODS, p)) throw new Error(`I don't know the key "${p}" before "${last}". ${SAY}`);
    if (!using.includes(MODS[p])) using.push(MODS[p]);
  }
  const label = [...parts, last].map((p) => p[0].toUpperCase() + p.slice(1)).join('+');
  if (Object.hasOwn(CODES, last)) return { using, code: CODES[last], label };
  if (Object.hasOwn(CHARS, last)) return { using, char: CHARS[last], label };
  if (/^[a-z0-9]$/.test(last)) return { using, char: last, label };
  throw new Error(Object.hasOwn(MODS, last) ? 'No key to press.' : `I don't know the key "${last}".`);
}

// Shortcuts that quit, close, delete, sign out, lock or answer "Don't save".
export function macKeysRisk(text) {
  let k;
  try { k = parseMacKeys(text); } catch { return false; } // it is refused anyway
  if (k.code === 117 || (k.code === 51 && /delete$/i.test(k.label))) return true;
  return k.using.includes('command down') && (k.code === 51 || (k.code === 53 && k.using.includes('option down')) || ['q', 'w', 'd'].includes(k.char));
}

// ---------- the script (JavaScript for Automation, run by osascript) ----------

export const SCRIPT = `
var KINDS = { AXButton: 'Button', AXPopUpButton: 'PopUpButton', AXMenuButton: 'MenuButton', AXCheckBox: 'CheckBox', AXRadioButton: 'RadioButton',
  AXTextField: 'Edit', AXTextArea: 'Edit', AXComboBox: 'ComboBox', AXLink: 'Link', AXMenuItem: 'MenuItem', AXSlider: 'Slider',
  AXDisclosureTriangle: 'Expander', AXIncrementor: 'Stepper' };
function many(spec, prop, n) {
  try { var got = spec[prop](); if (got.length === n) return got; } catch (e) {}
  var out = [];
  for (var i = 0; i < n; i++) { try { out.push(spec[i][prop]()); } catch (e) { out.push(null); } }
  return out;
}
function clean(s) { return s === null || s === undefined ? '' : String(s).replace(/\\s+/g, ' ').trim(); }
// Every control of the window, in order, a level at a time (one question for all the children: asking each one is far too slow).
function controls(root, max, until) {
  var list = [];
  (function walk(el, depth, inRow) {
    if (depth > 24 || list.length >= max || Date.now() > until) return;
    var kids = el.uiElements, roles;
    try { roles = kids.role(); } catch (e) { return; }
    var n = roles.length;
    if (!n) return;
    var names = many(kids, 'name', n), descs = many(kids, 'description', n), subs = many(kids, 'subrole', n), values = inRow ? many(kids, 'value', n) : null;
    for (var i = 0; i < n && list.length < max; i++) {
      var role = roles[i];
      if (subs[i] === 'AXSecureTextField') continue; // a password field is never listed
      var kind = KINDS[role], name = clean(names[i]) || (kind ? clean(descs[i]) : '');
      if (inRow && role === 'AXStaticText') { kind = 'Item'; name = clean(values[i]) || name; }
      if (kind && (name || kind === 'Edit')) list.push({ el: kids[i], type: kind, name: name });
      if (role !== 'AXStaticText' && role !== 'AXButton' && role !== 'AXImage') walk(kids[i], depth + 1, inRow || role === 'AXRow' || role === 'AXCell');
    }
  })(root, 0, false);
  return list;
}
// The items of the app's menus (File, Edit, ...), without opening them. The Apple menu (restart, sign out) is left out.
function menuItems(p) {
  var list = [];
  try {
    var bar = p.menuBars[0].menuBarItems, tops = bar.name();
    for (var i = 1; i < tops.length; i++) {
      list.push({ el: bar[i], type: 'Menu', name: clean(tops[i]) });
      try { var its = bar[i].menus[0].menuItems, ns = its.name(); for (var j = 0; j < ns.length; j++) if (clean(ns[j])) list.push({ el: its[j], type: 'MenuItem', name: clean(ns[j]) }); } catch (e) {}
    }
  } catch (e) {}
  return list;
}
function norm(s) { return s.toLowerCase().replace(/(\\u2026|\\.\\.\\.)$/, '').replace(/\\u2019/g, "'").trim(); }
function choose(list, want) {
  var exact = list.filter(function (x) { return norm(x.name) === want; });
  if (exact.length) return exact;
  return list.filter(function (x) { return norm(x.name).indexOf(want) >= 0; });
}
// A password field is active: macOS itself says so (secure input), and so does the field. When neither can be asked, that is not a no.
function password(p) {
  var known = false;
  try { ObjC.import('Carbon'); ObjC.bindFunction('IsSecureEventInputEnabled', ['bool', []]); if ($.IsSecureEventInputEnabled()) return 'yes'; known = true; } catch (e) {}
  if (p) try { if (p.attributes.byName('AXFocusedUIElement').value().subrole() === 'AXSecureTextField') return 'yes'; known = true; } catch (e) {}
  return known ? 'no' : 'unknown';
}
function pressKey(se, k) {
  var o = k.using && k.using.length ? { using: k.using } : {};
  if (k.code !== undefined) se.keyCode(k.code, o); else se.keystroke(k.char, o);
}
// Characters no key types (accents, other alphabets, emoji) are pasted, and the text that was copied before is put back.
function paste(se, text) {
  ObjC.import('AppKit');
  var pb = $.NSPasteboard.generalPasteboard, type = 'public.utf8-plain-text', old = pb.stringForType(type), had = !old.isNil();
  if (!had && Number(pb.types.count) > 0) return 'clipboard';
  pb.clearContents; pb.setStringForType($(text), type);
  se.keystroke('v', { using: ['command down'] });
  delay(0.4);
  pb.clearContents; if (had) pb.setStringForType(old, type);
  return '';
}
function act(a, se) {
  var p = se.applicationProcesses.whose({ frontmost: true })[0];
  if (a.pid && p.unixId() !== a.pid) return { error: 'moved' }; // another app came to the front meanwhile: do nothing there
  if (a.what === 'keys') { pressKey(se, a.key); return { ok: true }; }
  if (a.what === 'type') {
    var pw = password(p);
    if (pw !== 'no') return { error: pw === 'yes' ? 'password' : 'unsure' };
    var runs = a.text.replace(/\\r/g, '').match(/[\\n]|[\\t]|[\\x20-\\x7e]+|[^\\n\\t\\x20-\\x7e]+/g) || [];
    if (runs.some(function (r) { return !/^[\\n\\t\\x20-\\x7e]+$/.test(r); })) { var why = paste(se, a.text.replace(/\\r/g, '')); return why ? { error: why } : { ok: true }; }
    runs.forEach(function (r) { if (r === '\\n') se.keyCode(36); else if (r === '\\t') se.keyCode(48); else se.keystroke(r); });
    return { ok: true };
  }
  var win = null, title = p.name();
  try { win = p.attributes.byName('AXFocusedWindow').value(); win.role(); } catch (e) { win = null; }
  if (!win) try { win = p.windows[0]; win.role(); } catch (e) { win = null; }
  if (win) try { title = clean(win.name()) || title; } catch (e) {}
  var list = win ? controls(win, a.what === 'read' ? 120 : 600, Date.now() + 15000) : [];
  if (a.what === 'read') {
    var menus = []; try { menus = p.menuBars[0].menuBarItems.name().slice(1).map(clean).filter(Boolean); } catch (e) {}
    return { title: title, rows: list.map(function (x) { return x.type + ' | ' + (x.name.slice(0, 70) || '(unnamed)'); }).concat(menus.map(function (m) { return 'Menu | ' + m; })) };
  }
  var want = norm(a.name), pick = choose(list, want);
  if (!pick.length) pick = menuItems(p).filter(function (x) { return norm(x.name) === want; }); // the exact name only: "Safari" is not "Quit Safari"
  if (!pick.length) return { error: 'none' };
  if (pick.length > 1) return { error: 'many', names: pick.slice(0, 8).map(function (x) { return x.type + ' | ' + x.name; }) };
  var hit = pick[0], said = hit.type + ' | ' + hit.name, done = false, spot = null;
  if (a.risk && new RegExp(a.risk, 'i').test(hit.name)) return { risky: hit.name }; // only partly named, and it deletes, sends or pays
  try { var pos = hit.el.position(), dim = hit.el.size(); spot = [Math.round(pos[0] + dim[0] / 2), Math.round(pos[1] + dim[1] / 2)]; } catch (e) {}
  if (a.find) return { clicked: said, spot: spot };
  if (a.plain && hit.type === 'Edit') try { hit.el.attributes.byName('AXFocused').value = true; done = true; } catch (e) {}
  if (a.plain && !done && hit.type !== 'Item') try { hit.el.actions.byName('AXPress').perform(); done = true; } catch (e) {}
  if (done) return { clicked: said, spot: spot };
  if (!spot) return { error: 'none' };
  return { clicked: said, spot: spot, at: spot }; // clicked with the mouse
}
function run(argv) { return JSON.stringify(act(JSON.parse(argv[0]), Application('System Events'))); }
`;

const jxa = async (a) => JSON.parse(await mac.osaScript(['-l', 'JavaScript', '-e', SCRIPT, JSON.stringify(a)], { timeout: 40000 }));

const WHY = {
  moved: () => 'Another app came to the front, so I did nothing. Try again.',
  password: () => 'The field in front is a password field: I never type into those.',
  unsure: () => 'I could not check that the field in front is not a password field, so I typed nothing.',
  clipboard: () => 'I would have to paste that text, and that would replace the picture or file you copied. Copy some text first, then ask again.',
};
export function explain(r, { name = '', title = 'the app in front' } = {}) {
  if (!r.error) return r;
  if (r.error === 'none') throw new Error(`I don't see a control called "${name}" in ${title}. Use screen_read to see what is there.`);
  if (r.error === 'many') throw new Error(`Several controls match "${name}": ${r.names.join('; ')}. Use the exact name.`);
  throw new Error(WHY[r.error]?.() || 'That did not work.');
}

export const read = () => jxa({ what: 'read' });
// The windows on the screen, front to back, with their program and place (no permission needed for these).
const ORDER = `ObjC.import('CoreGraphics'); ObjC.import('Foundation');
var l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0))) || [];
JSON.stringify(l.filter(function (w) { return w.kCGWindowLayer === 0; }).map(function (w) { var b = w.kCGWindowBounds; return { pid: w.kCGWindowOwnerPID, x: b.X, y: b.Y, width: b.Width, height: b.Height }; }))`;
export const frontToBack = async () => JSON.parse(await mac.osaScript(['-l', 'JavaScript', '-e', ORDER], { timeout: 10000 }));
export async function click(name, front, { button = 'left', double = false, find = false, risk = null } = {}) {
  const r = explain(await jxa({ what: 'click', name: String(name), pid: front.pid, plain: button !== 'right' && !double, find, risk }), { name, title: front.title });
  if (r.at) await mac.osaScript(['-l', 'JavaScript', '-e', jxaMouse('click', r.at[0], r.at[1], button, double ? 2 : 1)]);
  return { clicked: r.clicked, risky: r.risky, at: r.spot ? { x: r.spot[0], y: r.spot[1] } : null };
}
export const type = async (text, front) => explain(await jxa({ what: 'type', text, pid: front.pid }));
export const press = async (key, front) => explain(await jxa({ what: 'keys', key, pid: front.pid }));
