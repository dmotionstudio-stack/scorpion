// Files and folders by a part of their name, for the start menu's search: nearest to the home folder first, and only for a moment,
// so a large disk never holds it up. Hidden ones and the folders programs keep for themselves are left out.
import fs from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['node_modules', '__pycache__', 'AppData', 'snap']);

export async function findNames(home, query, { limit = 8, ms = 1500 } = {}) {
  const q = String(query || '').trim().toLocaleLowerCase();
  if (q.length < 2) return [];
  const until = Date.now() + ms;
  const found = [];
  const queue = [home];
  while (queue.length && found.length < limit && Date.now() < until) {
    const dir = queue.shift();
    const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.name.toLocaleLowerCase().includes(q)) found.push({ name: e.name, path: full, dir: e.isDirectory() });
      if (e.isDirectory()) queue.push(full); // a link is not followed
    }
  }
  return found.slice(0, limit);
}
