// The checks on the "Check your download" page, with no page in them so they can be tested:
// a SHA-256 that works through a file piece by piece (the browser's own crypto.subtle only takes the whole file
// in memory, and an installer is hundreds of megabytes), and the reading of the published SHA256SUMS lists.

const PRIMES = [];
for (let n = 2; PRIMES.length < 64; n += 1) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
const frac32 = (x) => Math.floor((x - Math.floor(x)) * 2 ** 32) >>> 0;
const K = Uint32Array.from(PRIMES, (p) => frac32(Math.cbrt(p)));
const H0 = Uint32Array.from(PRIMES.slice(0, 8), (p) => frac32(Math.sqrt(p)));

export function createSha256() {
  const h = Uint32Array.from(H0);
  const w = new Uint32Array(64);
  const tail = new Uint8Array(64);
  let tailLen = 0;
  let total = 0;

  function block(b, off) {
    for (let i = 0; i < 16; i += 1) {
      const j = off + i * 4;
      w[i] = (b[j] << 24) | (b[j + 1] << 16) | (b[j + 2] << 8) | b[j + 3];
    }
    for (let i = 16; i < 64; i += 1) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h[0], bb = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += bb; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }

  return {
    update(data) {
      let pos = 0;
      total += data.length;
      if (tailLen) {
        const take = Math.min(64 - tailLen, data.length);
        tail.set(data.subarray(0, take), tailLen);
        tailLen += take;
        pos = take;
        if (tailLen < 64) return this;
        block(tail, 0);
        tailLen = 0;
      }
      for (; pos + 64 <= data.length; pos += 64) block(data, pos);
      if (pos < data.length) { tail.set(data.subarray(pos), 0); tailLen = data.length - pos; }
      return this;
    },
    hex() {
      const pad = new Uint8Array(((tailLen < 56 ? 56 : 120) - tailLen) + 8);
      pad[0] = 0x80;
      const bitsHigh = Math.floor(total / 0x20000000);
      const bitsLow = (total * 8) >>> 0;
      const end = pad.length - 8;
      pad.set([bitsHigh >>> 24, bitsHigh >>> 16, bitsHigh >>> 8, bitsHigh, bitsLow >>> 24, bitsLow >>> 16, bitsLow >>> 8, bitsLow].map((v) => v & 255), end);
      this.update(pad);
      return Array.from(h, (v) => v.toString(16).padStart(8, '0')).join('');
    },
  };
}

// The fingerprint of a File or Blob, read in pieces so a big file never sits in memory whole and the page stays alive.
// onProgress(done, total) after each piece; signal (an AbortSignal) stops it.
export async function hashBlob(blob, { onProgress, signal, piece = 4 * 1024 * 1024 } = {}) {
  const sha = createSha256();
  for (let at = 0; at < blob.size; at += piece) {
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    sha.update(new Uint8Array(await blob.slice(at, Math.min(at + piece, blob.size)).arrayBuffer()));
    onProgress?.(Math.min(at + piece, blob.size), blob.size);
  }
  return sha.hex();
}

// "  AB cd…  " or "SHA256: ab cd…" -> the 64 lower-case hex digits, or '' when it is not a fingerprint.
export function normalizeHash(text) {
  const hex = String(text || '').replace(/^\s*sha-?256\s*[:=]?/i, '').replace(/[\s:-]/g, '').toLowerCase();
  return /^[0-9a-f]{64}$/.test(hex) ? hex : '';
}

// What `sha256sum` writes ("<hash>  <name>", a * before the name for binary files), and what Get-FileHash and
// `shasum` print too: one entry per line that holds a fingerprint.
export function parseChecksums(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^\s*([0-9a-fA-F]{64})\s+\*?(.*?)\s*$/.exec(line);
    if (m) out.push({ hash: m[1].toLowerCase(), name: m[2] });
  }
  return out;
}

export const versionFromName = (name) => (/(?:^|[^\d.])(\d+\.\d+\.\d+)(?![\d])/.exec(String(name || '')) || [])[1] || '';

// Names in a list and on disk differ in spaces, dashes and case, and a browser adds " (1)" to a second download.
export const plainName = (name) => String(name || '').toLowerCase().replace(/\s*\(\d+\)(?=(\.[a-z0-9]+)*$)/, '').replace(/[\s_-]+/g, '-');

const appList = (v) => ({ url: `/checksums/${v}/SHA256SUMS`, label: `Scorpion ${v}`, signed: true });
const linuxList = (v) => ({ url: `/checksums/${v}/SHA256SUMS-linux`, label: `Scorpion ${v} for Linux`, signed: true });
const voiceList = (v) => ({ url: `/checksums/voice-${v}/SHA256SUMS`, label: `Scorpion Voice ${v}`, signed: false });

// Every list of one version, when only the version is known (a pasted fingerprint).
export const listsForVersion = (v) => [appList(v), linuxList(v), voiceList(v)];

// Where the published fingerprints for a file are: Scorpion's list for its version, the one for Linux, Scorpion Voice's, or an OS image's own.
// The version comes from the file's name; a renamed file is looked up in the newest lists (latest: { app, voice }).
export function listsFor(fileName, latest = {}) {
  const name = String(fileName || '').replace(/\s*\(\d+\)(?=\.[a-z0-9]+$)/i, '');
  if (/\.(iso|img|img\.xz|qcow2)$/i.test(name)) return [{ url: `/checksums/os/${encodeURIComponent(name)}.sha256`, label: 'Scorpion OS', signed: true }];
  const version = versionFromName(name);
  const linux = /\.(deb|appimage)$/i.test(name);
  if (version) return [/scorpion[\s_-]*voice/i.test(name) ? voiceList(version) : linux ? linuxList(version) : appList(version)];
  if (linux) return latest.app ? [linuxList(latest.app)] : [];
  return [latest.app && appList(latest.app), latest.app && linuxList(latest.app), latest.voice && voiceList(latest.voice)].filter(Boolean);
}

// A fingerprint against the lists that could be read (entries is null for one that could not):
//   match     it is in a list, so the file is exactly one we published, whatever it is called now
//   mismatch  a list has a file of this name with another fingerprint: the only case that says "do not install"
//   unlisted  lists were read, but have neither: an older file that was renamed, for example
//   unknown   no list could be read
export function judge(hash, lists, fileName = '') {
  const read = lists.filter((l) => l.entries);
  for (const list of read) {
    const entry = list.entries.find((e) => e.hash === hash);
    if (entry) return { state: 'match', entry, list };
  }
  for (const list of read) {
    const entry = fileName && list.entries.find((e) => plainName(e.name) === plainName(fileName));
    if (entry) return { state: 'mismatch', entry, list };
  }
  return { state: read.length ? 'unlisted' : 'unknown', lists: read };
}
