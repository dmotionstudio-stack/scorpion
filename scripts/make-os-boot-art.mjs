// Scorpion OS boot art: the same gold kunai as the app icon (scripts/make-icon.mjs),
// at its own 45-degree angle, on a transparent background, for the boot splash
// (Plymouth), the themed boot menu (GRUB) and the installer slideshow — one logo
// across all three, matching the app icon's shape and angle. It does not move;
// on the boot splash a ring turns around it and a glow behind it breathes.
//   node scripts/make-os-boot-art.mjs           (writes the PNG)
//   node scripts/make-os-boot-art.mjs --check    (exit 1 if the file is missing/invalid)
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const themeDir = path.join(root, 'os/rootfs/usr/share/plymouth/themes/scorpion');
const brandDir = path.join(root, 'os/rootfs/etc/calamares/branding/scorpion');
const check = process.argv.includes('--check');

const YELLOW = [245, 197, 24];
const YELLOW_DARK = [196, 144, 0];
const WRAP = [28, 26, 20];
const clamp = (x) => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// A minimal RGBA PNG encoder (same approach as make-icon.mjs), so there are no
// image dependencies. `shade(x, y) -> [r, g, b, a]` with x, y and a in 0..1.
function png(N, shade, H = N) { // N wide, H high
  const px = Buffer.alloc(N * H * 4);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < N; i++) {
      const [r, g, b, a] = shade((i + 0.5) / N, (j + 0.5) / H);
      const o = (j * N + i) * 4;
      px[o] = Math.round(r); px[o + 1] = Math.round(g); px[o + 2] = Math.round(b); px[o + 3] = Math.round(clamp(a) * 255);
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const by of buf) c = crcTable[(c ^ by) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(H * (N * 4 + 1));
  for (let j = 0; j < H; j++) px.copy(raw, j * (N * 4 + 1) + 1, j * N * 4, (j + 1) * N * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// The kunai, exactly as in the app icon (scripts/make-icon.mjs): the same blade,
// cord-wrapped handle and ring, at the icon's 45-degree angle (tip to the
// top-left), drawn on a transparent background with no tile. Signed distances are
// negative inside, antialiased by one pixel (aa).
const ANGLE = -Math.PI / 4, CX = 0.5, CY = 0.5;
function toLocal(x, y) {
  const dx = x - CX, dy = y - CY;
  const rx = dx * Math.cos(-ANGLE) - dy * Math.sin(-ANGLE);
  const ry = dx * Math.sin(-ANGLE) + dy * Math.cos(-ANGLE);
  return { u: -ry, v: rx }; // u along the blade (up), v across it
}
function blade(u, v) {
  const u0 = 0.06, u1 = 0.43, t = (u - u0) / (u1 - u0);
  if (t < 0 || t > 1) return 1;
  const peak = 0.28, half = 0.115 * (t < peak ? 0.55 + 0.45 * (t / peak) : (1 - t) / (1 - peak));
  return Math.abs(v) - half;
}
const handle = (u, v) => (u < -0.27 || u > 0.07) ? 1 : Math.abs(v) - 0.036;
function ring(u, v) { const d = Math.hypot(u + 0.335, v); return Math.max(d - 0.075, 0.042 - d); }

function kunai(N) {
  const aa = 1.2 / N;
  return (x, y) => {
    const { u, v } = toLocal(x, y);
    const inB = clamp(0.5 - blade(u, v) / aa);
    const inH = clamp(0.5 - handle(u, v) / aa);
    const inR = clamp(0.5 - ring(u, v) / aa);
    let c = [0, 0, 0], a = 0;
    if (inB > 0) { c = v > 0 ? YELLOW : YELLOW_DARK; a = inB; } // bevel: one side lit, one shaded
    if (inH > 0) { const band = Math.sin((u + 0.27) * 110) > 0.2 ? WRAP : YELLOW_DARK; c = mix(c, band, inH / Math.max(a, inH)); a = Math.max(a, inH); }
    if (inR > 0) { c = mix(c, YELLOW, inR / Math.max(a, inR)); a = Math.max(a, inR); }
    return [c[0], c[1], c[2], a];
  };
}

// The splash's ring: a dim circle with a gold comet on it, one picture for each
// step of a turn. And the soft glow that breathes behind the kunai.
const RING_FRAMES = 30;
const ringFrame = (turn) => (x, y) => {
  const dx = x - 0.5, dy = y - 0.5, N = 280;
  const a = clamp(1.5 - Math.abs(Math.hypot(dx, dy) - 0.45) * N); // a line about 3 pixels wide
  const behind = ((turn - Math.atan2(dy, dx) / (2 * Math.PI)) % 1 + 1) % 1; // how far behind the comet's head
  const tail = clamp(1 - behind / 0.33);
  return [...mix([74, 58, 8], YELLOW, tail), a];
};
const glow = (x, y) => [...YELLOW, 0.42 * clamp(1 - Math.hypot(x - 0.5, y - 0.5) * 2) ** 2];
const kunaiPng = png(256, kunai(256));

// The same kunai on the sign-in screen, the lock screen and as the system's picture.
const over = (top, under) => { // [r, g, b, a] laid on another
  const a = top[3] + under[3] * (1 - top[3]);
  return a ? [...[0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a), a] : [0, 0, 0, 0];
};
const halo = (strength) => (x, y) => [...YELLOW, strength * clamp(1 - Math.hypot(x - 0.5, y - 0.5) * 2) ** 2];
const mark = (size, strength = 0.3) => { const k = kunai(size), h = halo(strength); return (x, y) => over(k(x, y), h(x, y)); };
// A full screen: the dark backdrop, the kunai `size` pixels square with its middle at `cy` down the screen.
function screenArt(W, H, size, cy) {
  const m = mark(size, 0.2);
  return png(W, (x, y) => {
    const d = clamp(Math.hypot((x - 0.5) * 1.2, y - cy));
    const back = [...mix([22, 21, 26], [10, 10, 11], d), 1];
    const u = (x - 0.5) * W / size + 0.5, v = (y - cy) * H / size + 0.5;
    return u < 0 || u > 1 || v < 0 || v > 1 ? back : over(m(u, v), back);
  }, H);
}
// One logo for all three surfaces: the boot splash (Plymouth), the boot menu
// (GRUB, which reads this at build time) and the installer slideshow.
const outputs = [
  [path.join(themeDir, 'kunai.png'), kunaiPng],
  [path.join(brandDir, 'kunai.png'), kunaiPng],
  // Sign-in: above the login box, which sits in the middle. Lock: above swaylock's ring.
  [path.join(root, 'os/rootfs/usr/share/scorpion/greeter.png'), screenArt(1920, 1080, 280, 0.22)],
  [path.join(root, 'os/rootfs/usr/share/scorpion/lock.png'), screenArt(1200, 720, 240, 0.235)],
  [path.join(root, 'os/rootfs/usr/share/scorpion/boot/logo.png'), png(200, mark(200))],
  [path.join(brandDir, 'logo.png'), png(1024, mark(1024))],
  [path.join(brandDir, 'logo-small.png'), png(128, mark(128))],
  [path.join(themeDir, 'glow.png'), png(300, glow)],
  ...Array.from({ length: RING_FRAMES }, (_, i) => [path.join(themeDir, `ring-${i}.png`), png(280, ringFrame(i / RING_FRAMES))]),
];

if (check) {
  let bad = 0;
  for (const [p] of outputs) {
    if (!fs.existsSync(p)) { console.error(`missing ${p} — run node scripts/make-os-boot-art.mjs`); bad++; continue; }
    const b = fs.readFileSync(p);
    if (b.length < 8 || b[0] !== 0x89 || b[1] !== 0x50) { console.error(`${p} is not a PNG`); bad++; }
  }
  process.exit(bad ? 1 : 0);
}

for (const [p, buf] of outputs) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, buf);
  console.log(`wrote ${p} (${buf.length} bytes)`);
}
