// Kids mode's skill practice: Maths and Spelling. Questions are made, and
// answers checked, by code, never by the model, so a child is never told a
// right answer is wrong. Each skill has levels that follow the child: three
// right in a row (and four of the last five) moves up, a rough patch moves
// down. Nothing is timed: speed is never rewarded, trying is. A wrong answer
// gets a hint that names the mistake ("that's what you get by adding"), one
// retry, then the answer with the reason. The answer stays in the main
// process until the child has had their tries.
import path from 'node:path';
import { readJson, writeJson } from './store.js';

export const SKILLS = ['maths', 'spelling'];
export const MAX_LEVEL = { maths: 8, spelling: 4 };
export const START_LEVEL = { 8: 1, 9: 2, 10: 3 }; // a first level by age, then it follows the child

// ---------- a small seeded random ----------
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const between = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

// ---------- maths ----------
// A question: { skill, topic, level, prompt, expr (what the calculator can
// check), answer (a number), hint, why (shown with the answer), wrongHints }.
const NAMES = ['Mia', 'Leo', 'Zara', 'Sam', 'Ava', 'Omar', 'Lily', 'Noah'];
const THINGS = [['apples', 'a basket'], ['stickers', 'a sheet'], ['marbles', 'a bag'], ['cookies', 'a tray'], ['pencils', 'a box']];

export function mathsQuestion(level, r = Math.random) {
  const L = Math.max(1, Math.min(MAX_LEVEL.maths, level));
  const q = (topic, a, op, b, answer, extra = {}) => ({ skill: 'maths', topic, level: L, prompt: `${a} ${op} ${b} = ?`, expr: `${a} ${op === '×' ? '*' : op === '÷' ? '/' : op} ${b}`, answer, a, b, op, ...extra });
  if (L === 1) {
    if (r() < 0.55) { const a = between(r, 2, 12); const b = between(r, 2, 20 - a); return q('add', a, '+', b, a + b, { hint: 'Start at the bigger number and count up.', why: `${a} + ${b} = ${a + b}: start at ${Math.max(a, b)} and count up ${Math.min(a, b)} more.` }); }
    const a = between(r, 8, 20); const b = between(r, 1, a - 1);
    return q('sub', a, '-', b, a - b, { hint: 'Start at the big number and count back.', why: `${a} − ${b} = ${a - b}: start at ${a} and count back ${b}.` });
  }
  if (L === 2) {
    if (r() < 0.5) { const a = between(r, 12, 79); const b = between(r, 11, 99 - a); return q('add', a, '+', b, a + b, { hint: 'Add the tens first, then the ones.', why: `${a} + ${b}: tens ${Math.floor(a / 10) * 10} + ${Math.floor(b / 10) * 10}, ones ${a % 10} + ${b % 10}, so ${a + b}.` }); }
    const a = between(r, 31, 99); const b = between(r, 11, a - 1);
    return q('sub', a, '-', b, a - b, { hint: 'Take away the tens, then the ones.', why: `${a} − ${b}: take away ${Math.floor(b / 10) * 10}, then ${b % 10} more, so ${a - b}.` });
  }
  if (L === 3 || L === 4) {
    const a = L === 3 ? pick(r, [2, 3, 4, 5, 10]) : between(r, 3, 12);
    const b = between(r, 2, L === 3 ? 10 : 12);
    return q('mul', a, '×', b, a * b, { hint: `${a} × ${b} means ${b} groups of ${a}. Count in ${a}s.`, why: `${b} groups of ${a} is ${a * b}.` });
  }
  if (L === 5) {
    if (r() < 0.6) { const b = between(r, 2, 12); const x = between(r, 2, 12); return q('div', b * x, '÷', b, x, { hint: `How many ${b}s fit into ${b * x}? Think of the ${b} times table.`, why: `${b} × ${x} = ${b * x}, so ${b * x} ÷ ${b} = ${x}.` }); }
    const a = between(r, 3, 12); const b = between(r, 3, 12);
    return { skill: 'maths', topic: 'mul', level: L, prompt: `${a} × ? = ${a * b}`, expr: `${a * b} / ${a}`, answer: b, a, b: a * b, op: 'missing', hint: `Which number times ${a} makes ${a * b}? Try dividing.`, why: `${a * b} ÷ ${a} = ${b}, so ${a} × ${b} = ${a * b}.` };
  }
  if (L === 6) {
    const d = pick(r, [2, 3, 4, 5, 10]); const n = between(r, 1, Math.min(3, d - 1)); const w = d * between(r, 2, 8);
    return { skill: 'maths', topic: 'frac', level: L, prompt: `What is ${n}/${d} of ${w}?`, expr: `${w} / ${d} * ${n}`, answer: (w / d) * n, a: w, b: d, op: 'frac', whole: w, parts: d, hint: `Share ${w} into ${d} equal parts first. Then take ${n} of them.`, why: `${w} ÷ ${d} = ${w / d} in each part, and ${n} part${n > 1 ? 's' : ''} is ${(w / d) * n}.` };
  }
  if (L === 7) {
    const name = pick(r, NAMES); const [thing, holder] = pick(r, THINGS);
    const t = between(r, 0, 3);
    if (t === 0) { const a = between(r, 12, 40); const b = between(r, 5, 30); return { skill: 'maths', topic: 'word', level: L, prompt: `${name} has ${a} ${thing}. A friend gives ${name} ${b} more. How many ${thing} now?`, expr: `${a} + ${b}`, answer: a + b, a, b, op: '+', hint: 'More means we put them together. Add.', why: `${a} + ${b} = ${a + b}.` }; }
    if (t === 1) { const a = between(r, 20, 60); const b = between(r, 5, a - 5); return { skill: 'maths', topic: 'word', level: L, prompt: `${name} had ${a} ${thing} and gave away ${b}. How many are left?`, expr: `${a} - ${b}`, answer: a - b, a, b, op: '-', hint: 'Gave away means some go. Take away.', why: `${a} − ${b} = ${a - b}.` }; }
    if (t === 2) { const a = between(r, 3, 9); const b = between(r, 3, 9); return { skill: 'maths', topic: 'word', level: L, prompt: `There are ${a} ${holder}s with ${b} ${thing} in each. How many ${thing} in all?`, expr: `${a} * ${b}`, answer: a * b, a, b, op: '×', hint: `${a} groups of ${b}. Multiply.`, why: `${a} × ${b} = ${a * b}.` }; }
    const b = between(r, 2, 8); const x = between(r, 3, 9);
    return { skill: 'maths', topic: 'word', level: L, prompt: `${name} shares ${b * x} ${thing} equally between ${b} friends. How many does each friend get?`, expr: `${b * x} / ${b}`, answer: x, a: b * x, b, op: '÷', hint: 'Sharing equally means dividing.', why: `${b * x} ÷ ${b} = ${x}.` };
  }
  const t = between(r, 0, 2);
  if (t === 0) { const a = between(r, 12, 99); const b = between(r, 3, 9); return q('mul', a, '×', b, a * b, { hint: `Split ${a} into tens and ones, multiply each by ${b}, then add.`, why: `${Math.floor(a / 10) * 10} × ${b} = ${Math.floor(a / 10) * 10 * b} and ${a % 10} × ${b} = ${(a % 10) * b}, so ${a * b}.` }); }
  if (t === 1) { const a = between(r, 120, 899); const b = between(r, 105, 999 - a); return q('add', a, '+', b, a + b, { hint: 'Line them up. Add the ones, then the tens, then the hundreds. Carry when you pass 9.', why: `${a} + ${b} = ${a + b}.` }); }
  const a = between(r, 300, 999); const b = between(r, 105, a - 20);
  return q('sub', a, '-', b, a - b, { hint: 'Line them up. Subtract the ones, then the tens, then the hundreds. Borrow when you need to.', why: `${a} − ${b} = ${a - b}.` });
}

// Reads a child's answer as a number ("1,000", " 56 ", "56."), or null.
export function parseNumber(text) {
  const s = String(text ?? '').trim().replace(/[,\s]/g, '').replace(/\.$/, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

// A hint that names what the wrong answer was probably doing.
export function mathsMistake(q, given) {
  const { a, b, op } = q;
  if (given === null) return 'Type just the number.';
  if (op === '×' && given === a + b) return `That's what you get by adding. × means ${b} groups of ${a}, so count in ${a}s.`;
  if (op === '+' && given === Math.abs(a - b)) return 'That\'s what you get by taking away. We are adding here.';
  if (op === '-' && given === a + b) return 'That\'s what you get by adding. We are taking away here.';
  if (op === '÷' && given === a * b) return 'That\'s multiplying. Dividing asks how many groups fit.';
  if (op === 'frac') {
    if (given === q.whole) return `That's the whole ${q.whole}. First share it into ${q.parts} equal parts.`;
    if (given === q.whole / q.parts && q.answer !== given) return `That's one part. You need more than one part: check the top number of the fraction.`;
  }
  const diff = Math.abs(given - q.answer);
  if (diff === 10 || diff === 100) return `Close! Check your ${diff === 10 ? 'tens' : 'hundreds'}: one of them is a little off.`;
  if (diff === 1 || diff === 2) return 'So close! Check your counting or the last step again.';
  if (given > q.answer * 3 && q.answer > 0) return 'That one is much bigger than it should be. Does it make sense?';
  return null;
}

// ---------- spelling ----------
// [word, clue, sentence with ___, the tricky part]
export const WORDS = {
  1: [
    ['because', 'the reason for something', 'I took an umbrella ___ it was raining.', 'b-e-c-AUSE: "cause" at the end'],
    ['friend', 'someone you like to play with', 'My ___ came over to play.', 'fr-IE-nd: "i" before "e"'],
    ['people', 'lots of persons', 'Many ___ were at the park.', 'peo-ple: the "eo" is the surprise'],
    ['little', 'not big', 'A ___ mouse hid in the box.', 'lit-TLE: double t'],
    ['about', 'on the subject of', 'This book is ___ dinosaurs.', 'a-BOUT'],
    ['house', 'where you live', 'We painted our ___ yellow.', 'h-OU-se: ends with a silent "e"'],
    ['again', 'one more time', 'Please say it ___.', 'a-GAIN'],
    ['said', 'spoke', 'Mum ___ dinner is ready.', 's-AI-d: "ai" says "e"'],
    ['water', 'you drink it', 'I drank a glass of ___.', 'w-A-ter'],
    ['thought', 'what you did in your head', 'I ___ about it all day.', 'th-OUGH-t: "ough" says "aw"'],
  ],
  2: [
    ['beautiful', 'very pretty', 'The sunset was ___.', 'BEAU-ti-ful: "beau" at the start, "ful" with one l'],
    ['different', 'not the same', 'Cats and dogs are ___.', 'dif-fer-ent: double f'],
    ['favourite', 'the one you like best', 'Pizza is my ___ food.', 'fav-OUR-ite'],
    ['mountain', 'a very tall hill', 'We climbed a big ___.', 'moun-tain: ends in "ain"'],
    ['believe', 'to think something is true', 'I ___ in you.', 'bel-IE-ve: "i" before "e"'],
    ['surprise', 'something you did not expect', 'The party was a ___!', 'sur-PRISE: sur + prise'],
    ['wednesday', 'the middle of the week', 'We have swimming on ___.', 'WED-nes-day: say "wed-nes-day"'],
    ['strange', 'odd', 'I heard a ___ noise.', 'st-RANGE'],
    ['library', 'a place full of books', 'I borrowed a book from the ___.', 'LI-BRA-ry: "bra" in the middle'],
    ['journey', 'a long trip', 'The ___ took two hours.', 'jour-NEY'],
  ],
  3: [
    ['necessary', 'you must have it', 'Water is ___ for life.', 'one Collar, two Sleeves: 1 c, 2 s'],
    ['separate', 'apart from each other', 'Please ___ the colors.', 'sep-A-rate: "a rat" in the middle'],
    ['environment', 'the world around us', 'We should look after the ___.', 'envi-RON-ment: the "n" before "m"'],
    ['experience', 'something that happened to you', 'Riding a horse was a great ___.', 'ex-PERI-ence'],
    ['knowledge', 'what you know', 'Reading builds your ___.', 'KNOW-ledge: silent k'],
    ['remember', 'not forget', 'Please ___ your lunch.', 're-MEM-ber: double m'],
    ['interesting', 'it keeps you curious', 'That was an ___ story.', 'IN-ter-est-ing'],
    ['disappear', 'to vanish', 'The magician made the coin ___.', 'dis-AP-pear: one s, two p'],
    ['guarantee', 'a promise', 'The toy has a one-year ___.', 'GUAR-an-tee'],
    ['neighbour', 'someone who lives next door', 'Our ___ has a friendly dog.', 'neigh-BOUR: "eigh" says "ay"'],
  ],
  4: [
    ['accommodate', 'to make room for', 'The hotel can ___ forty guests.', 'two c, two m'],
    ['conscience', 'your inner sense of right and wrong', 'My ___ told me to tell the truth.', 'CON-science: "science" inside'],
    ['embarrass', 'to make someone feel shy', 'Please don\'t ___ me.', 'two r, two s'],
    ['rhythm', 'the beat of music', 'The drummer kept a steady ___.', 'rhy-thm: no vowels but y'],
    ['occurrence', 'something that happens', 'Rain here is a common ___.', 'two c, two r'],
    ['parliament', 'where laws are made', 'The leader spoke in ___.', 'par-LIA-ment: "liam" in the middle'],
    ['temperature', 'how hot or cold', 'The ___ dropped at night.', 'tem-PER-a-ture'],
    ['definitely', 'for sure', 'I will ___ be there.', 'de-FIN-ite-ly: "finite" inside'],
    ['immediately', 'right now', 'Please come ___.', 'im-ME-di-ate-ly: double m'],
    ['independent', 'doing things by yourself', 'She is very ___.', 'inde-PEND-ent: ends in "ent"'],
  ],
};

export function spellingQuestion(level, r = Math.random, avoid = []) {
  const L = Math.max(1, Math.min(MAX_LEVEL.spelling, level));
  const list = WORDS[L].filter((w) => !avoid.includes(w[0]));
  const [word, clue, sentence, tip] = pick(r, list.length ? list : WORDS[L]);
  return { skill: 'spelling', topic: `level ${L}`, level: L, word, answerText: word, prompt: sentence, clue, hint: `It starts with "${word[0].toUpperCase()}" and has ${word.length} letters.`, why: `${word.split('').join('-')}. Tricky part: ${tip}.`, tip, length: word.length };
}

export function spellingMistake(q, given) {
  const word = q.word;
  const g = String(given ?? '').trim().toLowerCase();
  if (!g) return 'Type the word you hear.';
  if (g.length === word.length && [...g].sort().join('') === [...word].sort().join('')) return 'You have all the right letters! Two of them are swapped. Check the order.';
  if (g.length < word.length) return `Nearly! A letter is missing. The word has ${word.length} letters and yours has ${g.length}. Tricky part: ${q.tip}.`;
  if (g.length > word.length) return `Nearly! You have one too many letters. The word has ${word.length}. Tricky part: ${q.tip}.`;
  const wrong = [...word].reduce((n, c, i) => n + (c === g[i] ? 0 : 1), 0);
  return wrong <= 2 ? `So close! Just ${wrong === 1 ? 'one letter is' : 'two letters are'} wrong. Tricky part: ${q.tip}.` : `Not quite. Sound it out slowly. It starts with "${word[0].toUpperCase()}". Tricky part: ${q.tip}.`;
}

// ---------- levels that follow the child ----------
export const freshSkill = (level = 1) => ({ level, streak: 0, recent: [], attempts: 0, correct: 0, stars: 0, tries: 0, topics: {}, words: [] });

// results: recent right/wrong flags at this level. Three right in a row and
// four of the last five up; at most one right in the last four down.
export function nextLevel(skill, level, recent, streak) {
  const max = MAX_LEVEL[skill];
  const last5 = recent.slice(-5);
  if (level < max && streak >= 3 && last5.length >= 5 && last5.filter(Boolean).length >= 4) return level + 1;
  if (level < max && streak >= 5 && last5.length < 5) return level + 1; // a strong start moves up sooner
  const last4 = recent.slice(-4);
  if (level > 1 && last4.length === 4 && last4.filter(Boolean).length <= 1) return level - 1;
  return level;
}

// A new question after this child's progress; avoids the last few words.
export function newQuestion(skill, state, r = Math.random) {
  return skill === 'maths' ? mathsQuestion(state.level, r) : spellingQuestion(state.level, r, state.words.slice(-5));
}

// Marks an answer: { state, result }. `pending` is { question, tries, hinted }.
// First wrong: a hint that names the mistake and one retry. Second wrong:
// the answer and why. Stars: one for a right answer (a second try counts too);
// "tries" counts every question the child had a go at.
export function markAnswer(state, pending, text) {
  const q = pending.question;
  const isMaths = q.skill === 'maths';
  const given = isMaths ? parseNumber(text) : String(text ?? '').trim().toLowerCase();
  const right = isMaths ? given !== null && Math.abs(given - q.answer) < 1e-9 : given === q.word;
  const next = { ...state, topics: { ...state.topics }, recent: [...state.recent] };
  const topic = (next.topics[q.topic] = { ...(next.topics[q.topic] || { ok: 0, n: 0 }) });
  if (right) {
    const first = pending.tries === 0;
    next.attempts++; next.correct++; next.stars++; next.tries++;
    next.streak++;
    topic.n++; topic.ok++;
    next.recent.push(first); next.recent = next.recent.slice(-8);
    if (!isMaths) next.words = [...next.words, q.word].slice(-12);
    const before = next.level;
    next.level = nextLevel(q.skill, next.level, next.recent, next.streak);
    if (next.level !== before) { next.recent = []; next.streak = 0; }
    return { state: next, result: { correct: true, first, leveledUp: next.level > before, level: next.level, stars: next.stars, streak: next.streak, note: first ? null : 'You got it on the second try. That is real effort!' } };
  }
  if (pending.tries === 0) {
    const mistake = isMaths ? mathsMistake(q, given) : spellingMistake(q, given);
    return { state, result: { correct: false, retry: true, hint: mistake || q.hint, level: next.level, stars: next.stars } };
  }
  next.attempts++; next.tries++; next.streak = 0;
  topic.n++;
  next.recent.push(false); next.recent = next.recent.slice(-8);
  if (!isMaths) next.words = [...next.words, q.word].slice(-12);
  const before = next.level;
  next.level = nextLevel(q.skill, next.level, next.recent, next.streak);
  if (next.level !== before) { next.recent = []; next.streak = 0; }
  return { state: next, result: { correct: false, retry: false, reveal: isMaths ? String(q.answer) : q.word, why: q.why, levelDown: next.level < before, level: next.level, stars: next.stars } };
}

// ---------- what a grown-up sees ----------
export function summarize(state) {
  const out = {};
  for (const skill of SKILLS) {
    const s = state[skill];
    if (!s) { out[skill] = null; continue; }
    out[skill] = {
      level: s.level, maxLevel: MAX_LEVEL[skill], attempts: s.attempts, stars: s.stars,
      accuracy: s.attempts ? Math.round((s.correct / s.attempts) * 100) : null,
      struggles: Object.entries(s.topics).filter(([, t]) => t.n >= 3 && t.ok / t.n < 0.6).map(([name, t]) => ({ topic: name, accuracy: Math.round((t.ok / t.n) * 100) })),
    };
  }
  return out;
}

// ---------- persistence (kept apart from the grown-up's files) ----------
let file = null;
export function initPractice(dataDir) { file = path.join(dataDir, 'kids-practice.json'); }
export const readProgress = () => readJson(file, {});
export const saveProgress = (all) => writeJson(file, all);
export function skillState(all, skill, age = 10) {
  return all[skill] || freshSkill(Math.min(MAX_LEVEL[skill], START_LEVEL[age] ?? 1));
}
