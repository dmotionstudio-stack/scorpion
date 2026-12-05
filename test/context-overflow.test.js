import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isOverflow, fitPrompt, overflowMessage } from '../src/main/engine.js';

// "Error: the default context shift strategy did not return a history that fits the context size" (0.1.95): the chat retries with
// less instead of failing, and when nothing fits it says what to change.
const words = (s) => s.split(/\s+/).filter(Boolean).length; // a token counter for the tests

test("node-llama-cpp's overflow errors are recognised", () => {
  assert.ok(isOverflow(new Error('The default context shift strategy did not return a history that fits the context size. This may happen due to the system prompt being too long')));
  assert.ok(isOverflow(new Error('The context size is too small to generate a response')));
  assert.ok(!isOverflow(new Error('No chat model loaded')));
  assert.ok(!isOverflow(null));
});

test('a message too long for what is left is shortened in the middle, keeping its start and its end', () => {
  assert.equal(fitPrompt('a short question', 500, words), 'a short question');
  const long = `START ${'filler '.repeat(3000)}END what is the answer?`;
  const out = fitPrompt(long, 400, words);
  assert.ok(words(out) <= 400);
  assert.match(out, /^START /);
  assert.match(out, /END what is the answer\?$/);
  assert.match(out, /part of this message was left out/);
  assert.equal(fitPrompt(long, 20, words), null, 'no room for even a short message');
});

test('when nothing fits, the message says what to change', () => {
  assert.match(overflowMessage({ contextSize: 2048, fixedTokens: 3000 }), /working memory \(2048 tokens\) is too small for Scorpion's instructions and tools[\s\S]*Context size[\s\S]*Chats at once to 1/);
  assert.match(overflowMessage({ contextSize: 16384, fixedTokens: 3000 }), /This message doesn't fit[\s\S]*shorter message/);
  assert.doesNotMatch(overflowMessage({ contextSize: 2048, fixedTokens: 3000 }), /context shift strategy/);
});

test('the reply loop recovers from an overflow in every mode, not only with tools', () => {
  const src = fs.readFileSync(new URL('../src/main/engine.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /if \(!functions \|\| recoveries >= 2/, 'a chat without tools (the orb) used to fail at once');
  assert.match(src, /if \(!isOverflow\(err\) \|\| signal\?\.aborted\) throw err;/);
  assert.match(src, /if \(recoveries === 1\) \{ session\.setChatHistory\(compactHistory\(before, \{ hard: true \}\)\); continue; \}/, 'first: the earlier conversation cut short');
  assert.match(src, /session\.setChatHistory\(\[\{ type: 'system', text: systemPrompt \}\]\);\s*prompt = fitted;/, 'then: without it, the message fitted');
  assert.match(src, /if \(recoveries >= 3\) \{ const e = new Error\(overflowMessage\(/, 'last: a message that says what to change');
});
