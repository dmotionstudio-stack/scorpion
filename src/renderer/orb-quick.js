// Scorpion Voice: answers that need no model, so they come back at once: sums, "how many km is 26 miles", thanks, who are you,
// "what day is tomorrow". English only (other languages go to the model). Anything it is not sure of returns null and the model answers.

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BIG = { hundred: 100, thousand: 1000, million: 1000000 };
const isNumWord = (w) => w in ONES || w in TENS || w in BIG;

// What was said, in plain words: symbols spelled out, decimals kept ("3.5"), the rest of the punctuation gone.
function norm(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/\u00d7/g, ' times ').replace(/\u00f7/g, ' divided by ').replace(/%/g, ' percent ').replace(/\+/g, ' plus ')
    .replace(/(\d)\s*[x*]\s*(?=\d)/g, '$1 times ').replace(/(\d)\s*\/\s*(?=\d)/g, '$1 divided by ').replace(/(\d)\s*-\s*(?=\d)/g, '$1 minus ')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/[^a-z0-9.' ]+/g, ' ').replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
}

// "forty seven" -> 47, "two hundred and five" -> 205, "three thousand" -> 3000, "twelve point five" -> 12.5
function numberWords(s) {
  const words = s.split(' ');
  const out = [];
  for (let i = 0; i < words.length; i++) {
    if (!isNumWord(words[i])) { out.push(words[i]); continue; }
    let total = 0, cur = 0;
    for (; i < words.length; i++) {
      const x = words[i];
      if (x in ONES) cur += ONES[x];
      else if (x in TENS) cur += TENS[x];
      else if (x === 'hundred') cur = (cur || 1) * 100;
      else if (x === 'thousand' || x === 'million') { total += (cur || 1) * BIG[x]; cur = 0; }
      else if (x === 'and' && isNumWord(words[i + 1] || '') && !(words[i + 1] in BIG) && cur >= 100) continue;
      else break;
    }
    i--;
    out.push(String(total + cur));
  }
  return out.join(' ').replace(/(\d+) point (\d+)/g, (m, a, b) => `${a}.${b}`);
}

const sayNumber = (n) => {
  if (!Number.isFinite(n) || Math.abs(n) > 1e15) return null;
  return (Math.round(n * 1e4) / 1e4).toLocaleString('en-US', { maximumFractionDigits: 4 });
};

// Numbers and + - * / only; times and divide before plus and minus. Never eval.
function sum(tokens) {
  if (!tokens.length || tokens.length > 15) return null;
  const nums = [], ops = [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const apply = () => { const b = nums.pop(), a = nums.pop(), o = ops.pop(); nums.push(o === '+' ? a + b : o === '-' ? a - b : o === '*' ? a * b : a / b); };
  let wantNumber = true;
  for (const k of tokens) {
    const isNum = /^\d/.test(k);
    if (wantNumber !== isNum) return null;
    if (isNum) nums.push(Number(k));
    else { while (ops.length && prec[ops[ops.length - 1]] >= prec[k]) apply(); ops.push(k); }
    wantNumber = !isNum;
  }
  if (wantNumber) return null;
  while (ops.length) apply();
  return Number.isFinite(nums[0]) ? nums[0] : null;
}
const OPS = { plus: '+', minus: '-', times: '*', 'multiplied by': '*', 'divided by': '/', over: '/', 'take away': '-' };

function mathAnswer(t) {
  const m = t.match(/^(?:what(?:'s| is)|how much is|calculate|compute|work out)\s+(.+)$/);
  if (!m) return null;
  const body = numberWords(m[1]);
  const pc = body.match(/^(\d+(?:\.\d+)?) percent of (\d+(?:\.\d+)?)$/);
  if (pc) { const v = sayNumber(Number(pc[1]) * Number(pc[2]) / 100); return v && `${v}.`; }
  const sq = body.match(/^(?:the )?square root of (\d+(?:\.\d+)?)$/);
  if (sq) { const v = sayNumber(Math.sqrt(Number(sq[1]))); return v && `${v}.`; }
  const tokens = body.replace(/multiplied by|divided by|take away/g, (w) => w.replace(' ', '_')).split(' ')
    .map((w) => (w.replace('_', ' ') in OPS ? OPS[w.replace('_', ' ')] : w));
  if (tokens.some((k) => !/^\d+(?:\.\d+)?$/.test(k) && !/^[+\-*/]$/.test(k))) return null;
  if (!tokens.some((k) => /^[+\-*/]$/.test(k))) return null; // a bare number is not a sum
  const v = sum(tokens);
  if (v === null) return null;
  const say = sayNumber(v);
  return say && `${say}.`;
}

// [size in the base unit, how to say it]
const UNITS = {
  length: { mm: [0.001, 'millimetres'], millimetre: [0.001, 'millimetres'], millimeter: [0.001, 'millimetres'], cm: [0.01, 'centimetres'], centimetre: [0.01, 'centimetres'], centimeter: [0.01, 'centimetres'], m: [1, 'metres'], metre: [1, 'metres'], meter: [1, 'metres'], km: [1000, 'kilometres'], kilometre: [1000, 'kilometres'], kilometer: [1000, 'kilometres'], inch: [0.0254, 'inches'], inches: [0.0254, 'inches'], foot: [0.3048, 'feet'], feet: [0.3048, 'feet'], ft: [0.3048, 'feet'], yard: [0.9144, 'yards'], yd: [0.9144, 'yards'], mile: [1609.344, 'miles'], mi: [1609.344, 'miles'] },
  mass: { mg: [0.000001, 'milligrams'], gram: [0.001, 'grams'], g: [0.001, 'grams'], kg: [1, 'kilograms'], kilogram: [1, 'kilograms'], kilo: [1, 'kilograms'], ounce: [0.0283495, 'ounces'], oz: [0.0283495, 'ounces'], pound: [0.45359237, 'pounds'], lb: [0.45359237, 'pounds'], lbs: [0.45359237, 'pounds'] },
  volume: { ml: [0.001, 'millilitres'], millilitre: [0.001, 'millilitres'], milliliter: [0.001, 'millilitres'], litre: [1, 'litres'], liter: [1, 'litres'], l: [1, 'litres'], gallon: [3.785411784, 'US gallons'], gal: [3.785411784, 'US gallons'], cup: [0.2365882, 'cups'], quart: [0.946353, 'quarts'], pint: [0.473176, 'pints'] },
};
const TEMPS = { celsius: 'c', centigrade: 'c', fahrenheit: 'f', kelvin: 'k', c: 'c', f: 'f', k: 'k' };
const TEMP_NAME = { c: 'degrees Celsius', f: 'degrees Fahrenheit', k: 'kelvin' };
const singular = (w) => (w in TEMPS ? w : w === 'inches' || w === 'feet' || w === 'lbs' ? w : w.replace(/s$/, ''));
function findUnit(word) {
  const w = singular(word);
  for (const [kind, table] of Object.entries(UNITS)) if (table[w]) return { kind, size: table[w][0], name: table[w][1] };
  return null;
}
const NUM = '(-?\\d+(?:\\.\\d+)?)';
const UNIT_FORMS = [
  [new RegExp(`^convert ${NUM} (?:degrees? )?([a-z]+) (?:to|into) (?:degrees? )?([a-z]+)$`), ['v', 'a', 'b']],
  [new RegExp(`^what(?:'s| is) ${NUM} (?:degrees? )?([a-z]+) (?:in|to|into) (?:degrees? )?([a-z]+)$`), ['v', 'a', 'b']],
  [new RegExp(`^how (?:many|much) ([a-z]+) (?:is|are|in) ${NUM} (?:degrees? )?([a-z]+)$`), ['b', 'v', 'a']],
  [new RegExp(`^what(?:'s| is) ${NUM} ([a-z]+) in ([a-z]+)$`), ['v', 'a', 'b']],
];
function unitAnswer(t) {
  const body = numberWords(t);
  for (const [re, order] of UNIT_FORMS) {
    const m = body.match(re);
    if (!m) continue;
    const g = {};
    order.forEach((k, i) => { g[k] = m[i + 1]; });
    const n = Number(g.v);
    const ta = TEMPS[singular(g.a)], tb = TEMPS[singular(g.b)];
    if (ta && tb && ta !== tb && /degree|celsius|centigrade|fahrenheit|kelvin/.test(body)) {
      const c = ta === 'c' ? n : ta === 'f' ? (n - 32) * 5 / 9 : n - 273.15;
      const out = tb === 'c' ? c : tb === 'f' ? c * 9 / 5 + 32 : c + 273.15;
      const s = sayNumber(Math.round(out * 10) / 10);
      return s && `${sayNumber(n)} ${TEMP_NAME[ta]} is ${s} ${TEMP_NAME[tb]}.`;
    }
    const a = findUnit(g.a), b = findUnit(g.b);
    if (!a || !b || a.kind !== b.kind) continue;
    const s = sayNumber(Math.round(n * a.size / b.size * 100) / 100);
    return s && `${sayNumber(n)} ${a.name} is about ${s} ${b.name}.`;
  }
  return null;
}

// Greetings and "how are you": answered at once, in whatever words they come ("how you doing", "how's it going", "what's up", "good morning").
function smallTalk(t, now) {
  if (/^(?:how are you|how you|how r you|how are u|how(?:'s| is| are) (?:it|things|everything|life|you)|how have you been|how do you do|how(?:'s| is) your day)(?: doing| going| today| this morning| this evening| now| these days| so far)?(?: today)?$/.test(t)
    || /^how(?:'s| is) it going(?: today)?$/.test(t)) return "I'm good, thanks. What can I do for you?";
  if (/^(?:what(?:'s| is) up|whats up|sup|what(?:'s| is) new|what(?:'s| is) going on|what you up to|what are you up to)$/.test(t)) return 'Not much. What can I do for you?';
  const hour = now.getHours();
  if (/^(?:good morning|morning)$/.test(t)) return hour < 12 ? 'Good morning! What can I do for you?' : 'Hi! What can I do for you?';
  if (/^(?:good afternoon|afternoon)$/.test(t)) return 'Good afternoon! What can I do for you?';
  if (/^(?:good evening|evening|good night)$/.test(t)) return 'Good evening! What can I do for you?';
  if (/^(?:hello|hi|hey|yo|hello there|hi there|hey there|howdy|greetings|hiya)$/.test(t)) return 'Hi! What can I do for you?';
  if (/^(?:are you there|you there|are you listening|can you hear me|do you hear me|hello are you there|are you awake)$/.test(t)) return "Yes, I'm here and listening.";
  if (/^(?:what can you do|what do you do|what can i ask you|what can i say|help|help me|what are your (?:skills|commands))$/.test(t)) return 'I can open apps, change the volume, move windows, use the screen, do sums, and answer questions. Just ask.';
  if (/^(?:good job|great job|well done|nice work|nice one|awesome|great|perfect|nice|that(?:'s| is) great|you(?:'re| are) (?:great|awesome|the best|smart))$/.test(t)) return 'Thank you!';
  if (/^(?:sorry|my bad|never mind|nevermind|forget it)$/.test(t)) return 'No problem.';
  return null;
}

const DAY = 86400000;
const when = (d) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

// text: what was said. now: a Date (for tests). Returns a sentence to say, or null.
export function quickAnswer(text, { now = new Date(), lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = norm(text).replace(/^(?:hey |ok |okay )?(?:scorpion )?(?:please )?(?:can you |could you )?(?:tell me )?/, '').replace(/ please$/, '').trim();
  if (!t) return null;
  if (/^(?:thanks|thank you|thank you (?:so much|very much)|thanks a lot|cheers|many thanks)$/.test(t)) return "You're welcome.";
  if (/^(?:who are you|what(?:'s| is) your name|what are you)$/.test(t)) return "I'm Scorpion Voice, your assistant on this computer. Everything runs on your machine.";
  const small = smallTalk(t, now);
  if (small) return small;
  if (/^what year is it(?: now)?$|^what(?:'s| is) the year$/.test(t)) return `It's ${now.getFullYear()}.`;
  if (/^what month is it(?: now)?$|^what(?:'s| is) the month$/.test(t)) return `It's ${now.toLocaleDateString('en-US', { month: 'long' })}.`;
  if (/^what(?:'s| is) tomorrow'?s date$|^what day is (?:it )?tomorrow$|^what(?:'s| is) tomorrow$/.test(t)) return `Tomorrow is ${when(new Date(now.getTime() + DAY))}.`;
  if (/^what day was (?:it )?yesterday$|^what(?:'s| is) yesterday'?s date$|^what was yesterday$/.test(t)) return `Yesterday was ${when(new Date(now.getTime() - DAY))}.`;
  return mathAnswer(t) || unitAnswer(t);
}
