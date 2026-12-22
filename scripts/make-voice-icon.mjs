// Generates resources/icon-voice.png (1024x1024): the Scorpion Voice logo, a glowing gold orb with voice bars on a dark tile, in Scorpion's own colours.
// (Scorpion itself keeps the yellow kunai from make-icon.mjs.) Dependency-free: signed-distance shapes, antialiased per pixel.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

const N = 1024;
const px = Buffer.alloc(N * N * 4);
const clamp = (x) => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

const BG_TOP = [30, 28, 24];
const BG_BOTTOM = [10, 10, 9];
const GLOW = [140, 85, 10];
const ORB_HI = [255, 236, 150];
const ORB_MID = [245, 197, 24];
const ORB_LO = [190, 120, 0];
const BAR = [28, 26, 20];
const RING = [245, 197, 24];

const BARS = [0.06, 0.125, 0.185, 0.125, 0.06]; // half-heights, a voice waveform
const ORB_R = 0.255;

for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N, y = (j + 0.5) / N;
    const m = 0.06, r = 0.2;
    const qx = Math.max(Math.abs(x - 0.5) - (0.5 - m - r), 0), qy = Math.max(Math.abs(y - 0.5) - (0.5 - m - r), 0);
    const alpha = clamp(-(Math.hypot(qx, qy) - r) * N);

    let c = mix(BG_TOP, BG_BOTTOM, y);
    const dx = x - 0.5, dy = y - 0.5, d = Math.hypot(dx, dy);
    // soft blue light around the orb
    c = mix(c, GLOW, Math.exp(-(d * d) / 0.045) * 0.5);
    // two sound rings: thin, fading outwards
    for (const [rr, a] of [[0.325, 0.6], [0.385, 0.3]]) c = mix(c, RING, clamp(0.5 - (Math.abs(d - rr) - 0.0065) * N) * a);

    // the orb: a lit sphere, light from the upper left
    const aa = 1.4 / N;
    const inOrb = clamp(0.5 - (d - ORB_R) / aa);
    if (inOrb > 0) {
      const lx = (dx + 0.07) / ORB_R, ly = (dy + 0.09) / ORB_R;
      const lit = clamp(1 - Math.hypot(lx, ly) * 0.82);
      let o = mix(ORB_LO, ORB_MID, clamp(lit * 1.6));
      o = mix(o, ORB_HI, clamp((lit - 0.45) * 1.9));
      c = mix(c, o, inOrb);
      // the voice bars, rounded
      for (let k = 0; k < BARS.length; k++) {
        const bx = 0.5 + (k - 2) * 0.062, h = BARS[k], w = 0.02;
        const qxb = Math.abs(x - bx) - (w - w), qyb = Math.max(Math.abs(y - 0.5) - (h - w), 0);
        const sd = Math.hypot(Math.max(qxb, 0), qyb) - w;
        c = mix(c, BAR, clamp(0.5 - sd / aa) * 0.92 * inOrb);
      }
    }

    const o = (j * N + i) * 4;
    px[o] = Math.round(c[0]); px[o + 1] = Math.round(c[1]); px[o + 2] = Math.round(c[2]); px[o + 3] = Math.round(alpha * 255);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
const raw = Buffer.alloc(N * (N * 4 + 1));
for (let j = 0; j < N; j++) px.copy(raw, j * (N * 4 + 1) + 1, j * N * 4, (j + 1) * N * 4);
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
]);
const out = path.resolve(import.meta.dirname, '..', 'resources', 'icon-voice.png');
fs.writeFileSync(out, png);
console.log(`wrote ${out}`);
