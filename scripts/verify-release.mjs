// Checks that a release really went out, end to end: the GitHub release has every installer and update file, the update files name this
// version, the checksums are signed and match what R2 serves (scorpionai.tech/checksums/<version>/), and the website sells this version.
//   node scripts/verify-release.mjs 0.1.88        (or v0.1.88)
// Exit code 0 when everything is there; 1 with the list of what is missing or wrong. GH_TOKEN, when set, is used for GitHub's API (it
// has a higher rate limit); everything checked is public.
// R2_DIR, when set, is a folder holding SHA256SUMS and SHA256SUMS.asc copied straight out of the R2 bucket (verify-release.yml does
// that with the release's R2 keys): Cloudflare's bot protection in front of the website sometimes answers 403 to GitHub's servers,
// so from there the website is not a reliable way to see what R2 holds.
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const REPO = 'dmotionstudio-stack/scorpion';
const SITE = 'https://scorpionai.tech';

// The files every release carries (release.yml: the Windows installer, both Mac builds, their update files, the signed checksums).
export function expectedAssets(v) {
  return [
    `Scorpion-Setup-${v}.exe`, `Scorpion-Setup-${v}.exe.blockmap`, 'latest.yml',
    `Scorpion-${v}-arm64.dmg`, `Scorpion-${v}.dmg`,
    `Scorpion-${v}-arm64-mac.zip`, `Scorpion-${v}-arm64-mac.zip.blockmap`, `Scorpion-${v}-mac.zip`, `Scorpion-${v}-mac.zip.blockmap`, 'latest-mac.yml',
    'SHA256SUMS', 'SHA256SUMS.asc',
  ];
}
// What is missing or empty, from the release's assets ([{ name, size }]).
export function assetProblems(assets, v) {
  const have = new Map((assets || []).map((a) => [a.name, a.size]));
  return expectedAssets(v).flatMap((n) => (!have.has(n) ? [`missing from the GitHub release: ${n}`] : have.get(n) > 0 ? [] : [`empty on the GitHub release: ${n}`]));
}
// The version an update file (latest.yml, latest-mac.yml) names.
export const ymlVersion = (text) => /^version:\s*['"]?([^'"\s]+)/m.exec(String(text))?.[1] || null;
// SHA256SUMS: "hash  file" lines as a Map of file → hash.
export function parseSums(text) {
  return new Map(String(text).split('\n').map((l) => /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(l.trim())).filter(Boolean).map(([, h, f]) => [f.trim(), h.toLowerCase()]));
}
// The installers a release's checksums must cover, and whether two checksum lists agree on them.
export const installers = (v) => [`Scorpion-Setup-${v}.exe`, `Scorpion-${v}-arm64.dmg`, `Scorpion-${v}.dmg`, `Scorpion-${v}-arm64-mac.zip`, `Scorpion-${v}-mac.zip`];
export function sumsProblems(github, r2, v) {
  const a = parseSums(github);
  const b = parseSums(r2);
  return installers(v).flatMap((f) => [
    ...(!a.has(f) ? [`SHA256SUMS on GitHub does not list ${f}`] : []),
    ...(!b.has(f) ? [`SHA256SUMS on R2 does not list ${f}`] : []),
    ...(a.has(f) && b.has(f) && a.get(f) !== b.get(f) ? [`GitHub and R2 disagree on the checksum of ${f}`] : []),
  ]);
}
export const siteVersion = (catalogJs) => /CURRENT_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(String(catalogJs))?.[1] || null;

async function get(url, { json = false, token } = {}) {
  const headers = { 'user-agent': 'scorpion-release-check' };
  if (token && url.startsWith('https://api.github.com/')) headers.authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return json ? res.json() : res.text();
}

// A file R2 holds for this version: from r2Dir when given (copied out of the bucket), else through the website (a few tries: a
// 403 or 5xx can be passing).
export async function fromR2(v, name, { r2Dir, wait, fetchText = get }) {
  if (r2Dir) {
    const file = path.join(r2Dir, name);
    if (!fs.existsSync(file)) throw new Error(`not in the bucket under ${v}/`);
    return fs.readFileSync(file, 'utf8');
  }
  let last;
  for (let i = 0; i < 3; i += 1) {
    try { return await fetchText(`${SITE}/checksums/${v}/${name}`); } catch (err) { last = err; }
    if (i < 2) await wait(10000);
  }
  throw last;
}

export async function verifyRelease(version, { token = process.env.GH_TOKEN, r2Dir = process.env.R2_DIR, siteTries = 10, wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = {}) {
  const v = String(version).replace(/^v/, '');
  const problems = [];
  let release;
  try { release = await get(`https://api.github.com/repos/${REPO}/releases/tags/v${v}`, { json: true, token }); } catch (err) {
    const none = [`no GitHub release for v${v} (${err.message}): the build may have failed, or not finished`];
    log(`Release ${v}: 1 problem(s)`);
    log(`  - ${none[0]}`);
    return none;
  }
  if (release.draft) problems.push('the GitHub release is still a draft');
  problems.push(...assetProblems(release.assets, v));
  const url = (n) => release.assets?.find((a) => a.name === n)?.browser_download_url;
  for (const yml of ['latest.yml', 'latest-mac.yml']) {
    if (!url(yml)) continue;
    const named = ymlVersion(await get(url(yml)).catch(() => ''));
    if (named !== v) problems.push(`${yml} names version ${named}, not ${v} (installed copies would not update)`);
  }
  if (url('SHA256SUMS')) {
    const github = await get(url('SHA256SUMS')).catch(() => '');
    const r2 = await fromR2(v, 'SHA256SUMS', { r2Dir, wait }).catch((err) => { problems.push(`R2 does not serve the checksums (${err.message})`); return null; });
    if (r2 !== null) problems.push(...sumsProblems(github, r2, v));
    await fromR2(v, 'SHA256SUMS.asc', { r2Dir, wait }).catch((err) => problems.push(`R2 does not serve the signature (${err.message})`));
  }
  // The website follows a little after the release (its own deploy): look again for a few minutes.
  let sells = null;
  for (let i = 0; i < siteTries; i += 1) {
    sells = siteVersion(await get(`${SITE}/data/catalog.js`).catch(() => ''));
    if (sells === v) break;
    if (i < siteTries - 1) await wait(60000);
  }
  if (sells !== v) problems.push(`the website sells version ${sells}, not ${v}`);
  log(problems.length ? `Release ${v}: ${problems.length} problem(s)` : `Release ${v}: everything is there (${expectedAssets(v).length} files, checksums match on R2, the website sells it).`);
  for (const p of problems) log(`  - ${p}`);
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const v = process.argv[2];
  if (!v) { console.error('Usage: node scripts/verify-release.mjs <version>'); process.exit(2); }
  const problems = await verifyRelease(v);
  process.exit(problems.length ? 1 : 0);
}
