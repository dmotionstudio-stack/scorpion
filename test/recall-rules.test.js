import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wantsRecall, withConversationRecall } from '../src/main/agent.js';

test('past chats are attached only when the person points at the past, never on their own', () => {
  // an ongoing chat is its own context: nothing from other chats
  for (const t of ['continue', 'continue the website', 'yes, add the footer', 'and the colors?', 'make it blue']) assert.equal(wantsRecall(t, true), false, t);
  // unless the person looks back
  for (const t of ['what did we talk about last time?', 'as you said earlier, use red', 'in the other chat you wrote a script', 'continue where we left off']) assert.equal(wantsRecall(t, true), true, t);
  // a NEW chat starts clean: a plain first question never pulls in another chat on its own
  assert.equal(wantsRecall('How do I rename photos by date?', false), false);
  assert.equal(wantsRecall('write a python script to resize images', false), false);
  for (const t of ['continue', 'Continue.', 'go on', 'yes', 'ok', 'thanks!']) assert.equal(wantsRecall(t, false), false, t);
  // but a new chat that explicitly looks back does recall
  assert.equal(wantsRecall('continue where we left off on the budget', false), true);
  assert.equal(wantsRecall('what did we decide in the other chat?', false), true);
});

test('the other chats are not looked up at all when the rule says no', () => {
  let asked = 0;
  const memory = { recallBlock: () => { asked++; return 'OLD CHAT TEXT'; } };
  assert.equal(withConversationRecall('continue', memory, 't1', { hasHistory: true }), 'continue');
  assert.equal(asked, 0);
  assert.match(withConversationRecall('what did we say last time?', memory, 't1', { hasHistory: true }), /OLD CHAT TEXT/);
  assert.equal(asked, 1);
});
