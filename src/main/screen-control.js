// Scorpion Voice takes the screen: read what is in front, click a control by its name, type, press shortcuts (Windows and Mac).
// On a Mac: mac-screen.js. On Windows it goes through Windows' own UI Automation (the names and kinds of the controls an app shows: what a screen reader sees) and SendInput,
// from PowerShell, with every value passed as a quoted literal or base64, never pasted into a command.
// Safety: it never types into a password field, never into Scorpion itself (the orb is often the window in front), and what could lose
// work or send something (Delete, Send, Pay, Alt+F4, ...) is marked 'always' so it needs its own clear yes (agent.js).
import * as win from './windows-control.js';
import * as macControl from './mac-control.js';
import * as macScreen from './mac-screen.js';

const MAC = process.platform === 'darwin';
const os = MAC ? macControl : win; // the open windows and bringing one forward
export const supported = process.platform === 'win32' || MAC;

// ---------- what needs its own yes (pure: tested on any system) ----------

// A control whose name says it deletes, sends, pays, signs out or turns something off.
const RISKY_CONTROL = /\b(delete|remove|erase|discard|uninstall|format|reset|wipe|empty|clear all|send|submit|post|publish|pay|buy|purchase|order|checkout|check out|donate|transfer|confirm|sign out|log ?out|shut ?down|power off|restart|reboot|sleep|hibernate|don'?t save|close without|quit|exit|terminate|kill|disable|turn off|deactivate|unsubscribe|cancel subscription|install|run as)\b/i;
// ...or closes an app ("Close Calculator": it may hold work; a bare "Close" is just a dialog's button).
export const clickRisk = (name) => RISKY_CONTROL.test(String(name || '')) || /^close\s+\S+/i.test(String(name || '').trim());

const MODS = { ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, win: 0x5b, windows: 0x5b, cmd: 0x5b, super: 0x5b };
const NAMED = {
  enter: 0x0d, return: 0x0d, tab: 0x09, esc: 0x1b, escape: 0x1b, space: 0x20, backspace: 0x08, delete: 0x2e, del: 0x2e, insert: 0x2d,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22, pgup: 0x21, pgdn: 0x22,
  plus: 0xbb, minus: 0xbd, comma: 0xbc, period: 0xbe, slash: 0xbf, printscreen: 0x2c,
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
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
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
`;

const UI_TYPES = '$UI = @([Windows.Automation.ControlType]::Button, [Windows.Automation.ControlType]::SplitButton, [Windows.Automation.ControlType]::Edit, [Windows.Automation.ControlType]::CheckBox, [Windows.Automation.ControlType]::RadioButton, [Windows.Automation.ControlType]::ComboBox, [Windows.Automation.ControlType]::MenuItem, [Windows.Automation.ControlType]::TabItem, [Windows.Automation.ControlType]::Hyperlink, [Windows.Automation.ControlType]::ListItem)';

const CONTROLS_PS = `${UI_TYPES}
$conds = @(); foreach ($t in $UI) { $conds += New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, $t) }
$conds += New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::IsKeyboardFocusableProperty, $true)
$root = [Windows.Automation.AutomationElement]::FromHandle([ScorpionInput]::GetForegroundWindow())
$all = $root.FindAll([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.OrCondition(,[Windows.Automation.Condition[]]$conds)))
$list = New-Object System.Collections.ArrayList
foreach ($e in $all) { try { $c = $e.Current; if ($c.IsOffscreen -or $c.IsPassword) { continue }; $n = [string]$c.Name; if (-not $n -and $c.ControlType.ProgrammaticName -ne 'ControlType.Edit') { continue }; [void]$list.Add([pscustomobject]@{ el = $e; type = $c.ControlType.ProgrammaticName.Replace('ControlType.', ''); name = $n.Trim() }) } catch {} ; if ($list.Count -ge 250) { break } }`;

// What the app in front shows: one line per control ("Button | Save").
export async function readScreen() {
  if (MAC) return macScreen.read();
  const out = await win.runPs(`${INPUT_CS}
$root0 = [Windows.Automation.AutomationElement]::FromHandle([ScorpionInput]::GetForegroundWindow())
'WINDOW\t' + $root0.Current.Name
${CONTROLS_PS}
foreach ($x in ($list | Select-Object -First 120)) { $x.type + "\`t" + $(if ($x.name.Length -gt 70) { $x.name.Substring(0, 70) } else { $x.name }) }`, { timeout: 30000 });
  const lines = out.split(/\r?\n/).filter(Boolean);
  const title = (lines.shift() || '').replace(/^WINDOW\t/, '');
  const rows = lines.map((l) => l.split('\t')).map(([type, name]) => `${type} | ${name || '(unnamed)'}`);
  return { title, rows };
}

// Never act on Scorpion Voice itself, or on nothing: the window in front must be another app (or the one asked for). It is only brought to
// the front when it is not already there (that takes about a second and a half).
async function frontApp(target) {
  let wins = await os.listWindows();
  let front = wins.find((w) => w.active);
  const isTarget = (f) => Boolean(f) && os.matchByName(target, wins, (w) => `${w.title} ${w.process}`).best?.hwnd === f.hwnd;
  if (target && !isTarget(front)) {
    await os.windowAction(String(target).slice(0, 80), 'focus'); // says which windows are open when none matches
    await new Promise((r) => setTimeout(r, 250));
    wins = await os.listWindows();
    front = wins.find((w) => w.active);
    if (!isTarget(front)) throw new Error(`I could not bring "${target}" to the front, so I did nothing. The app in front is ${front?.title || 'unknown'}.`);
  }
  if (!front) throw new Error('No app is in front. Say which app, for example "in Notepad".');
  if (front.pid === process.pid || /^scorpion voice$/i.test(front.process)) throw new Error('Scorpion is in front, not another app. Say which app to use, for example "in Notepad".');
  return front;
}

export async function clickControl(name, { window: target, button = 'left', double = false } = {}) {
  const front = await frontApp(target);
  if (MAC) return { front, clicked: await macScreen.click(name, front, { button, double }) };
  const out = await win.runPs(`${INPUT_CS}
${CONTROLS_PS}
$want = ${q(String(name).trim().toLowerCase())}
$exact = @($list | Where-Object { $_.name.ToLower() -eq $want })
$part = @($list | Where-Object { $_.name.ToLower().Contains($want) })
$pick = if ($exact.Count -ge 1) { $exact } else { $part }
if ($pick.Count -eq 0) { 'NONE' }
elseif ($pick.Count -gt 1 -and $exact.Count -ne 1) { 'MANY\t' + (($pick | Select-Object -First 8 | ForEach-Object { $_.type + ' | ' + $_.name }) -join '; ') }
else {
  $e = $pick[0].el
  $right = ${button === 'right' ? '$true' : '$false'}; $dbl = ${double ? '$true' : '$false'}
  $done = $false
  if (-not $right -and -not $dbl) { try { $p = $e.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern); $p.Invoke(); $done = $true } catch {} }
  if (-not $done -and -not $right -and -not $dbl) { try { $p = $e.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern); $p.Select(); $done = $true } catch {} }
  if (-not $done) { $r = $e.Current.BoundingRectangle; [ScorpionInput]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2), $right, $dbl) }
  'OK\t' + $pick[0].type + ' | ' + $pick[0].name
}`, { timeout: 30000 });
  if (out === 'NONE') throw new Error(`I don't see a control called "${name}" in ${front.title}. Use screen_read to see what is there.`);
  if (out.startsWith('MANY\t')) throw new Error(`Several controls match "${name}": ${out.slice(5)}. Use the exact name.`);
  return { front, clicked: out.replace(/^OK\t/, '') };
}

export async function typeText(text, { window: target } = {}) {
  const s = String(text ?? '');
  if (!s) throw new Error('Nothing to type.');
  if (s.length > 2000) throw new Error('That is too much to type at once (2000 characters at most).');
  const front = await frontApp(target);
  if (MAC) { await macScreen.type(s, front); return { front, count: s.length }; }
  const b64 = Buffer.from(s, 'utf8').toString('base64');
  await win.runPs(`${INPUT_CS}
$f = [Windows.Automation.AutomationElement]::FocusedElement
if ($f -ne $null -and $f.Current.IsPassword) { throw 'The field in front is a password field: I never type into those.' }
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
  if (MAC) { const k = macScreen.parseMacKeys(combo); const at = await frontApp(target); await macScreen.press(k, at); return { front: at, label: k.label }; }
  const { mods, key, label } = parseKeys(combo);
  const front = await frontApp(target);
  const steps = [...mods.map((m) => `[ScorpionInput]::Key(${m}, $false)`), `[ScorpionInput]::Key(${key}, $false)`, `[ScorpionInput]::Key(${key}, $true)`, ...[...mods].reverse().map((m) => `[ScorpionInput]::Key(${m}, $true)`)];
  await win.runPs(`${INPUT_CS}\n${steps.join('; Start-Sleep -Milliseconds 15; ')}`, { timeout: 20000 });
  return { front, label };
}
