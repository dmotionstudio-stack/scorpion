// How many times Scorpion has been downloaded, for the home page.
//
// Two sources, so nothing is counted twice:
//  - GitHub counts every download of every release file itself; its numbers (the installers of every release) are
//    added up here.
//  - Downloads we serve ourselves (from our own bucket, and the paid ones) never touch GitHub, so the Worker counts
//    each one in KV as it goes out. Sending a visitor on to GitHub is not counted by us, GitHub counts that one.
// The KV count is read, then written back: two downloads in the very same moment can count as one. Fine for a
// number on a web page, not for accounting.

import { kvFor } from './kv.js';
import { DEFAULT_REPO } from './latest.js';

export const OWN_KEY = 'downloads:own';

// The files that are the app. Not the update notes (latest.yml), checksums, or block maps used to update in pieces.
export const INSTALLER = /\.(exe|dmg|AppImage|deb|zip)$/i;

// Everything GitHub says was downloaded from the installers of every release (the answer is cached for ten minutes).
export async function githubDownloads(env = {}) {
  const repo = env.GITHUB_REPO || DEFAULT_REPO;
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'scorpion-website' };
  if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  let total = 0;
  for (let page = 1; page <= 10; page += 1) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, { headers, cf: { cacheTtl: 600, cacheEverything: true } });
    if (!res.ok) throw new Error(`GitHub returned ${res.status}`);
    const releases = await res.json();
    for (const release of releases) {
      for (const asset of release.assets || []) if (INSTALLER.test(asset.name)) total += Number(asset.download_count) || 0;
    }
    if (releases.length < 100) break;
  }
  return total;
}

export async function ownDownloads(env) {
  const kv = kvFor(env);
  return kv ? Number(await kv.get(OWN_KEY)) || 0 : 0;
}

export async function totalDownloads(env) {
  const [github, own] = await Promise.all([githubDownloads(env), ownDownloads(env)]);
  return { total: github + own, github, own };
}

// Is this redirect to a file we serve from our own storage (rather than GitHub)?
export function isOurFile(location) {
  const base = String(process.env.DOWNLOAD_BASE_URL || '').replace(/\/+$/, '');
  return Boolean(base && /^https?:\/\//.test(base) && String(location || '').startsWith(`${base}/`));
}

// One download served by us. Resuming (a Range that doesn't start at the beginning) and HEAD requests are not new
// downloads. Counting never gets in the way of the download itself.
export async function countDownload(request, env) {
  if (request.method === 'HEAD') return;
  const range = request.headers.get('range');
  if (range && !/^bytes=0-/.test(range)) return;
  const kv = kvFor(env);
  if (!kv) return;
  try {
    await kv.put(OWN_KEY, String((Number(await kv.get(OWN_KEY)) || 0) + 1));
  } catch (err) {
    console.error('could not count a download:', err.message);
  }
}
