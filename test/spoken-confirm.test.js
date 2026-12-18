import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseConfirm, parseYesNo } from '../src/renderer/orb-commands.js';

test('a risky question needs a plain yes; anything unclear is not a yes', () => {
  for (const s of ['yes', 'Yes, do it', 'yeah', 'confirm', 'go ahead', 'affirmative']) assert.equal(parseConfirm(s), true, s);
  for (const s of ['no', 'nope', 'cancel', 'stop', "don't", 'wait', 'yes wait no', 'actually do not']) assert.equal(parseConfirm(s), false, s);
  for (const s of ['ok', 'sure', 'of course', 'hmm', 'what', '', 'maybe']) assert.equal(parseConfirm(s), null, s);
});

test('a small question keeps the easy yes', () => {
  assert.equal(parseYesNo('sure'), true);
  assert.equal(parseYesNo('okay'), true);
});

test('risky actions read back what was heard, and silence or a muddle cancels', () => {
  const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  const agent = read('../src/main/agent.js');
  assert.match(agent, /const risky = rule === 'always' \|\| tool\.changes === true \|\| tool\.access === 'exec';/);
  assert.match(agent, /requestApproval\(\{ id, name, access: tool\.access, summary, args, risky \}\)/);
  const orb = read('../src/renderer/orb-system.js');
  assert.match(orb, /I heard: \$\{heard\}/);
  assert.match(orb, /strict \? parseConfirm\(text\) : parseYesNo\(text\)/);
  assert.match(orb, /No answer, so I cancelled it\./);
  assert.match(orb, /I wasn't sure, so I cancelled it\./);
  assert.match(orb, /O\.approval\.risky \? parseConfirm\(text\) : parseYesNo\(text\)/);
  assert.match(orb, /clearTimeout\(O\.askTimer\)/);
});
