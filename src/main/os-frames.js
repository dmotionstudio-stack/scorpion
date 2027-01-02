// Scorpion OS: window frames that follow the theme and high contrast. The
// person's own copy of the labwc theme (in ~/.local/share/themes) takes the
// place of the image's one, and labwc is told to read it again (SIGHUP).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ARMORED, frameColors, frameFiles, themerc } from '../renderer/frames-core.js';

const THEMES_CSS = new URL('../renderer/themes.css', import.meta.url);

export function applyOsFrames(settings, { home = os.homedir(), run = execFile, css = fs.readFileSync(THEMES_CSS, 'utf8') } = {}) {
  const options = { contrast: settings?.access?.contrast === true };
  const colors = frameColors(css, settings?.theme, options);
  const dir = path.join(home, '.local', 'share', 'themes', 'Scorpion', 'openbox-3');
  let now = null;
  try { now = fs.readFileSync(path.join(dir, 'themerc'), 'utf8'); } catch { /* none of their own yet */ }
  // The image's own theme is the armored one: nothing to write until it differs.
  if (now === themerc(colors, options) || (now === null && colors === ARMORED)) return false;
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(frameFiles(colors, options))) fs.writeFileSync(path.join(dir, name), text);
  run('pkill', ['-HUP', '-x', 'labwc'], () => {});
  return true;
}
