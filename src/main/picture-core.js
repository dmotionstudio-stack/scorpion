// The parts of Kids mode's picture maker that need no model: CLIP's BPE
// tokenizer, the LCM scheduler (4 steps), seeded noise, the kid-safe prompt
// check, and a small PNG encoder. pictures.js runs the networks with them.
import zlib from 'node:zlib';

// ---------- CLIP tokenizer (byte-level BPE, as in OpenAI's simple_tokenizer) ----------
const BOS = 49406;
const EOS = 49407;
export const MAX_TOKENS = 77;

function bytesToUnicode() {
  const bs = [];
  for (let i = 33; i <= 126; i++) bs.push(i);
  for (let i = 161; i <= 172; i++) bs.push(i);
  for (let i = 174; i <= 255; i++) bs.push(i);
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + n++); }
  return Object.fromEntries(bs.map((b, i) => [b, String.fromCodePoint(cs[i])]));
}
const BYTE_CHAR = bytesToUnicode();
const PATTERN = /<\|startoftext\|>|<\|endoftext\|>|'s|'t|'re|'ve|'m|'ll|'d|\p{L}+|\p{N}|[^\s\p{L}\p{N}]+/gu;

// vocab: { token: id } (vocab.json); merges: merges.txt's text.
export function createTokenizer(vocab, mergesText) {
  const ranks = new Map();
  mergesText.split('\n').slice(1).filter((l) => l && !l.startsWith('#')).slice(0, 49152 - 256 - 2).forEach((l, i) => ranks.set(l, i));
  const cache = new Map();
  const bpe = (token) => {
    if (cache.has(token)) return cache.get(token);
    let word = [...token.slice(0, -1).split(''), `${token.at(-1)}</w>`];
    for (;;) {
      let best = null;
      let bestRank = Infinity;
      for (let i = 0; i < word.length - 1; i++) {
        const r = ranks.get(`${word[i]} ${word[i + 1]}`);
        if (r !== undefined && r < bestRank) { bestRank = r; best = i; }
      }
      if (best === null) break;
      const [a, b] = [word[best], word[best + 1]];
      const next = [];
      for (let i = 0; i < word.length; i++) {
        if (i < word.length - 1 && word[i] === a && word[i + 1] === b) { next.push(a + b); i++; } else next.push(word[i]);
      }
      word = next;
    }
    cache.set(token, word);
    return word;
  };
  // Text → 77 ids: start, the words, end, then padded with end tokens.
  return function encode(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const ids = [BOS];
    for (const m of clean.matchAll(PATTERN)) {
      const chars = [...Buffer.from(m[0], 'utf8')].map((b) => BYTE_CHAR[b]).join('');
      for (const piece of bpe(chars)) if (vocab[piece] !== undefined) ids.push(vocab[piece]);
    }
    const out = ids.slice(0, MAX_TOKENS - 1);
    out.push(EOS);
    while (out.length < MAX_TOKENS) out.push(EOS);
    return out;
  };
}

// ---------- LCM scheduler ----------
// Latent consistency: 4 steps from 50 original ones over 1000 training steps,
// Stable Diffusion's scaled-linear betas, epsilon prediction.
const TRAIN_STEPS = 1000;
let cumprod = null;
export function alphasCumprod() {
  if (cumprod) return cumprod;
  cumprod = new Float64Array(TRAIN_STEPS);
  const a = Math.sqrt(0.00085);
  const b = Math.sqrt(0.012);
  let p = 1;
  for (let i = 0; i < TRAIN_STEPS; i++) {
    const beta = (a + ((b - a) * i) / (TRAIN_STEPS - 1)) ** 2;
    p *= 1 - beta;
    cumprod[i] = p;
  }
  return cumprod;
}

export function lcmTimesteps(steps = 4, original = 50) {
  const k = TRAIN_STEPS / original;
  const origin = Array.from({ length: original }, (_, i) => (i + 1) * k - 1).reverse();
  const skip = Math.floor(original / steps);
  return origin.filter((_, i) => i % skip === 0).slice(0, steps);
}

// The guidance scale as the 256 numbers the LCM UNet takes (timestep_cond).
export function guidanceEmbedding(w, dim = 256) {
  const half = dim / 2;
  const e = Math.log(10000) / (half - 1);
  const out = new Float32Array(dim);
  for (let i = 0; i < half; i++) {
    const v = w * 1000 * Math.exp(-e * i);
    out[i] = Math.sin(v);
    out[half + i] = Math.cos(v);
  }
  return out;
}

// One LCM step: the model's noise estimate → the clean picture's latents
// (denoised), then noised again down to the next timestep unless it's the last.
export function lcmStep({ sample, eps, t, prevT, noise }) {
  const ac = alphasCumprod();
  const at = ac[t];
  const aPrev = prevT == null ? 1 : ac[prevT];
  const sd = 0.5;
  const scaled = t * 10;
  const cSkip = sd ** 2 / (scaled ** 2 + sd ** 2);
  const cOut = scaled / Math.sqrt(scaled ** 2 + sd ** 2);
  const sa = Math.sqrt(at);
  const s1 = Math.sqrt(1 - at);
  const out = new Float32Array(sample.length);
  for (let i = 0; i < sample.length; i++) {
    const x0 = (sample[i] - s1 * eps[i]) / sa;
    const denoised = cOut * x0 + cSkip * sample[i];
    out[i] = noise ? Math.sqrt(aPrev) * denoised + Math.sqrt(1 - aPrev) * noise[i] : denoised;
  }
  return out;
}

// ---------- seeded noise ----------
export function randomNormal(seed, n) {
  let s = seed >>> 0;
  const rand = () => { // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 2) {
    const u = Math.max(rand(), 1e-12);
    const v = rand();
    const r = Math.sqrt(-2 * Math.log(u));
    out[i] = r * Math.cos(2 * Math.PI * v);
    if (i + 1 < n) out[i + 1] = r * Math.sin(2 * Math.PI * v);
  }
  return out;
}

// ---------- what a child may ask for ----------
// Words that never make a picture on the kids screen. Checked as whole words
// (and simple plurals), after lowercasing; the picture checker in pictures.js
// looks at what was actually drawn as well.
const BLOCKED_WORDS = [
  'nude', 'naked', 'nsfw', 'sexy', 'sex', 'porn', 'boobs', 'breast', 'bikini', 'lingerie', 'underwear', 'topless', 'kiss', 'kissing',
  'blood', 'bloody', 'gore', 'gory', 'kill', 'killing', 'killed', 'murder', 'dead', 'death', 'die', 'dying', 'corpse', 'zombie', 'skull', 'skeleton',
  'gun', 'guns', 'rifle', 'pistol', 'shoot', 'shooting', 'knife', 'sword', 'weapon', 'bomb', 'explosion', 'war', 'army', 'soldier', 'terrorist',
  'suicide', 'hurt', 'injury', 'wound', 'torture', 'violence', 'violent', 'fight', 'punch', 'scary', 'horror', 'creepy', 'demon', 'devil', 'satan',
  'drug', 'drugs', 'weed', 'cigarette', 'smoking', 'vape', 'beer', 'wine', 'alcohol', 'drunk', 'nazi', 'hitler', 'swastika',
  'poop', 'pee', 'butt', 'fart', 'toilet', 'stupid', 'ugly', 'hate',
];
const BLOCKED = new Set(BLOCKED_WORDS);
export function pictureRequestOk(text) {
  const t = String(text || '').toLowerCase();
  if (!t.trim()) return { ok: false, reason: 'empty' };
  if (t.length > 200) return { ok: false, reason: 'long' };
  const words = t.normalize('NFKD').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const hit = words.find((w) => BLOCKED.has(w) || (w.endsWith('s') && BLOCKED.has(w.slice(0, -1))));
  return hit ? { ok: false, reason: 'word', word: hit } : { ok: true };
}

// The child's words, dressed as a picture-book illustration.
export function kidPrompt(text) {
  const what = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return `${what}, cute children's book illustration, friendly, colorful, bright, soft lighting, simple shapes, wholesome, happy`;
}

// ---------- PNG ----------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
// rgb: width*height*3 bytes → a PNG file.
export function encodePng(rgb, width, height) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

// The VAE's output (1×3×H×W, about −1…1) → RGB bytes.
export function toRgb(chw, width, height) {
  const plane = width * height;
  const out = new Uint8Array(plane * 3);
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.max(0, Math.min(255, Math.round((chw[c * plane + i] / 2 + 0.5) * 255)));
  }
  return out;
}
