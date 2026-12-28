// The words on the screen (Windows): a picture of a window is taken in memory, never saved, and read by the text recognition that comes with
// Windows (Windows.Media.Ocr: offline, nothing to download). It is what lets Scorpion read an app that names none of its controls (many games,
// Electron and drawing apps), say what is on the desktop, and click on a word it can see. screen-control.js uses it.
// A window is asked to draw itself (PrintWindow), so it can be read while Scorpion or another app covers it, and nothing has to change places.
import * as win from './windows-control.js';

const SHOT_CS = `
Add-Type -AssemblyName System.Drawing, System.Runtime.WindowsRuntime
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.IO; using System.Runtime.InteropServices;
public static class ScorpionShot {
  public struct RECT { public int L, T, R, B; }
  public struct PT { public int X, Y; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  public static void Aware() { try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } }
  public static int X, Y; public static double Scale = 1;
  // Is the window that would get a click at this spot the one meant? (Its own menus and dialogs count.)
  public static bool Hits(IntPtr h, int x, int y) {
    PT p; p.X = x; p.Y = y; IntPtr at = WindowFromPoint(p);
    return GetAncestor(at, 2) == h || GetAncestor(at, 3) == GetAncestor(h, 3);
  }
  static bool Blank(Bitmap b) {
    int first = b.GetPixel(b.Width / 2, b.Height / 2).ToArgb();
    for (int i = 1; i < 24; i++) for (int j = 1; j < 24; j++) if (b.GetPixel(b.Width * i / 24, b.Height * j / 24).ToArgb() != first) return false;
    return true;
  }
  // live: as it is on the screen right now, for a click. (An older app that Windows enlarges draws itself at another size when it is asked to.)
  public static MemoryStream Take(IntPtr h, int max, bool live) {
    IntPtr top = GetLastActivePopup(h); if (top != IntPtr.Zero && IsWindowVisible(top)) h = top; // the dialog the app has open is what counts
    RECT r; if (!GetWindowRect(h, out r)) return null;
    int w = r.R - r.L, t = r.B - r.T; if (w < 8 || t < 8) return null;
    X = r.L; Y = r.T;
    using (var b = new Bitmap(w, t, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(b)) {
        if (live) g.CopyFromScreen(r.L, r.T, 0, 0, b.Size);
        else { IntPtr dc = g.GetHdc(); PrintWindow(h, dc, 2); g.ReleaseHdc(dc); } // 2: with what the graphics card draws
      }
      if (Blank(b) && GetForegroundWindow() == h) using (var g = Graphics.FromImage(b)) g.CopyFromScreen(r.L, r.T, 0, 0, b.Size);
      // Small text is read much better at twice its size.
      Scale = (w * 2 <= max && t * 2 <= max && (long)w * t < 4500000) ? 2 : Math.Min(1.0, (double)max / Math.Max(w, t));
      var s = new MemoryStream();
      using (var big = new Bitmap(Math.Max(1, (int)(w * Scale)), Math.Max(1, (int)(t * Scale)), PixelFormat.Format32bppRgb)) {
        using (var g = Graphics.FromImage(big)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(b, 0, 0, big.Width, big.Height); }
        big.Save(s, ImageFormat.Bmp);
      }
      s.Position = 0; return s;
    }
  }
}
'@
[ScorpionShot]::Aware()
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$asTask = @([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); $t.Result }
$ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
function Read-Words($h, $live = $false) {
  if ($ocr -eq $null) { return }
  $s = [ScorpionShot]::Take($h, [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension, $live); if ($s -eq $null) { return }
  Read-Stream $s
}
function Read-Stream($s) {
  $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync([System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($s))) ([Windows.Graphics.Imaging.BitmapDecoder])
  $pic = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $k = [ScorpionShot]::Scale
  foreach ($line in (Wait-Op ($ocr.RecognizeAsync($pic)) ([Windows.Media.Ocr.OcrResult])).Lines) {
    'L\t' + ((@($line.Words) | ForEach-Object { $b = $_.BoundingRect; [string][int]([ScorpionShot]::X + $b.X / $k) + ' ' + [int]([ScorpionShot]::Y + $b.Y / $k) + ' ' + [int]($b.Width / $k) + ' ' + [int]($b.Height / $k) + ' ' + $_.Text }) -join '\t')
  }
}
`;
const handle = (hwnd) => `([IntPtr][long]${win.psQuote(String(hwnd).replace(/[^0-9]/g, ''))})`;

// "L<tab>x y w h word<tab>…" -> [{ text, words: [{ text, x, y, w, h }] }]
export function parseLines(out) {
  return String(out || '').split(/\r?\n/).filter((l) => l.startsWith('L\t')).map((l) => {
    const words = l.slice(2).split('\t').map((p) => /^(-?\d+) (-?\d+) (\d+) (\d+) (.+)$/.exec(p)).filter(Boolean).map((m) => ({ text: m[5], x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
    return { text: words.map((w) => w.text).join(' '), words };
  }).filter((l) => l.words.length);
}

const plain = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Where words that were asked for are: { hit: { text, line, x, y } }, { many: [lines] } or {}. A line that is exactly that wins over the same
// words inside a longer one, and only whole words count ("save" is not "saved").
export function pickText(lines, wanted) {
  const want = plain(wanted);
  if (!want) return {};
  const n = want.split(' ').length;
  const found = [];
  for (const line of lines) {
    for (let i = 0; i < line.words.length; i++) {
      for (let k = 1; k <= n && i + k <= line.words.length; k++) {
        const run = line.words.slice(i, i + k);
        if (plain(run.map((w) => w.text).join(' ')) !== want) continue;
        const l = Math.min(...run.map((w) => w.x)), r = Math.max(...run.map((w) => w.x + w.w)), t = Math.min(...run.map((w) => w.y)), b = Math.max(...run.map((w) => w.y + w.h));
        found.push({ text: run.map((w) => w.text).join(' '), line: line.text, whole: plain(line.text) === want, x: Math.round((l + r) / 2), y: Math.round((t + b) / 2) });
        break;
      }
    }
  }
  const whole = found.filter((f) => f.whole);
  const best = whole.length ? whole : found;
  if (best.length === 1) return { hit: best[0] };
  return best.length ? { many: best.map((f) => f.line) } : {};
}

// live: the window is in front and its words are about to be clicked.
// kept: in the PowerShell that stays open, for a look before and after each step (about half a second instead of three).
export async function windowLines(hwnd, { live = false, kept = false } = {}) {
  return parseLines(await (kept ? win.runPsKept : win.runPs)(`${SHOT_CS}\nRead-Words ${handle(hwnd)} ${live ? '$true' : '$false'}`, { timeout: 30000 }));
}

// The words in a picture: a file's path, or a small picture in memory (a Buffer: sent through the PowerShell that stays open).
export async function pictureLines(pic) {
  const bytes = Buffer.isBuffer(pic) ? `[Convert]::FromBase64String('${pic.toString('base64')}')` : `[IO.File]::ReadAllBytes(${win.psQuote(pic)})`;
  return parseLines(await (Buffer.isBuffer(pic) ? win.runPsKept : win.runPs)(`${SHOT_CS}\n[ScorpionShot]::X = 0; [ScorpionShot]::Y = 0; [ScorpionShot]::Scale = 1; $s = New-Object IO.MemoryStream(,${bytes}); if ($ocr -ne $null) { Read-Stream $s }`, { timeout: 30000 }));
}
// What a window looks like, as a PNG in memory (vision.js looks at it). Like the words, it never touches the disk.
export async function windowPicture(hwnd) {
  const out = await win.runPs(`${SHOT_CS}\n$s = [ScorpionShot]::Take(${handle(hwnd)}, 1600, $false); if ($s -eq $null) { throw 'That window cannot be captured.' }; $i = [Drawing.Image]::FromStream($s); $m = New-Object IO.MemoryStream; $i.Save($m, [Drawing.Imaging.ImageFormat]::Png); [Convert]::ToBase64String($m.ToArray())`, { timeout: 30000 });
  return Buffer.from(out.trim(), 'base64');
}

// Several windows and the names of the desktop's icons (unless they are hidden), in one go: { windows: Map(hwnd -> lines), icons: [names] }.
export async function desktopLines(hwnds) {
  const out = await win.runPs(`${SHOT_CS}
${hwnds.map((h) => `'W\t${String(h).replace(/[^0-9]/g, '')}'; try { Read-Words ${handle(h)} } catch {}`).join('\n')}
if ((Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' -ErrorAction SilentlyContinue).HideIcons -ne 1) {
  foreach ($d in [Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('CommonDesktopDirectory')) { Get-ChildItem -LiteralPath $d -ErrorAction SilentlyContinue | ForEach-Object { 'I\t' + $(if ($_.Extension -match '^\\.(lnk|url)$') { $_.BaseName } else { $_.Name }) } }
}`, { timeout: 45000 });
  const windows = new Map(), icons = [];
  let at = null;
  for (const l of out.split(/\r?\n/)) {
    if (l.startsWith('W\t')) windows.set(at = l.slice(2).trim(), []);
    else if (l.startsWith('I\t')) icons.push(l.slice(2).trim());
    else if (at && l.startsWith('L\t')) windows.get(at).push(...parseLines(l));
  }
  return { windows, icons };
}

// A click at a spot, only if the window meant is what is really there (never on something that covers it).
export const HITS = (hwnd, x, y) => `if (-not [ScorpionShot]::Hits(${handle(hwnd)}, ${Number(x)}, ${Number(y)})) { throw 'Something covers that spot, so I did not click.' }`;
export { SHOT_CS };
