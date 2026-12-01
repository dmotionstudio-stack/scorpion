// The size of Scorpion's screens (Settings → Look → Interface size): a zoom of the whole window, so menus, buttons and
// pictures grow, not only the text. "Automatic" fits the screen on Scorpion OS, where a sharp, big screen would otherwise
// show tiny controls at 100%; on Windows and macOS the system's own scaling already does that, so Automatic stays 100%.
export const UI_SCALES = [1, 1.25, 1.5, 1.75, 2, 2.5];
const BIG_TEXT = 1.25; // Accessibility → Bigger text, on top of the interface size

// The size that suits a screen this many pixels wide (the compositor's own scale already taken out).
export function autoUiScale(widthPx) {
  const w = Number(widthPx) || 0;
  if (w >= 3000) return 2; // 4K
  if (w >= 2400) return 1.75; // 1440p
  if (w >= 1800) return 1.5; // 1080p
  return 1;
}

// The zoom factor for Scorpion's window.
export function uiZoom({ uiScale = 'auto', platform = process.platform, widthPx = 0, bigText = false } = {}) {
  const chosen = Number(uiScale);
  let z = 1;
  if (uiScale !== 'auto' && UI_SCALES.includes(chosen)) z = chosen;
  else if (platform === 'linux') z = autoUiScale(widthPx);
  return z * (bigText ? BIG_TEXT : 1);
}
