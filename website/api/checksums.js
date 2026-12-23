// GET /checksums/<os|version>/<file>  ->  the checksum files of a release and their signatures, for anybody (they are not secret:
// they let a download be checked). Only SHA256SUMS, SHA256SUMS-linux (the Linux packages), *.sha256 and their .asc signatures are served, never the installers themselves.
// Scorpion Voice's lists (/checksums/voice-<version>/SHA256SUMS, and .asc) are on its GitHub release, where a web page may not read them, so they
// are passed on from here.
// See /verify.html for how to check a download.
import { DEFAULT_REPO } from '../lib/latest.js';

const NAME = /^(SHA256SUMS(?:-linux)?|[A-Za-z0-9][A-Za-z0-9._ -]*\.sha256)(\.asc)?$/;
const FOLDER = /^(os|\d+\.\d+\.\d+)$/;
const VOICE = /^voice-(\d+\.\d+\.\d+)$/;
const HEADERS = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' };

async function voiceList(version, name, env) {
  const url = `https://github.com/${env?.GITHUB_REPO || DEFAULT_REPO}/releases/download/scorpion-voice-v${version}/${name}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'scorpion-website' } }).catch(() => null);
  if (!res?.ok) return new Response('That file is not available.', { status: res?.status === 404 ? 404 : 502 });
  return new Response(await res.text(), { headers: HEADERS });
}

export async function GET(request, env) {
  const [, , folder, ...rest] = new URL(request.url).pathname.split('/');
  const name = decodeURIComponent(rest.join('/'));
  const voice = VOICE.exec(folder || '');
  if (voice && /^SHA256SUMS(\.asc)?$/.test(name)) return voiceList(voice[1], name, env);
  if (!FOLDER.test(folder || '') || !NAME.test(name)) return new Response('Not found', { status: 404 });
  const object = await env?.DOWNLOADS?.get(`${folder}/${name}`);
  if (!object) return new Response('That file is not available.', { status: 404 });
  return new Response(await object.text(), { headers: HEADERS });
}
