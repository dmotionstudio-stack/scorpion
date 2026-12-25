import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildFunctions, findLastCodeBlock, HARD_STEPS } from '../src/main/agent.js';
import { waitText, awaitedWrite, stillMissing, isWaiting, askForBlock, MAX_WAITS } from '../src/main/late-write.js';

// A 4B model asked to build something (Dec 2026) called write_file 29 times without ever writing the file's content.
const call = (p, result, name = 'write_file') => ({ name, params: { path: p }, result });
const wait = (p) => call(p, waitText('write_file', p));

test('waits are counted until something is saved, also when the model goes back and forth between files', () => {
  assert.equal(awaitedWrite([]), null);
  assert.equal(awaitedWrite([call('a', 'x', 'read_file')]), null);
  assert.deepEqual(awaitedWrite([wait('a.csv')]), { name: 'write_file', path: 'a.csv', waits: 1 });
  assert.equal(awaitedWrite([wait('a.csv'), call('b', 'text', 'read_file'), wait('a.csv')]).waits, MAX_WAITS);
  assert.deepEqual(awaitedWrite([wait('a'), wait('b')]), { name: 'write_file', path: 'b', waits: MAX_WAITS });
  assert.equal(awaitedWrite([wait('a'), call('a', 'Created a (3 bytes)'), wait('b')]).waits, 1);
  assert.equal(awaitedWrite([wait('a'), wait('a'), call('a', 'Created a (3 bytes)')]), null);
  assert.equal(awaitedWrite([wait('a'), call('a', undefined)]), null, 'a call that is still running is no wait');
});

test('after a reply begun for a file, it is missing until that reply settled it', () => {
  const begun = { name: 'write_file', path: 'a', waits: 2 };
  assert.equal(stillMissing([], begun), begun);
  assert.equal(stillMissing([call('a', 'Created a (3 bytes)')], begun), null);
  assert.equal(stillMissing([call('b', 'Created b (3 bytes)')], begun), begun);
  assert.equal(stillMissing([wait('a')], begun).waits, 1);
  assert.equal(stillMissing([], null), null);
});

test("the next reply begins with the file's block, in the file's own language", () => {
  assert.equal(askForBlock({ path: 'expenses/data.csv' }).prefix, '```csv\n');
  assert.equal(askForBlock({ path: 'Makefile' }).prefix, '```\n');
  assert.match(askForBlock({ path: 'README.md' }).prompt, /Do not use ``` inside/);
  const { prompt, prefix } = askForBlock({ path: 'a.mjs' });
  assert.match(prompt, /a\.mjs is not written yet/);
  assert.equal(findLastCodeBlock(`${prefix}let a = 1;\n\`\`\``), 'let a = 1;\n');
});

test('write_file: the second wait says so, the block is then saved, and waiting uses up steps', async (t) => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-late-'));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  let streamed = '';
  const make = () => buildFunctions({ settings: { workspace: ws, mode: 'build', autoApprove: true }, agent: null, rag: { hasDocuments: () => false }, emit() {}, streamedText: () => streamed, requestApproval: async () => true });
  const fns = make();
  assert.doesNotMatch(await fns.write_file.handler({ path: 'a.csv' }), /Do not call/);
  const second = await fns.write_file.handler({ path: 'a.csv' });
  assert.ok(isWaiting(second));
  assert.match(second, /Do not call write_file again/);
  streamed += `${askForBlock({ path: 'a.csv' }).prefix}x,y\n1,2\n\`\`\``;
  assert.match(await fns.flushPending(), /Created a\.csv/);
  assert.equal(fs.readFileSync(path.join(ws, 'a.csv'), 'utf8'), 'x,y\n1,2\n');
  const other = make();
  let last;
  for (let i = 0; i <= HARD_STEPS; i++) last = await other.write_file.handler({ path: 'b.csv' });
  assert.match(last, /^Stopped/);
  assert.match(await fns.run_code.handler({ language: 'javascript' }), /already saved, use run_command/);
});

test('a README with code blocks of its own is saved whole', () => {
  const readme = '# Tool\n\n```bash\nnode a.mjs\n```\n\n1. Add a row:\n   ```\n   1,2\n   ```\n2. Run it again\n';
  for (const lang of ['markdown', 'md']) assert.equal(findLastCodeBlock(`Here:\n\`\`\`${lang}\n${readme}\`\`\`\nDone.`), readme);
  assert.equal(findLastCodeBlock(`\`\`\`markdown\n${readme}`), null, 'not finished yet');
  assert.equal(findLastCodeBlock('```md\n# A\n```\nthen\n```js\nlet a;\n```'), 'let a;\n', 'the last block still wins');
  assert.equal(findLastCodeBlock('```js\nlet a;```'), 'let a;');
});
