// Counts and measures the files in one of your folders, at once and without the model (Scorpion Voice: shared/local-ask.js, and the
// count_files tool). Only names, sizes and dates are looked at: no file is opened, so nothing kept online (OneDrive, iCloud) is downloaded.
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';

const EXT = {
  pictures: 'jpg jpeg jpe jfif png gif webp bmp tif tiff heic heif avif svg ico raw dng cr2 cr3 nef arw orf rw2 raf psd',
  videos: 'mp4 mov mkv avi wmv webm m4v mpg mpeg 3gp flv mts m2ts',
  music: 'mp3 wav flac m4a aac ogg opus wma aiff aif',
  documents: 'pdf doc docx odt rtf txt md pages xls xlsx ods csv numbers ppt pptx odp key epub',
  pdfs: 'pdf', spreadsheets: 'xls xlsx xlsm ods csv numbers', archives: 'zip rar 7z tar gz tgz bz2 xz',
};
export const KIND_NAMES = [...Object.keys(EXT), 'files', 'folders'];
export const FOLDER_NAMES = ['pictures', 'videos', 'music', 'documents', 'downloads', 'desktop', 'computer'];
const ONE = { pictures: 'picture', videos: 'video', music: 'song', documents: 'document', pdfs: 'PDF', spreadsheets: 'spreadsheet', archives: 'zip file', files: 'file', folders: 'folder' };
const NOISE = ['desktop.ini', 'thumbs.db', 'icon\r'];
const SKIP = ['node_modules', 'appdata', '$recycle.bin', 'library', 'application data', 'local settings']; // programs' own files: only skipped when looking through everything

// Looks through a folder and everything under it. Links are not followed. sizes: also each file's size and date.
// It uses nothing from outside itself but its arguments: its text runs in a thread of its own (below).
function look({ root, kind, exts, sizes, everything, ms, noise, skip }, fs, path) {
  const until = Date.now() + ms;
  const wanted = exts && new Set(exts), noisy = new Set(noise), skipped = new Set(skip);
  const out = { count: 0, folders: 0, bytes: 0, biggest: [], newest: [], partial: false, unread: 0 };
  const keep = (list, f, by) => { if (list.length > 2 && list[2][by] >= f[by]) return; list.push(f); list.sort((a, b) => b[by] - a[by]); if (list.length > 3) list.pop(); };
  const dirs = [root];
  while (dirs.length) {
    if (Date.now() > until) { out.partial = true; break; }
    const dir = dirs.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { if (dir === root) throw err; out.unread++; continue; }
    for (const e of entries) {
      const low = e.name.toLowerCase();
      if (low.startsWith('.') || noisy.has(low)) continue;
      if (e.isDirectory()) { if (everything && skipped.has(low)) continue; out.folders++; dirs.push(path.join(dir, e.name)); continue; }
      if (!e.isFile() || (wanted && !wanted.has(path.extname(low).slice(1)))) continue;
      out.count++;
      if (!sizes) continue;
      if (Date.now() > until) { out.partial = true; return out; }
      let st;
      try { st = fs.lstatSync(path.join(dir, e.name)); } catch { continue; }
      out.bytes += st.size;
      keep(out.biggest, { name: e.name, size: st.size }, 'size');
      keep(out.newest, { name: e.name, at: st.mtimeMs }, 'at');
    }
  }
  return out;
}
const THREAD = `const { parentPort, workerData } = require('node:worker_threads');
parentPort.postMessage((${look.toString()})(workerData, require('node:fs'), require('node:path')));`;

// In a thread of its own: the app never waits for it, and it never waits behind the AI model being read from the disk (they would share
// Node's few file threads, which made the first count after a start take seconds).
export function scan(root, { kind = 'files', sizes = false, everything = false, ms = 20000 } = {}) {
  const ask = { root, kind, exts: EXT[kind]?.split(' ') || null, sizes, everything, ms, noise: NOISE, skip: SKIP };
  return new Promise((resolve, reject) => {
    const w = new Worker(THREAD, { eval: true, workerData: ask });
    w.once('message', resolve);
    w.once('error', reject);
    w.once('exit', () => reject(new Error('The count stopped early.'))); // after an answer this changes nothing
  });
}

export function sizeText(n) {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < 4) { n /= 1024; i++; }
  return `${i > 2 && n < 100 ? Math.round(n * 10) / 10 : Math.round(n)} ${units[i]}`;
}
const num = (n) => n.toLocaleString('en-US');
const many = (n, kind) => `${num(n)} ${n === 1 ? ONE[kind] : kind === 'music' ? 'songs' : `${ONE[kind]}s`}`;

// folderOf(name): the real place of "pictures", ... ("computer": the home folder). open(path): shows it. -> one sentence to say.
export async function answerLocal({ what, kind = 'files', folder } = {}, { folderOf, open, ms } = {}) {
  if (!['count', 'size', 'biggest', 'newest', 'free', 'open'].includes(what)) throw new Error('what must be count, size, biggest, newest or free.');
  if (what === 'free') {
    const s = fs.statfsSync(folderOf('computer'));
    const free = s.bavail * s.bsize, all = s.blocks * s.bsize;
    return `You have ${sizeText(free)} free of ${sizeText(all)}. The disk is ${Math.round((1 - free / all) * 100)} percent full.`;
  }
  if (!FOLDER_NAMES.includes(folder)) throw new Error(`folder must be one of: ${FOLDER_NAMES.join(', ')}.`);
  if (!KIND_NAMES.includes(kind)) throw new Error(`kind must be one of: ${KIND_NAMES.join(', ')}.`);
  const root = folderOf(folder);
  const everything = folder === 'computer';
  const where = everything ? 'your personal folders' : `your ${folder[0].toUpperCase()}${folder.slice(1)}${folder === 'desktop' ? '' : ' folder'}`;
  if (what === 'open') { await open(root); return `Opening ${where}.`; }
  let r;
  try { r = await scan(root, { kind: kind === 'folders' ? 'files' : kind, sizes: what !== 'count', everything, ...(ms ? { ms } : {}) }); } catch { throw new Error(`I couldn't look in ${where}.`); }
  const least = r.partial ? 'at least ' : '';
  const more = r.partial ? ' There is a lot in there, so I stopped before the end.' : r.unread ? ` I couldn't look inside ${many(r.unread, 'folders')}.` : '';
  if (what === 'count') return `You have ${least}${many(kind === 'folders' ? r.folders : r.count, kind)} in ${where}.${more}`;
  if (what === 'size') return `${where[0].toUpperCase()}${where.slice(1)} ${everything ? 'take' : 'takes'} up ${least}${sizeText(r.bytes)}, with ${many(r.count, 'files')}.${more}`;
  if (!r.count) return `I found no ${kind === 'music' ? 'songs' : `${ONE[kind]}s`} in ${where}.${more}`;
  if (what === 'biggest') return `The biggest ${ONE[kind]} in ${where} is ${r.biggest[0].name}, ${sizeText(r.biggest[0].size)}.${more}`;
  return `The newest ${ONE[kind]} in ${where} is ${r.newest[0].name}, from ${new Date(r.newest[0].at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.${more}`;
}
