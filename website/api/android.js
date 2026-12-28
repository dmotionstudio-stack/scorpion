// GET /android/download     ->  the newest Android app (the .apk), streamed from our Cloudflare bucket (the Worker turns the r2:// address into the
//                               file itself, with resume support). Free, for everybody.
// GET /android/download-small ->  the same app without the model inside: it offers to download one on its first start.
// GET /android/latest.json  ->  its version, size and SHA-256 (and those of the small one as "small", when the release has it), for the Android page.
//
// The Android workflow (the scorpion_mobile repository) copies each release to <bucket>/android/<version>/ and then writes
// android/latest.json last, so this never points at a file that is not there yet.
const text = (message, status) => new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const FILE = /^Scorpion-Android-[0-9A-Za-z.+-]+\.apk$/;

async function latestInfo(env) {
  const object = await env?.DOWNLOADS?.get('android/latest.json');
  if (!object) return null;
  try {
    const info = JSON.parse(await object.text());
    // Only a plain version and file name are used to build the address: nothing else from the file is trusted.
    if (!VERSION.test(String(info.version)) || !FILE.test(String(info.file))) return null;
    return info;
  } catch {
    return null;
  }
}

const described = ({ file, bytes, sha256 }) => ({ file, bytes: Number(bytes) || 0, sha256: /^[0-9a-f]{64}$/.test(String(sha256)) ? sha256 : '' });

export async function GET(request, env) {
  const info = await latestInfo(env);
  if (!info) return text('The Android app has not been published here yet.', 404);
  const { pathname } = new URL(request.url);
  const small = FILE.test(String(info.small?.file)) ? info.small : null;
  if (pathname.endsWith('/latest.json')) {
    return new Response(JSON.stringify({ version: info.version, ...described(info), date: String(info.date || ''), ...(small ? { small: described(small) } : {}) }), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
    });
  }
  const wanted = pathname.endsWith('/download-small') ? small : info;
  if (!wanted) return text('This version has no small download.', 404);
  const base = process.env.DOWNLOAD_BASE_URL?.startsWith('r2://') ? process.env.DOWNLOAD_BASE_URL : '';
  if (!base) return text('Downloads are not set up yet.', 503);
  return new Response(null, {
    status: 302,
    headers: { Location: `${base.replace(/\/+$/, '')}/android/${encodeURIComponent(info.version)}/${encodeURIComponent(wanted.file)}`, 'Cache-Control': 'no-store' },
  });
}
