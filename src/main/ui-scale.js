// The size of Scorpion's screens (Settings → Look → Interface size): a zoom of the whole window, so menus, buttons and
// pictures grow, not only the text. "Automatic" fits the screen on Scorpion OS, where a sharp, big screen would otherwise
// show tiny controls at 100%; on Windows and macOS the system's own scaling already does that, so Automatic stays 100%.
export const UI_SCALES = [1, 1.25, 1.5, 1.75, 2, 2.5];
const BIG_TEXT = 1.25; // Accessibility → Bigger text, on top of the interface size

// The size that suits a screen this many pixels wide (the compositor's own scale already taken out).
// A wide but short screen gets a smaller size, so that at least MIN_HEIGHT of the screens' own pixels stay.
const MIN_HEIGHT = 700;
export function autoUiScale(widthPx, heightPx = 0) {
  const w = Number(widthPx) || 0;
  const h = Number(heightPx) || 0;
  const byWidth = w >= 3000 ? 2 : w >= 2400 ? 1.75 : w >= 1800 ? 1.5 : 1; // 4K, 1440p, 1080p
  if (!h) return byWidth;
  return Math.max(...UI_SCALES.filter((s) => s <= byWidth && (s === 1 || h / s >= MIN_HEIGHT)));
}

// The zoom factor for Scorpion's window.
export function uiZoom({ uiScale = 'auto', platform = process.platform, widthPx = 0, heightPx = 0, bigText = false } = {}) {
  const chosen = Number(uiScale);
  let z = 1;
  if (uiScale !== 'auto' && UI_SCALES.includes(chosen)) z = chosen;
  else if (platform === 'linux') z = autoUiScale(widthPx, heightPx);
  return z * (bigText ? BIG_TEXT : 1);
}
