// Answering small talk at once (no thinking first), and knowing when you have finished speaking: "hi, how are you" was given extra time
// because it ends in "you", and the model thought before answering it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSmallTalk } from '../src/shared/small-talk.js';
import { endPause } from '../src/renderer/voice.js';
import { thinkingFor } from '../src/main/agent.js';

test('small talk is recognised: greetings, thanks, how are you, yes and no, in a few languages', () => {
  for (const t of ['hi', 'Hi, how are you?', 'hey scorpion how are you doing today', 'good morning', 'thanks!', 'thank you so much',
    'ok thanks', "what's up", "how's it going", 'bye', 'who are you', 'yes', 'nope', 'bonjou', 'sak pase', 'bonjour, ça va ?', 'hola, qué tal']) {
    assert.ok(isSmallTalk(t), t);
  }
});

test('a real question or request is not small talk, even when it starts with a greeting', () => {
  for (const t of ['hi, how do I install Python on Windows?', 'how are the markets doing today and what should I buy', 'what is the capital of France',
    'thanks, now write me a poem about the sea', 'hello can you open my documents folder', 'explain quantum computing', '', null,
    'hi hi hi hi hi hi hi hi hi hi']) {
    assert.ok(!isSmallTalk(t), String(t));
  }
});

test('the turn ends sooner after small talk and after a finished question, and not later because it ends in "you"', () => {
  const usual = endPause(1500, null);
  assert.ok(endPause(1500, 'hi how are you') <= 900, 'small talk: under a second');
  assert.ok(endPause(1500, 'hi how are you') < usual);
  assert.ok(endPause(1500, 'thank you') <= 900);
  assert.ok(endPause(3000, 'Can you check the weather in Boston?') <= 1100, 'a finished question');
  // words that often end a finished sentence no longer get the "trailing off" time
  for (const t of ['I love you', "that's it", 'here we are', 'I know why', 'what about you']) assert.ok(endPause(3000, t) < endPause(3000, null) + 1000, t);
  // but a sentence that really trails off still gets more time
  assert.ok(endPause(3000, 'I want to go to the store and') > endPause(3000, null) + 1000);
  assert.ok(endPause(3000, 'Tell me about the history of') > endPause(3000, null) + 1000);
});

test('Automatic thinking is off for small talk; a chosen level is kept; real questions still think', () => {
  assert.equal(thinkingFor('auto', { mode: 'chat', spoken: false, text: 'hi how are you' }), 'off');
  assert.equal(thinkingFor('auto', { mode: 'build', spoken: false, text: 'thanks!' }), 'off');
  assert.equal(thinkingFor('auto', { mode: 'chat', spoken: false, text: 'why is the sky blue?' }), 'low');
  assert.equal(thinkingFor('auto', { mode: 'build', spoken: false, text: 'make a web page for my cat' }), 'medium');
  assert.equal(thinkingFor('high', { mode: 'chat', spoken: false, text: 'hi' }), 'high', 'a level the person chose is kept');
  assert.equal(thinkingFor('auto', { mode: 'chat', spoken: false }), 'low', 'no text: as before');
});
