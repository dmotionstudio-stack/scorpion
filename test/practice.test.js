import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import * as p from '../src/main/practice.js';
import * as kids from '../src/main/kids.js';
import { evaluate } from '../src/main/calc.js';

test('every maths question at every level has the right answer, checked by the calculator', () => {
  const r = p.rng(7);
  for (let level = 1; level <= p.MAX_LEVEL.maths; level++) {
    for (let i = 0; i < 300; i++) {
      const q = p.mathsQuestion(level, r);
      assert.equal(evaluate(q.expr), q.answer, `${q.prompt} (level ${level})`);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0, `${q.prompt} has a whole, non-negative answer`);
      assert.ok(q.hint && q.why, `${q.prompt} has a hint and a reason`);
    }
  }
});

test('levels get harder: more digits and new kinds of question', () => {
  const r = p.rng(3);
  const topics = (level) => new Set(Array.from({ length: 200 }, () => p.mathsQuestion(level, r).topic));
  assert.deepEqual([...topics(1)].sort(), ['add', 'sub']);
  assert.ok(topics(3).has('mul') && !topics(3).has('add'));
  assert.ok(topics(5).has('div'));
  assert.deepEqual([...topics(6)], ['frac']);
  assert.deepEqual([...topics(7)], ['word']);
  const small = p.mathsQuestion(1, r), big = p.mathsQuestion(8, r);
  assert.ok(small.answer <= 20 && big.answer > 100 || big.topic !== 'sub');
  assert.ok(Array.from({ length: 50 }, () => p.mathsQuestion(1, r).answer).every((a) => a <= 20));
});

test('a child\'s typed answer is read as a number', () => {
  assert.equal(p.parseNumber(' 56 '), 56);
  assert.equal(p.parseNumber('1,000'), 1000);
  assert.equal(p.parseNumber('56.'), 56);
  assert.equal(p.parseNumber('fifty'), null);
  assert.equal(p.parseNumber(''), null);
});

test('hints name the mistake', () => {
  const times = { op: '×', a: 7, b: 8, answer: 56 };
  assert.match(p.mathsMistake(times, 15), /adding/);
  assert.match(p.mathsMistake({ op: '+', a: 30, b: 12, answer: 42 }, 18), /taking away/);
  assert.match(p.mathsMistake({ op: '-', a: 30, b: 12, answer: 18 }, 42), /adding/);
  assert.match(p.mathsMistake({ op: '÷', a: 56, b: 7, answer: 8 }, 392), /multiplying/);
  assert.match(p.mathsMistake({ op: 'frac', whole: 20, parts: 4, answer: 5 }, 20), /whole 20/);
  assert.match(p.mathsMistake({ op: '+', a: 38, b: 45, answer: 83 }, 93), /tens/);
  assert.match(p.mathsMistake(times, 57), /So close/);
  assert.equal(p.mathsMistake(times, 31), null, 'no guess when nothing fits: the question\'s own hint is used');
  assert.match(p.mathsMistake(times, null), /just the number/);
});

test('spelling hints name the mistake', () => {
  const q = p.spellingQuestion(1, () => 0); // first word: because
  assert.equal(q.word, 'because');
  assert.match(p.spellingMistake(q, 'becuase'), /swapped|wrong/);
  assert.match(p.spellingMistake(q, 'becaus'), /missing/);
  assert.match(p.spellingMistake(q, 'becausee'), /too many/);
  assert.match(p.spellingMistake(q, 'bekause'), /Tricky part/);
  assert.ok(Object.values(p.WORDS).every((list) => list.every(([w, clue, s, tip]) => w && clue && s.includes('___') && tip)), 'every word has a clue, a sentence with a gap and a tip');
  for (const level of [1, 2, 3, 4]) assert.ok(p.WORDS[level].length >= 10);
});

test('a first wrong answer gets a hint and a retry; the second shows the answer and why', () => {
  const q = { skill: 'maths', topic: 'mul', level: 3, prompt: '7 × 8 = ?', expr: '7*8', answer: 56, a: 7, b: 8, op: '×', hint: 'h', why: '7 groups of 8 is 56.' };
  let state = p.freshSkill(3);
  const pending = { question: q, tries: 0 };
  let out = p.markAnswer(state, pending, '15');
  assert.equal(out.result.retry, true);
  assert.match(out.result.hint, /adding/);
  assert.equal(out.state, state, 'a first miss changes nothing yet');
  pending.tries++;
  out = p.markAnswer(state, pending, '14');
  assert.equal(out.result.retry, false);
  assert.equal(out.result.reveal, '56');
  assert.match(out.result.why, /56/);
  assert.equal(out.state.attempts, 1);
  assert.equal(out.state.correct, 0);
  assert.equal(out.state.stars, 0);
  assert.equal(out.state.tries, 1, 'trying counts');
  // Right on the second try is a right answer, with a kind note.
  out = p.markAnswer(state, { question: q, tries: 1 }, '56');
  assert.equal(out.result.correct, true);
  assert.equal(out.result.first, false);
  assert.match(out.result.note, /second try/);
  assert.equal(out.state.stars, 1);
});

test('three right in a row, with four of five, moves up a level; a rough patch moves down', () => {
  const q = (level) => ({ skill: 'maths', topic: 'add', level, prompt: '1 + 1 = ?', expr: '1+1', answer: 2, a: 1, b: 1, op: '+', hint: 'h', why: 'w' });
  let state = p.freshSkill(2);
  const ask = (s, text) => p.markAnswer(s, { question: q(s.level), tries: text === '2' ? 0 : 1 }, text);
  const levels = [];
  for (let i = 0; i < 5; i++) { const o = ask(state, '2'); state = o.state; levels.push(state.level); if (o.result.leveledUp) assert.equal(state.streak, 0); }
  assert.deepEqual(levels, [2, 2, 2, 2, 3], 'up after the fifth answer: three in a row and four of five');
  // Four misses in a row come down again.
  for (let i = 0; i < 4; i++) state = ask(state, '9').state;
  assert.equal(state.level, 2);
  // Never below 1 or above the top.
  let low = p.freshSkill(1);
  for (let i = 0; i < 8; i++) low = ask(low, '9').state;
  assert.equal(low.level, 1);
  assert.equal(p.nextLevel('maths', 8, [true, true, true, true, true], 9), 8);
  assert.equal(p.nextLevel('spelling', 4, [true, true, true, true, true], 9), 4);
});

test('nothing is timed, and a maths answer is never in what the screen gets', () => {
  const src = fs.readFileSync(new URL('../src/main/practice.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Date\.now|performance\.now|setTimeout/, 'speed is never measured');
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  const view = main.slice(main.indexOf('const practiceView'), main.indexOf("h('kids:practiceNext'"));
  assert.doesNotMatch(view, /q\.(answer|why|hint|expr)/, 'the view sends the prompt, not the answer, the reason or the hint');
  // A spelling word goes out only as the text to speak aloud, so the clue and the gap are what the child reads.
  assert.match(view, /speak: skill === 'spelling'/);
});

test('a grown-up sees levels, accuracy and struggle areas, not the child\'s answers', () => {
  const state = { maths: { ...p.freshSkill(4), attempts: 10, correct: 7, stars: 7, topics: { mul: { ok: 2, n: 5 }, add: { ok: 5, n: 5 }, div: { ok: 0, n: 2 } } }, spelling: undefined };
  const s = p.summarize(state);
  assert.equal(s.maths.accuracy, 70);
  assert.deepEqual(s.maths.struggles, [{ topic: 'mul', accuracy: 40 }], 'only topics tried three times or more');
  assert.equal(s.spelling, null);
});

test('progress is saved apart from the grown-up\'s files and starts by age', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-practice-'));
  p.initPractice(dir);
  kids.initKids(dir);
  assert.deepEqual(p.readProgress(), {});
  assert.equal(p.skillState({}, 'maths', 8).level, 1);
  assert.equal(p.skillState({}, 'maths', 10).level, 3);
  assert.equal(p.skillState({}, 'spelling', 10).level, 3);
  p.saveProgress({ maths: { ...p.freshSkill(5), stars: 4 } });
  assert.equal(p.skillState(p.readProgress(), 'maths', 8).level, 5);
  assert.ok(fs.existsSync(path.join(dir, 'kids-practice.json')));
  assert.ok(kids.kidsChannelBlocked('kids:progress'));
  for (const c of ['kids:practiceNext', 'kids:practiceHint', 'kids:practiceAnswer']) assert.ok(!kids.kidsChannelBlocked(c), c);
});
