// Prediction text in the chat box: a faded continuation of what you are typing, taken from what you have typed before (your own
// messages in every chat) and from common words. Tab takes all of it, → at the end takes the next word, Esc hides it. Nothing is
// sent anywhere and no model runs: it is worked out on this computer as you type, in well under a millisecond.
// Settings → Chat: "Prediction text in the chat box" (predictText, on by default).

const COMMON = `the be to of and a in that have it for not on with he as you do at this but his by from they we say her she or an will my one
all would there their what so up out if about who get which go me when make can like time no just him know take people into year your
good some could them see other than then now look only come its over think also back after use two how our work first well way even new
want because any these give day most us is are was were has had been am does did please thanks thank help write create build make fix
explain show tell find open close run test add remove change update check list summarize translate compare plan file files folder code
function page website app game script project document email message question answer idea ideas example examples problem error errors
working today tomorrow yesterday morning afternoon evening week month why where when what's it's i'm don't can't won't let's could should
would something anything everything nothing more less better best simple quick short long again still also really very much many`
  .split(/\s+/).filter(Boolean);

const words = (s) => String(s || '').toLowerCase().match(/[\p{L}\p{N}'’-]+/gu) || [];

// Learns from past messages (newest first): whole messages for phrase completion, word counts and which word follows which.
export function createPredictor(messages = [], { max = 600 } = {}) {
  const phrases = [];
  const seen = new Set();
  const freq = new Map();
  const next = new Map();
  const add = (w, n = 1) => freq.set(w, (freq.get(w) || 0) + n);
  COMMON.forEach((w, i) => add(w, Math.max(1, 3 - Math.floor(i / 80)) * 0.5));
  for (const raw of messages.slice(0, max)) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 400) continue;
    const key = text.toLowerCase();
    if (!seen.has(key)) { seen.add(key); phrases.push(text); }
    const ws = words(text);
    ws.forEach((w, i) => {
      add(w, 2);
      if (i) { const m = next.get(ws[i - 1]) || new Map(); m.set(w, (m.get(w) || 0) + 1); next.set(ws[i - 1], m); }
    });
  }
  const best = (map, ok) => { let top = null; let n = 0; for (const [w, c] of map) if (c > n && ok(w)) { top = w; n = c; } return top; };

  // The rest of what you are typing, or '' (the faded text after the cursor).
  return function predict(input) {
    const text = String(input || '');
    if (text.length < 2 || text.startsWith('/') || /\n/.test(text)) return '';
    const low = text.toLowerCase();
    // 1. Something you typed before that starts the same way (from 4 letters on).
    if (text.trim().length >= 4) {
      const hit = phrases.find((p) => p.length > text.length && p.toLowerCase().startsWith(low));
      if (hit) return hit.slice(text.length);
    }
    const m = text.match(/([\p{L}\p{N}'’-]+)$/u);
    // 2. The word being typed, completed (from 2 letters on).
    if (m) {
      const part = m[1].toLowerCase();
      if (part.length < 2) return '';
      const prev = words(text.slice(0, -m[1].length)).at(-1);
      const after = prev && next.get(prev);
      const word = (after && best(after, (w) => w.length > part.length && w.startsWith(part))) || best(freq, (w) => w.length > part.length && w.startsWith(part));
      if (!word) return '';
      const rest = word.slice(part.length);
      return m[1] === m[1].toUpperCase() && m[1].length > 1 ? rest.toUpperCase() : rest;
    }
    // 3. After a space: the word you usually write next.
    if (/\s$/.test(text)) {
      const prev = words(text).at(-1);
      const after = prev && next.get(prev);
      if (after) { const w = best(after, () => true); if (w && after.get(w) >= 2) return w; }
    }
    return '';
  };
}

// What → takes: the next word of the prediction (with the space before it).
export function firstWord(rest) {
  const m = String(rest || '').match(/^\s*\S+/);
  return m ? m[0] : '';
}
