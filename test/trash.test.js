import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { emptyTrash, restoreFromTrash } from '../src/main/trash.js';

test('the Recycle Bin restores to where things came from, never writing over, and empties', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-'));
  const files = path.join(root, 'Trash', 'files');
  const info = path.join(root, 'Trash', 'info');
  fs.mkdirSync(files, { recursive: true });
  fs.mkdirSync(info);
  const home = path.join(root, 'My Home');
  const was = path.join(home, 'note.txt');
  const put = (name, text) => {
    fs.writeFileSync(path.join(files, name), text);
    fs.writeFileSync(path.join(info, `${name}.trashinfo`), `[Trash Info]\nPath=${encodeURI(was)}\nDeletionDate=2026-12-30T10:00:00\n`);
  };
  put('note.txt', 'old');
  assert.deepEqual(restoreFromTrash(files, [path.join(files, 'note.txt')]), [was]);
  assert.equal(fs.readFileSync(was, 'utf8'), 'old');
  put('note.txt', 'older');
  const [again] = restoreFromTrash(files, [path.join(files, 'note.txt')]);
  assert.equal(path.basename(again), 'note (restored).txt');
  assert.equal(fs.readFileSync(was, 'utf8'), 'old');
  assert.throws(() => restoreFromTrash(files, [was]), /Only what is in the Recycle Bin/);
  put('a.txt', 'x');
  emptyTrash(files);
  assert.deepEqual([fs.readdirSync(files), fs.readdirSync(info)], [[], []]);
  assert.ok(fs.existsSync(was));
  fs.rmSync(root, { recursive: true, force: true });
});
