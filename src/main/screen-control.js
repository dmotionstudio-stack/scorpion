// Scorpion and Scorpion Voice take the screen: read what is in front, click a control by its name, type, press shortcuts (Windows and Mac).
// On a Mac: mac-screen.js. On Windows it goes through Windows' own UI Automation (the names and kinds of the controls an app shows: what a screen reader sees) and SendInput,
// from PowerShell, with every value passed as a quoted literal or base64, never pasted into a command.
// Safety: it never types into a password field, never into Scorpion itself (the orb is often the window in front), and what could lose
// work or send something (Delete, Send, Pay, Alt+F4, ...) is marked 'always' so it needs its own clear yes (agent.js).
import * as win from './windows-control.js';
import * as macControl from './mac-control.js';
import * as macScreen from './mac-screen.js';
import { focus, ours, isAssistant } from './screen-focus.js';
import { windowLines, desktopLines, pickText, SHOT_CS, HITS } from './screen-text.js';

const MAC = process.platform === 'darwin';
const os = MAC ? macControl : win; // the open windows and bringing one forward
export const supported = process.platform === 'win32' || MAC;

// ---------- what needs its own yes (pure: tested on any system) ----------

// A control whose name says it deletes, sends, pays, signs out or turns something off.
const RISKY_CONTROL = /\b(delete|remove|erase|discard|uninstall|format|reset|wipe|empty|clear all|send|submit|post|publish|pay|buy|purchase|order|checkout|check out|donate|transfer|confirm|sign out|log ?out|shut ?down|power off|restart|reboot|sleep|hibernate|don'?t save|close without|quit|exit|terminate|kill|disable|turn off|deactivate|unsubscribe|cancel subscription|install|run as)\b/i;
// ...or closes an app ("Close Calculator": it may hold work; a bare "Close" is just a dialog's button).
const RISKY_APP = /^close\s+\S+/i;
export const clickRisk = (name) => RISKY_CONTROL.test(String(name || '')) || RISKY_APP.test(String(name || '').trim());
// A short name that only partly matched must not reach a risky control unasked ("del" for Delete): the full name is asked for, and asked about.
const RISK_SOURCE = `(${RISKY_CONTROL.source})|(${RISKY_APP.source})`;
const needsFullName = (found) => Object.assign(new Error(`That is "${found}". Ask for it by exactly that name, so the user is asked first.`), { risk: found });

const MODS = { ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, windows: 0x5b, cmd: 0x5b, super: 0x5b };
const NAMED = {
  enter: 0x0d, return: 0x0d, tab: 0x09, esc: 0x1b, escape: 0x1b, space: 0x20, backspace: 0x08, delete: 0x2e, del: 0x2e, insert: 0x2d,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22, pgup: 0x21, pgdn: 0x22,
  plus: 0x6b, minus: 0x6d, comma: 0xbc, period: 0xbe, slash: 0xbf, printscreen: 0x2c,
};
for (let i = 1; i <= 12; i++) NAMED[`f${i}`] = 0x6f + i;

// "ctrl+shift+s" -> { mods: [0x11, 0x10], key: 0x53, label: 'Ctrl+Shift+S' }. Anything it does not know is an error (never guessed).
export function parseKeys(text) {
  if (/\+\s*$/.test(String(text || ''))) throw new Error('Say the keys like "ctrl+s", "alt+tab" or "enter".');
  const parts = String(text || '').toLowerCase().replace(/\s*\+\s*/g, '+').trim().split('+').filter(Boolean);
  if (!parts.length || parts.length > 4) throw new Error('Say the keys like "ctrl+s", "alt+tab" or "enter".');
  const mods = [];
  let key = null;
  for (const [i, p] of parts.entries()) {
    if (MODS[p] !== undefined && i < parts.length - 1) { if (!mods.includes(MODS[p])) mods.push(MODS[p]); continue; }
    if (key !== null) throw new Error(`Too many keys in "${text}".`);
    if (NAMED[p] !== undefined) key = NAMED[p];
    else if (/^[a-z]$/.test(p)) key = p.toUpperCase().charCodeAt(0);
    else if (/^[0-9]$/.test(p)) key = p.charCodeAt(0);
    else if (MODS[p] !== undefined) key = MODS[p];
    else throw new Error(`I don't know the key "${p}".`);
  }
  if (key === null) throw new Error('No key to press.');
  return { mods, key, label: parts.map((p) => p[0].toUpperCase() + p.slice(1)).join('+') };
}

// Shortcuts that close or delete work, lock the computer or sign out.
export function keysRisk(text, mac = MAC) {
  if (mac && macScreen.macKeysRisk(text)) return true;
  const t = String(text || '').toLowerCase().replace(/\s+/g, '');
  return /(^|\+)(alt\+f4|win\+l|win\+x|ctrl\+w|ctrl\+shift\+w|ctrl\+shift\+delete|ctrl\+alt\+delete|shift\+delete|delete|del|ctrl\+shift\+n)$/.test(t) || /^(alt\+f4|win\+l|ctrl\+w|ctrl\+q|alt\+q)$/.test(t);
}

// ---------- PowerShell ----------

const q = win.psQuote;
const INPUT_CS = `
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class ScorpionInput {
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public InputUnion U; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, INPUT[] i, int size);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  public static IntPtr Top(IntPtr h) { IntPtr p = GetLastActivePopup(h); return p != IntPtr.Zero && IsWindowVisible(p) ? p : h; } // the dialog an app has open, when it has one
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  public static bool IsPassword(int h) { return h != 0 && (GetWindowLong(new IntPtr(h), -16) & 0x20) != 0; } // a classic edit box that shows dots
  public static void Aware() { try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } } // real screen pixels, whatever the scaling
  static void Send(INPUT i) { SendInput(1, new INPUT[] { i }, Marshal.SizeOf(typeof(INPUT))); }
  public static void Key(ushort vk, bool up) { INPUT i = new INPUT(); i.type = 1; i.U.ki.wVk = vk; i.U.ki.dwFlags = up ? 2u : 0u; Send(i); }
  public static void Uni(char c, bool up) { INPUT i = new INPUT(); i.type = 1; i.U.ki.wScan = c; i.U.ki.dwFlags = 4u | (up ? 2u : 0u); Send(i); }
  static void Mouse(uint flag) { INPUT i = new INPUT(); i.type = 0; i.U.mi.dwFlags = flag; Send(i); }
  public static void Click(int x, int y, bool right, bool dbl) {
    SetCursorPos(x, y); System.Threading.Thread.Sleep(40);
    for (int n = 0; n < (dbl ? 2 : 1); n++) { Mouse(right ? 8u : 2u); Mouse(right ? 16u : 4u); System.Threading.Thread.Sleep(60); }
  }
}
'@
[ScorpionInput]::Aware()
`;

const UI_TYPES = '$UI = @([Windows.Automation.ControlType]::Button, [Windows.Automation.ControlType]::SplitButton, [Windows.Automation.ControlType]::Edit, [Windows.Automation.ControlType]::CheckBox, [Windows.Automation.ControlType]::RadioButton, [Windows.Automation.ControlType]::ComboBox, [Windows.Automation.ControlType]::MenuItem, [Windows.Automation.ControlType]::TabItem, [Windows.Automation.ControlType]::Hyperlink, [Windows.Automation.ControlType]::ListItem)';

// The controls of the window $h ($list). An app made with web technology (Chrome, Edge, Electron) only names its controls once it is asked, a
// moment later: with next to nothing found, it is asked again.
const controlsPs = (h = '[ScorpionInput]::GetForegroundWindow()') => `${UI_TYPES}
$h = ${h}
$conds = @(); foreach ($t in $UI) { $conds += New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, $t) }
$conds += New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::IsKeyboardFocusableProperty, $true)
$conds += New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Pane)
$root = [Windows.Automation.AutomationElement]::FromHandle($h)
foreach ($try in 1, 2, 3) {
$all = $root.FindAll([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.OrCondition(,[Windows.Automation.Condition[]]$conds)))
$list = New-Object System.Collections.ArrayList
foreach ($e in $all) { try { $c = $e.Current; if ($c.IsOffscreen -or $c.IsPassword) { continue }; $n = [string]$c.Name; $ty = $c.ControlType.ProgrammaticName.Replace('ControlType.', ''); if ($ty -eq 'Pane') { $ty = switch -Regex ([string]$c.ClassName) { '\\bbutton\\b' { 'Button' } '\\bedit\\b|richedit' { 'Edit' } '\\bcombobox\\b' { 'ComboBox' } default { '' } }; if (-not $ty) { continue }; if ($ty -eq 'Edit' -and [ScorpionInput]::IsPassword($c.NativeWindowHandle)) { continue }; if ($ty -eq 'Edit' -and $n.Length -gt 60) { $n = '' } }; if (-not $n -and $ty -ne 'Edit') { continue }; [void]$list.Add([pscustomobject]@{ el = $e; type = $ty; name = $n.Trim() }) } catch {} ; if ($list.Count -ge 250) { break } }
if ($list.Count -gt 4 -or $try -eq 3) { break }; Start-Sleep -Milliseconds 450 }`;

// What an app shows: one line per control ("Button | Save") and the words that can be read on it. It is the app named, or the one in front
// (behind Scorpion, when Scorpion is). Nothing changes places for it, except that a minimized window is opened first.
export async function readScreen({ window: target } = {}) {
  if (MAC) { if (target) await os.windowAction(String(target).slice(0, 80), 'focus'); return { text: [], ...(await macScreen.read()) }; }
  const w = await meant(target);
  const [out, lines] = await Promise.all([
    win.runPs(`${INPUT_CS}
${controlsPs(`[ScorpionInput]::Top([IntPtr][long]${q(w.hwnd)})`)}
foreach ($x in ($list | Select-Object -First 120)) { $x.type + "\`t" + $(if ($x.name.Length -gt 70) { $x.name.Substring(0, 70) } else { $x.name }) }`, { timeout: 30000 }).catch(() => ''),
    windowLines(w.hwnd).catch(() => []), // without text recognition the controls are still there
  ]);
  const rows = out.split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')).map(([type, name]) => `${type} | ${name || '(unnamed)'}`);
  return { title: w.title, front: w.active, rows, text: lines.map((l) => l.text) };
}

// The whole desktop: the open windows front to back, what the ones that can be seen say, and the icons.
export async function readDesktop() {
  const all = await os.listWindows();
  const wins = all.filter((w) => !ours(w));
  const task = focus.current(all); // during a task only its app is read: what other apps say is not part of it
  const rows = (text) => wins.map((w) => ({ title: w.title, app: w.process, minimized: w.minimized, task: w === task, text: text(w) }));
  if (MAC) return { windows: rows(() => []), icons: [] };
  const seen = task ? [task].filter((w) => !w.minimized) : wins.filter((w) => !w.minimized).slice(0, 4);
  const { windows, icons } = await desktopLines(seen.map((w) => w.hwnd)).catch(() => ({ windows: new Map(), icons: [] }));
  return { windows: rows((w) => (windows.get(String(w.hwnd)) || []).map((l) => l.text)), icons };
}

// ---------- the app of the task (screen-focus.js) ----------
export const beginTask = (text) => focus.begin(text);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// The window a step is for, and every open one. After open_app it waits for the new window.
async function resolve(target) {
  let wins = await os.listWindows();
  for (let o = focus.opened(wins); o; o = focus.opened(wins)) {
    if (o.win) { focus.set(o.win, wins); break; }
    if (o.late && !target) throw new Error(`${o.late} has not shown a window yet. Wait a moment and use list_windows, or open it again.`);
    if (!o.wait) break;
    await pause(300);
    wins = await os.listWindows();
  }
  return { w: focus.pick(wins, target ? String(target).slice(0, 80) : ''), wins };
}
export const whichWindow = async (target) => (await resolve(target)).w;
// Waits until words are on the task's window (or the one named), without bringing it to the front: a download, a build, an answer.
export async function waitFor(text, { window: target, seconds = 60, signal, every = 1500 } = {}) {
  const { w } = await resolve(target);
  if (MAC) throw new Error('Waiting for words works on Windows only.');
  if (w.minimized) await meant(target); // its words can't be read while it is minimized
  const plain = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, ' ').trim();
  const want = plain(text), end = Date.now() + seconds * 1000;
  if (!want) throw new Error('Say which words to wait for.');
  while (!signal?.aborted) {
    if (plain((await windowLines(w.hwnd, { kept: true }).catch(() => [])).map((l) => l.text).join(' ')).includes(want)) return { title: w.title, found: true };
    if (Date.now() >= end) break;
    await pause(every);
  }
  return { title: w.title, found: false };
}
export async function expectApp(name) { if (supported) focus.expect(name, await os.listWindows().catch(() => [])); }

// The window that is meant for reading: the one named, or the task's. Looking at another app does not move the task there.
export async function meant(target) {
  const { w, wins } = await resolve(target);
  if (!focus.current(wins) || !target) focus.set(w, wins);
  if (w.minimized) { await os.windowByHandle(w.hwnd, 'focus'); await pause(700); }
  return w;
}

// switch_window: the task goes on in this app.
export async function switchTo(target) {
  const { w, wins } = await resolve(target);
  await os.windowByHandle(w.hwnd, 'focus');
  return focus.set(w, wins);
}

// Alt+Tab in one step: the app used before the task's one (never Scorpion, nor another assistant that was not asked for).
export async function previousWindow() {
  const all = await os.listWindows();
  const now = focus.current(all) || all.find((w) => w.active && !ours(w));
  const next = all.find((w) => !w.minimized && !ours(w) && w !== now && (!isAssistant(w) || focus.named(w)));
  if (!next) throw new Error('There is no other open window to switch to.');
  await os.windowByHandle(next.hwnd, 'focus');
  return focus.set(next, all);
}
// Did it really come to the front? Windows sometimes only flashes the taskbar instead.
export async function isInFront(hwnd) {
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 150));
    if ((await os.listWindows()).some((w) => w.active && String(w.hwnd) === String(hwnd))) return true;
  }
  return false;
}

// The app of the step, in front: the one named, or the task's. Whatever else came to the front, it goes back to it (only when it is not
// already there: that takes about a second and a half). others: the windows that must not get this step's keys and clicks.
export async function frontApp(target) {
  const { w, wins: before } = await resolve(target);
  let wins = before;
  let front = wins.find((x) => x.active);
  if (!front || String(front.hwnd) !== String(w.hwnd)) {
    for (let i = 0; i < 3; i++) {
      await os.windowByHandle(w.hwnd, 'focus');
      await pause(250);
      wins = await os.listWindows();
      front = wins.find((x) => x.active);
      if (front && focus.sameApp(front, w)) break;
    }
    if (!front || !focus.sameApp(front, w)) throw new Error(`I could not bring "${w.title}" to the front, so I did nothing. The app in front is ${front?.title || 'unknown'}.`);
  }
  if (ours(front)) throw new Error('Scorpion is in front, not another app. Say which app to use, for example "in Notepad".');
  focus.set(front, wins);
  return { ...front, others: wins.filter((x) => !focus.sameApp(x, front)).map((x) => String(x.hwnd).replace(/[^0-9]/g, '')) };
}
// Right before a click or a key (Windows): another app may have come to the front since.
const STAY = (front) => (front.others?.length ? `if (@(${front.others.map((h) => `'${h}'`).join(',')}) -contains [string][ScorpionInput]::GetForegroundWindow().ToInt64()) { throw 'Another app came to the front just now, so I did nothing. Do this step again: it goes back to the right app.' }` : '');

// The middle of the window in front (or, when Scorpion is in front, of the one behind it), in the mouse's units.
export async function frontCenter(target) {
  const front = await frontApp(target);
  const r = MAC ? (await macScreen.frontToBack()).find((w) => w.pid === front.pid) : (await win.windowRects())?.find((w) => String(w.hwnd) === String(front.hwnd));
  if (!r) throw new Error(`I can't tell where the ${front.title} window is.`);
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
}

// What is under a spot (Windows): the name of the control there, '' when it has none; a password field and an unreadable spot say so by failing.
export async function nameAt(x, y) {
  const out = await win.runPs(`${INPUT_CS}
$e = [Windows.Automation.AutomationElement]::FromPoint((New-Object Windows.Point(${Number(x)}, ${Number(y)})))
'AT\t' + $e.Current.Name`, { timeout: 15000 });
  if (!out.startsWith('AT\t') && out.trim() !== 'AT') throw new Error('not readable');
  return out.slice(3).trim();
}

// Where a control is (its middle), found by its name exactly as clickControl does.
export const locate = async (name, { window: target } = {}) => { const r = await clickControl(name, { window: target, find: true }); if (!r.at) throw new Error(`I can't tell where "${name}" is.`); return r.at; };

export async function clickControl(name, { window: target, button = 'left', double = false, find = false } = {}) {
  const front = await frontApp(target);
  const asked = find || clickRisk(name); // a risky name was already asked about by its caller
  if (MAC) {
    const r = await macScreen.click(name, front, { button, double, find, risk: asked ? null : RISK_SOURCE });
    if (r.risky) throw needsFullName(r.risky);
    return { front, clicked: r.clicked, at: r.at };
  }
  const out = await win.runPs(`${INPUT_CS}
${STAY(front)}
${controlsPs()}
$want = ${q(String(name).trim().toLowerCase())}
$exact = @($list | Where-Object { $_.name.ToLower() -eq $want })
$part = @($list | Where-Object { $_.name.ToLower().Contains($want) })
$pick = if ($exact.Count -ge 1) { $exact } else { $part }
if ($pick.Count -eq 0) { 'NONE' }
elseif ($pick.Count -gt 1 -and $exact.Count -ne 1) { 'MANY\t' + (($pick | Select-Object -First 8 | ForEach-Object { $_.type + ' | ' + $_.name }) -join '; ') }
elseif (${asked ? '$false' : '$true'} -and $pick[0].name -match ${q(RISK_SOURCE)}) { 'RISK\t' + $pick[0].name }
else {
  $e = $pick[0].el
  $r = $e.Current.BoundingRectangle; $at = if ($r.Width -gt 0 -and -not $r.IsEmpty) { [string][int]($r.X + $r.Width / 2) + '\t' + [int]($r.Y + $r.Height / 2) } else { '\t' }
  $right = ${button === 'right' ? '$true' : '$false'}; $dbl = ${double ? '$true' : '$false'}
  $done = ${find ? '$true' : '$false'}
  if (-not $right -and -not $dbl) { try { $p = $e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern); $p.Invoke(); $done = $true } catch {} }
  if (-not $done -and -not $right -and -not $dbl) { try { $p = $e.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern); $p.Select(); $done = $true } catch {} }
  if (-not $done) { [ScorpionInput]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2), $right, $dbl) }
  'OK\t' + $at + '\t' + $pick[0].type + ' | ' + $pick[0].name
}`, { timeout: 30000 });
  if (out === 'NONE') { // no control has that name: is it written on the window?
    const { hit, many } = pickText(await windowLines(front.hwnd, { live: true }).catch(() => []), name);
    if (many) throw new Error(`"${name}" is written in several places: ${many.slice(0, 6).join('; ')}. Use more of the words.`);
    if (!hit) throw new Error(`I don't see "${name}" in ${front.title}. Use screen_read to see what is there.`);
    if (!asked && clickRisk(hit.line.length <= 40 ? hit.line : hit.text)) throw needsFullName(hit.line.length <= 40 ? hit.line : hit.text);
    if (!find) await win.runPs(`${INPUT_CS}\n${SHOT_CS}\n${HITS(front.hwnd, hit.x, hit.y)}\n[ScorpionInput]::Click(${hit.x}, ${hit.y}, ${button === 'right' ? '$true' : '$false'}, ${double ? '$true' : '$false'})`, { timeout: 20000 });
    return { front, clicked: `the words "${hit.text}"`, at: { x: hit.x, y: hit.y } };
  }
  if (out.startsWith('MANY\t')) throw new Error(`Several controls match "${name}": ${out.slice(5)}. Use the exact name.`);
  if (out.startsWith('RISK\t')) throw needsFullName(out.slice(5));
  const [, x, y, ...rest] = out.split('\t');
  return { front, clicked: rest.join(' '), at: x && y ? { x: Number(x), y: Number(y) } : null };
}

export async function typeText(text, { window: target } = {}) {
  const s = String(text ?? '');
  if (!s) throw new Error('Nothing to type.');
  if (s.length > 2000) throw new Error('That is too much to type at once (2000 characters at most).');
  const front = await frontApp(target);
  if (MAC) { await macScreen.type(s, front); return { front, count: s.length }; }
  const b64 = Buffer.from(s, 'utf8').toString('base64');
  await win.runPs(`${INPUT_CS}
${STAY(front)}
$f = [Windows.Automation.AutomationElement]::FocusedElement
$CT = [Windows.Automation.ControlType]
# The keyboard is on a button, a tab or a list: letters would go nowhere, or press shortcuts. The window's text field is used, when it has just one.
# (An older app's controls are only told apart by the class of their window.)
function Kind($e) { $c = $e.Current; $ty = $c.ControlType.ProgrammaticName.Replace('ControlType.', ''); if ($ty -eq 'Pane') { $ty = switch -Regex ([string]$c.ClassName) { '\\bbutton\\b' { 'Button' } '\\bedit\\b|richedit' { 'Edit' } default { 'Pane' } } }; $ty }
if ($f -ne $null -and @('Button', 'SplitButton', 'MenuItem', 'TabItem', 'Hyperlink', 'CheckBox', 'RadioButton') -contains (Kind $f)) {
  $c = New-Object Windows.Automation.OrCondition(,[Windows.Automation.Condition[]]@($CT::Edit, $CT::Document, $CT::Pane | ForEach-Object { New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, $_) }))
  $fields = @([Windows.Automation.AutomationElement]::FromHandle([ScorpionInput]::GetForegroundWindow()).FindAll([Windows.Automation.TreeScope]::Descendants, $c) | Where-Object { @('Edit', 'Document') -contains (Kind $_) -and -not $_.Current.IsOffscreen -and $_.Current.IsEnabled -and -not $_.Current.IsPassword -and -not [ScorpionInput]::IsPassword($_.Current.NativeWindowHandle) })
  if ($fields.Count -ne 1) { throw 'No text field is active. Click the field first (screen_click with its name), then type.' }
  try { $fields[0].SetFocus() } catch { $r = $fields[0].Current.BoundingRectangle; [ScorpionInput]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2), $false, $false) }
  Start-Sleep -Milliseconds 150; $f = [Windows.Automation.AutomationElement]::FocusedElement
}
if ($f -ne $null -and ($f.Current.IsPassword -or ($f.Current.ClassName -match '\\bedit\\b' -and [ScorpionInput]::IsPassword($f.Current.NativeWindowHandle)))) { throw 'The field in front is a password field: I never type into those.' }
$t = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(${q(b64)}))
foreach ($c in $t.ToCharArray()) {
  if ($c -eq [char]10) { [ScorpionInput]::Key(13, $false); [ScorpionInput]::Key(13, $true) }
  elseif ($c -eq [char]13) { continue }
  elseif ($c -eq [char]9) { [ScorpionInput]::Key(9, $false); [ScorpionInput]::Key(9, $true) }
  else { [ScorpionInput]::Uni($c, $false); [ScorpionInput]::Uni($c, $true) }
  Start-Sleep -Milliseconds 4
}`, { timeout: 60000 });
  return { front, count: s.length };
}

export async function pressKeys(combo, { window: target } = {}) {
  // The app switcher would land on whatever was used last, often Scorpion or another assistant: the app used before is brought up instead.
  if (/^\s*(alt|cmd|command)\s*\+\s*tab\s*$/i.test(String(combo))) return { front: await previousWindow(), label: MAC ? 'Cmd+Tab' : 'Alt+Tab' };
  if (MAC) { const k = macScreen.parseMacKeys(combo); const at = await frontApp(target); await macScreen.press(k, at); return { front: at, label: k.label }; }
  const { mods, key, label } = parseKeys(combo);
  const front = await frontApp(target);
  const steps = [...mods.map((m) => `[ScorpionInput]::Key(${m}, $false)`), `[ScorpionInput]::Key(${key}, $false)`, `[ScorpionInput]::Key(${key}, $true)`, ...[...mods].reverse().map((m) => `[ScorpionInput]::Key(${m}, $true)`)];
  await win.runPs(`${INPUT_CS}\n${STAY(front)}\n${steps.join('; Start-Sleep -Milliseconds 15; ')}`, { timeout: 20000 });
  return { front, label };
}
