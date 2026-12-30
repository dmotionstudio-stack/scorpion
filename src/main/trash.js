// The Recycle Bin on Linux (~/.local/share/Trash): what was put in it goes back where it came from, or is removed for good.
// `files` holds what was thrown away; `info/<name>.trashinfo` says where each one was.
import fs from 'node:fs';
import path from 'node:path';

const infoOf = (files, name) => path.join(path.dirname(files), 'info', `${name}.trashinfo`);
const taken = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };

// A free name where it came from: something new there is never written over.
function free(p) {
  if (!taken(p)) return p;
  const { dir, name, ext } = path.parse(p);
  for (let n = 1; ; n++) {
    const next = path.join(dir, `${name} (restored${n > 1 ? ` ${n}` : ''})${ext}`);
    if (!taken(next)) return next;
  }
}

export function restoreFromTrash(files, items) {
  const back = [];
  for (const item of items || []) {
    if (path.resolve(path.dirname(item)) !== path.resolve(files)) throw new Error('Only what is in the Recycle Bin itself can be restored.');
    const name = path.basename(item);
    let from = '';
    try { from = decodeURIComponent(/^Path=(.*)$/m.exec(fs.readFileSync(infoOf(files, name), 'utf8'))?.[1].trim() || ''); } catch { /* no note of it */ }
    if (!path.isAbsolute(from)) throw new Error(`Where ${name} came from is not known. Copy it out instead.`);
    fs.mkdirSync(path.dirname(from), { recursive: true });
    const to = free(from);
    fs.renameSync(item, to);
    fs.rmSync(infoOf(files, name), { force: true });
    back.push(to);
  }
  return back;
}

export function emptyTrash(files) {
  for (const dir of [files, path.join(path.dirname(files), 'info')]) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  }
  return true;
}
