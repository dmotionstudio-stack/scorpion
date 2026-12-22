import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLocalAsk } from '../src/shared/local-ask.js';
import { scan, answerLocal, sizeText, FOLDER_NAMES } from '../src/main/local-files.js';

test('questions about your own files are understood without the model', () => {
  const is = (q, what, kind, folder) => { const a = parseLocalAsk(q); assert.ok(a, q); assert.deepEqual([a.what, a.kind, a.folder], [what, kind, folder], q); };
  for (const q of ['How many pictures do I have in my pictures folder?', 'count all my pictures in my pictures folder', 'Scorpion, can you count my photos please', 'how many photos do I have', 'how many images are there in the pictures folder', 'How many pictures are in my pictures folder']) is(q, 'count', 'pictures', 'pictures');
  is('how many PDFs are in my downloads', 'count', 'pdfs', 'downloads');
  is('how many files do I have on my desktop', 'count', 'files', 'desktop');
  is('how many folders are there in my documents folder', 'count', 'folders', 'documents');
  is('how many pictures do I have on this computer', 'count', 'pictures', 'computer');
  is('how many pictures in my pictures folder do I have', 'count', 'pictures', 'pictures');
  is('how big is my downloads folder', 'size', 'files', 'downloads');
  is('how much space do my pictures take up', 'size', 'files', 'pictures');
  is("what's the biggest file in my downloads folder", 'biggest', 'files', 'downloads');
  is('what is the newest picture in my pictures', 'newest', 'pictures', 'pictures');
  is('how much space do I have left', 'free');
  is('how much disk space is left on my computer', 'free');
  is('open my downloads folder', 'open', undefined, 'downloads');
});

test('anything more in the sentence, or another language, goes to the model', () => {
  for (const q of ['how many pictures of my dog do I have', 'how many pictures did I take last year', 'how many files do I have', 'how many people live in France', 'delete all my pictures', 'count my pictures and delete the old ones', 'how many songs did the Beatles write', 'how many documents are in the case', 'open music', 'open photos', 'count to ten', 'how big is the moon', 'how much space does a car take up', '', 'how many videos are on youtube']) assert.equal(parseLocalAsk(q), null, q);
  assert.equal(parseLocalAsk('how many pictures do I have', { lang: 'fr' }), null);
});

function folder() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-files-'));
  const put = (p, size = 10, at) => { const f = path.join(dir, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.alloc(size)); if (at) fs.utimesSync(f, at, at); };
  put('a.JPG', 100, new Date('2020-01-02T12:00:00')); put('trip/b.png', 5000, new Date('2024-05-06T12:00:00')); put('trip/day 2/c.heic'); put('notes.txt'); put('desktop.ini'); put('.hidden/d.jpg'); put('AppData/e.jpg');
  return dir;
}

test('files are counted in every subfolder, hidden ones left out', async () => {
  const dir = folder();
  const on = { folderOf: () => dir, open: async () => {} };
  try {
    assert.equal(await answerLocal({ what: 'count', kind: 'pictures', folder: 'pictures' }, on), 'You have 4 pictures in your Pictures folder.');
    assert.equal(await answerLocal({ what: 'count', kind: 'pictures', folder: 'computer' }, on), 'You have 3 pictures in your personal folders.', "programs' own files are not yours");
    assert.equal(await answerLocal({ what: 'count', kind: 'files', folder: 'pictures' }, on), 'You have 5 files in your Pictures folder.');
    assert.equal(await answerLocal({ what: 'count', kind: 'folders', folder: 'desktop' }, on), 'You have 3 folders in your Desktop.');
    assert.equal(await answerLocal({ what: 'count', kind: 'documents', folder: 'pictures' }, on), 'You have 1 document in your Pictures folder.');
    assert.match(await answerLocal({ what: 'size', folder: 'downloads' }, on), /^Your Downloads folder takes up 5 KB, with 5 files\.$/);
    assert.match(await answerLocal({ what: 'biggest', kind: 'pictures', folder: 'pictures' }, on), /is b\.png, 5 KB\.$/);
    assert.match(await answerLocal({ what: 'free' }, on), /^You have .+ free of .+ percent full\.$/);
    assert.match(await answerLocal({ what: 'count', kind: 'files', folder: 'pictures' }, { ...on, ms: -1 }), /at least 0 files.*stopped before the end/, 'an unfinished count says so');
    await assert.rejects(answerLocal({ what: 'count', kind: 'files', folder: 'C:\\Windows' }, on), /folder must be one of/, 'only your own folders');
    await assert.rejects(answerLocal({ what: 'delete', folder: 'pictures' }, on), /what must be/);
    await assert.rejects(answerLocal({ what: 'count', folder: 'pictures' }, { folderOf: () => path.join(dir, 'gone') }), /couldn't look in your Pictures folder/);
    assert.equal((await scan(dir, { kind: 'pictures', sizes: true })).newest.length, 3);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.equal(sizeText(1536), '2 KB');
  assert.equal(sizeText(21.7e9), '20.2 GB');
});

test('it is wired into Scorpion Voice, only with full file access, and the model has it as one tool', () => {
  const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(read('../src/renderer/orb-system.js'), /S\.lite && S\.settings\.fileAccess === 'full' && parseLocalAsk\(text, \{ lang \}\)/);
  assert.match(read('../src/main/main.js'), /fileAccess !== 'full'\) throw/);
  assert.match(read('../src/main/tools.js'), /count_files: \{\r?\n\s+access: 'system', requires: 'voice'/);
  assert.match(read('../src/main/agent.js'), /'count_files'/);
  assert.ok(FOLDER_NAMES.includes('computer'));
});
