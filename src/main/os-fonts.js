// Scorpion OS: the chosen fonts for the whole session. A fontconfig file of the
// person's own makes them what "sans-serif" and "Scorpion Title" (the window
// title bars, labwc's rc.xml) mean, and apps are told the reading font.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { cleanFonts } from '../renderer/fonts-core.js';

export function fontconfigXml(fonts) {
  const { title, body } = cleanFonts(fonts);
  const alias = (family, font) => `  <alias binding="strong"><family>${family}</family><prefer><family>${font}</family></prefer></alias>\n`;
  return `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<!-- Written by Scorpion (Settings, Fonts). -->\n<fontconfig>\n${alias('sans-serif', body)}${alias('system-ui', body)}${alias('Scorpion Title', title)}</fontconfig>\n`;
}

export function applyOsFonts(fonts, { home = os.homedir(), run = execFile, stillness = false } = {}) {
  const dir = path.join(home, '.config', 'fontconfig', 'conf.d');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '50-scorpion.conf'), fontconfigXml(fonts));
  const { body } = cleanFonts(fonts);
  for (const [key, value] of [['font-name', `${body} 11`], ['document-font-name', `${body} 11`], ['enable-animations', String(!stillness)]]) {
    run('gsettings', ['set', 'org.gnome.desktop.interface', key, value], () => {}); // no gsettings: the file above still counts
  }
}
