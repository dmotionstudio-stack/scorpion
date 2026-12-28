// Voice copying, the parts that are plain functions: the text a person reads aloud to add their voice, the check that they really read
// it, how a long text is cut into pieces the speech model can say, and the sound file. Tested in test/voice-copy.test.js.

// Said by everyone who adds a voice. Reading it aloud is the permission: a voice cannot be added from someone else's recording.
export const CONSENT = 'This is my own voice, and I allow Scorpion to make a copy of it on this computer.';
const LINES = [
  'The morning train was late again, so we walked along the river and talked about the weather.',
  'My neighbor keeps seven orange chickens in a small garden behind the blue house.',
  'Please put the heavy boxes near the window, and leave the kitchen door open.',
  'She bought fresh bread, two bottles of water and a yellow umbrella at the market.',
  'Every summer the children build a wooden boat and sail it across the quiet lake.',
  'The old clock on the wall is ten minutes fast, but nobody wants to change it.',
  'He played the guitar softly while the rain was falling on the roof.',
  'We found a green notebook under the table, full of drawings of birds and mountains.',
  'Turn left after the bridge, then follow the narrow road until you see the school.',
  'The doctor smiled, closed the big brown bag and asked for a cup of coffee.',
  'Our team finished the work on Thursday, just before the electricity went out.',
  'A gray cat jumped over the fence and chased a leaf across the empty street.',
];
// Three lines nobody can know beforehand, after the permission.
export function passage(random = Math.random) {
  const left = [...LINES];
  const picked = Array.from({ length: 3 }, () => left.splice(Math.min(left.length - 1, Math.floor(random() * left.length)), 1)[0]);
  return [CONSENT, ...picked];
}

const wordsOf = (t) => String(t || '').toLowerCase().replace(/[’']/g, '').match(/[\p{L}\p{N}]+/gu) || [];
// Which share of the words of `want` was said, in that order (0 to 1).
export function wordsHeard(want, heard) {
  const a = wordsOf(want), b = wordsOf(heard);
  if (!a.length) return 1;
  let row = new Array(b.length + 1).fill(0);
  for (const w of a) {
    const next = [0];
    for (let j = 1; j <= b.length; j++) next[j] = b[j - 1] === w ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]);
    row = next;
  }
  return row[b.length] / a.length;
}
// Speech recognition mishears a word here and there, more with an accent: most of it is enough, but of each part apart.
export const readAloud = (lines, heard) => wordsHeard(lines[0], heard) >= 0.6 && wordsHeard(lines.slice(1).join(' '), heard) >= 0.6;

export const MAX_TEXT = 20_000; // about 20 minutes of speech
const MAX_PIECE = 260; // the model says about 40 seconds at most in one go
// Text → [{ text, pause }]: whole sentences, short ones together, a long one cut at a comma or a space. pause: seconds of quiet after it.
export function speechPieces(text) {
  const out = [];
  for (const para of String(text || '').split(/\n\s*\n|\r?\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    let cur = '';
    const push = () => { if (cur) out.push({ text: cur, pause: 0.25 }); cur = ''; };
    for (let s of para.match(/[^.!?…]+(?:[.!?…]+["')\]”’]*(?=\s|$)|[.!?…]+(?=\S)|$)|[.!?…]+/g)?.reduce(joinInside, []) || []) {
      s = s.trim();
      while (s.length > MAX_PIECE) {
        const part = s.slice(0, MAX_PIECE);
        const at = Math.max(part.lastIndexOf(', '), part.lastIndexOf('; '), part.lastIndexOf(': '));
        const cut = at > 80 ? at + 1 : part.lastIndexOf(' ') > 0 ? part.lastIndexOf(' ') : MAX_PIECE;
        push();
        out.push({ text: s.slice(0, cut).trim(), pause: 0.05 });
        s = s.slice(cut).trim();
      }
      if (!s) continue;
      if (cur && cur.length + s.length + 1 > MAX_PIECE) push();
      cur = cur ? `${cur} ${s}` : s;
    }
    push();
    if (out.length) out[out.length - 1].pause = 0.6;
  }
  return out.filter((p) => /[\p{L}\p{N}]/u.test(p.text));
}
// "3.5" and "scorpion.ai" are not two sentences: a piece that did not end before a space belongs to the next one.
function joinInside(list, s) {
  const last = list.at(-1);
  if (last !== undefined && !/^\s/.test(s) && /[.!?…]$/.test(last)) list[list.length - 1] = last + s;
  else list.push(s);
  return list;
}

// The model reads English only: text mostly in another alphabet comes out as noise.
export function looksReadable(text) {
  const letters = String(text || '').match(/\p{L}/gu) || [];
  return letters.length > 0 && letters.filter((c) => /\p{Script=Latin}/u.test(c)).length / letters.length > 0.8;
}

// ---------- the sound file ----------
export const AI_MARK = 'AI-generated speech, made with Scorpion from a copied voice.';
function chunk(id, body) {
  const pad = body.length & 1;
  const b = Buffer.alloc(8 + body.length + pad);
  b.write(id, 0, 'latin1'); b.writeUInt32LE(body.length, 4); body.copy(b, 8);
  return b;
}
// Everything of a WAV file before the samples (16-bit mono). With a mark, the file itself says it was made by AI (its comment and software tags).
export function wavHeader(samples, sampleRate, mark = '') {
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0); fmt.writeUInt16LE(1, 2); fmt.writeUInt32LE(sampleRate, 4); fmt.writeUInt32LE(sampleRate * 2, 8); fmt.writeUInt16LE(2, 12); fmt.writeUInt16LE(16, 14);
  const z = (s) => Buffer.from(`${s}\0`, 'latin1');
  const info = mark ? chunk('LIST', Buffer.concat([Buffer.from('INFO', 'latin1'), chunk('ICMT', z(mark)), chunk('ISFT', z('Scorpion')), chunk('IGNR', z('AI-generated speech'))])) : Buffer.alloc(0);
  const head = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVE', 'latin1'), chunk('fmt ', fmt), info, Buffer.from('data\0\0\0\0', 'latin1')]);
  head.writeUInt32LE(head.length - 8 + samples * 2, 4);
  head.writeUInt32LE(samples * 2, head.length - 4);
  return head;
}
export function pcm16(audio) {
  const b = Buffer.alloc(audio.length * 2);
  for (let i = 0; i < audio.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, audio[i])) * 32767), i * 2);
  return b;
}
// A 16-bit mono WAV of ours, back to samples.
export function readWav(buf) {
  let at = 12, sampleRate = 0;
  while (at + 8 <= buf.length) {
    const id = buf.toString('latin1', at, at + 4), size = buf.readUInt32LE(at + 4);
    if (id === 'fmt ') sampleRate = buf.readUInt32LE(at + 12);
    if (id === 'data') {
      const n = Math.min(size, buf.length - at - 8) >> 1;
      return { sampleRate, audio: Float32Array.from({ length: n }, (_, i) => buf.readInt16LE(at + 8 + i * 2) / 32768) };
    }
    at += 8 + size + (size & 1);
  }
  throw new Error('This is not a sound file I can read.');
}
export function resample(x, from, to) {
  if (from === to) return x;
  const n = Math.floor((x.length * to) / from), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = (i * from) / to, k = Math.floor(p), f = p - k; y[i] = x[k] * (1 - f) + (x[k + 1] ?? x[k]) * f; }
  return y;
}
// Without the quiet before the first and after the last word.
export function trimQuiet(x, rate, floor = 0.012) {
  let a = 0, b = x.length;
  while (a < b && Math.abs(x[a]) < floor) a++;
  while (b > a && Math.abs(x[b - 1]) < floor) b--;
  if (a >= b) return x.subarray(0, 0);
  const edge = Math.round(rate * 0.1);
  return x.subarray(Math.max(0, a - edge), Math.min(x.length, b + edge));
}
