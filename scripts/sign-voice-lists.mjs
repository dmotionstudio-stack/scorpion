// Signs the checksum lists of Scorpion Voice releases that went out without a signature: adds SHA256SUMS.asc beside SHA256SUMS on the
// GitHub release. New releases sign their own (voice-release.yml); this is for the ones before that, and for one that missed it.
// A list is signed only if every line in it is what GitHub itself recorded for that file when it was uploaded.
//   APT_SIGNING_KEY=... GH_TOKEN=... node scripts/sign-voice-lists.mjs     (run by .github/workflows/sign-voice-lists.yml)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LIST = 'SHA256SUMS';
const asset = (release, name) => release.assets.find((a) => a.name === name);

export const unsigned = (releases) => releases.filter((r) => !r.draft && /^scorpion-voice-v\d+\.\d+\.\d+$/.test(r.tag_name) && asset(r, LIST) && !asset(r, `${LIST}.asc`));

// The lines of a list that are not what GitHub recorded ('' for a list with nothing in it, which is not signed either).
export function wrongLines(text, release) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [''];
  return lines.filter((line) => {
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
    return !m || asset(release, m[2])?.digest !== `sha256:${m[1]}`;
  });
}

// read(url) → text, sign(tag, text) → publishes the signature. One bad list does not stop the others; it is named in what comes back.
export async function signAll(releases, { read, sign, log = console.log }) {
  const failed = [];
  for (const r of unsigned(releases)) {
    try {
      const text = await read(asset(r, LIST).browser_download_url);
      const wrong = wrongLines(text, r);
      if (wrong.length) throw new Error(`not signed, these lines are not what GitHub recorded: ${wrong.join(' | ') || '(empty list)'}`);
      await sign(r.tag_name, text);
      log(`${r.tag_name}: signed`);
    } catch (err) {
      failed.push(r.tag_name);
      log(`::error title=${r.tag_name}::${err.message}`);
    }
  }
  return failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = process.env.GITHUB_REPOSITORY || 'dmotionstudio-stack/scorpion';
  const headers = { Accept: 'application/vnd.github+json', ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) };
  const ok = async (url, h) => { const res = await fetch(url, { headers: h }); if (!res.ok) throw new Error(`${url}: ${res.status}`); return res; };
  const releases = [];
  for (let page = 1; ; page += 1) {
    const some = await (await ok(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, headers)).json();
    releases.push(...some);
    if (some.length < 100) break;
  }
  const sign = (tag, text) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-list-'));
    const file = path.join(dir, LIST);
    fs.writeFileSync(file, text);
    execFileSync('bash', [fileURLToPath(new URL('./sign-checksums.sh', import.meta.url)), file], { stdio: 'inherit' });
    if (!fs.existsSync(`${file}.asc`)) throw new Error('no signature was made (is APT_SIGNING_KEY set?)');
    execFileSync('gh', ['release', 'upload', tag, `${file}.asc`, '--repo', repo], { stdio: 'inherit' });
  };
  console.log(`${unsigned(releases).length} Scorpion Voice lists without a signature`);
  if (process.argv.includes('--check')) { // reads and compares, signs nothing
    process.exitCode = (await signAll(releases, { read: async (u) => (await ok(u)).text(), sign: () => {}, log: (s) => console.log(s.replace(': signed', ': would be signed')) })).length ? 1 : 0;
  } else process.exitCode = (await signAll(releases, { read: async (u) => (await ok(u)).text(), sign })).length ? 1 : 0;
}
