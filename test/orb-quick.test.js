import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { quickAnswer } from '../src/renderer/orb-quick.js';

const at = new Date(2026, 10, 13, 15, 42); // Friday 13 November 2026
const q = (s) => quickAnswer(s, { now: at });

test('sums are answered at once, in digits or words', () => {
  assert.equal(q('what is 47 times 12'), '564.');
  assert.equal(q('What is forty seven times twelve?'), '564.');
  assert.equal(q("what's 2 plus 3 times 4"), '14.');
  assert.equal(q('what is 100 divided by 8'), '12.5.');
  assert.equal(q('what is 3.5 plus 2'), '5.5.');
  assert.equal(q('what is 15 percent of 80'), '12.');
  assert.equal(q('what is 15% of 80'), '12.');
  assert.equal(q('what is two hundred and five minus five'), '200.');
  assert.equal(q('what is the square root of 144'), '12.');
  assert.equal(q('what is 1,000 plus 2,500'), '3,500.');
});

test('units and temperatures convert', () => {
  assert.match(q('how many kilometres is 26 miles'), /26 miles is about 41\.84 kilometres/);
  assert.match(q('convert 5 kg to pounds'), /5 kilograms is about 11\.02 pounds/);
  assert.match(q('what is 30 celsius in fahrenheit'), /30 degrees Celsius is 86 degrees Fahrenheit/);
  assert.match(q('what is 100 degrees fahrenheit in celsius'), /37\.8 degrees Celsius/);
  assert.match(q('how many centimetres in 3 inches'), /7\.62 centimetres/);
});

test('small talk and the calendar', () => {
  assert.equal(q('thank you'), "You're welcome.");
  assert.equal(q('Hey Scorpion, thanks!'), "You're welcome.");
  assert.match(q('who are you'), /Scorpion Voice/);
  assert.equal(q('what year is it'), "It's 2026.");
  assert.equal(q('what day is tomorrow'), 'Tomorrow is Saturday, November 14.');
  assert.equal(q('what was yesterday'), 'Yesterday was Thursday, November 12.');
});

test('greetings and how are you come back at once, however they are put', () => {
  for (const s of ['how are you', 'How you doing?', "how's it going", 'how are you doing today', 'how have you been', 'Hey Scorpion, how you doing', 'how do you do']) assert.equal(q(s), "I'm good, thanks. What can I do for you?", s);
  assert.equal(q("what's up"), 'Not much. What can I do for you?');
  assert.equal(q('hello'), 'Hi! What can I do for you?');
  assert.equal(quickAnswer('good morning', { now: new Date(2026, 10, 13, 9, 0) }), 'Good morning! What can I do for you?');
  assert.equal(q('good morning'), 'Hi! What can I do for you?'); // 3:42 PM: a plain greeting
  assert.match(q('are you there'), /here and listening/);
  assert.match(q('what can you do'), /open apps/);
  assert.equal(q('good job'), 'Thank you!');
});

test('anything it is not sure of goes to the model', () => {
  for (const s of ['what is the capital of france', 'what is 5', 'what is 4 plus', 'what is 1 divided by', 'tell me a joke', 'how many miles is a marathon',
    'what is five apples plus three', 'convert 5 kg to litres', 'what is 3 plus plus 4', 'open notepad', 'who are you really and what can you do for me today']) assert.equal(q(s), null, s);
  assert.equal(quickAnswer('what is 2 plus 2', { lang: 'fr' }), null); // English only
  assert.equal(q('what is 1 divided by 0'), null); // Infinity: the model explains it
});

test('the orb tries the quick answers before the model', () => {
  const src = fs.readFileSync(new URL('../src/renderer/orb-system.js', import.meta.url), 'utf8');
  assert.ok(src.includes("import { quickAnswer } from './orb-quick.js'"));
  assert.ok(src.indexOf('quickAnswer(text') > src.indexOf('instantCommand(text') && src.indexOf('quickAnswer(text') < src.indexOf('parseQuickControl(text'));
});
