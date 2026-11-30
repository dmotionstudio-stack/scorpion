// GET /android/download     ->  the newest Android app (the .apk), streamed from our Cloudflare bucket (the Worker turns the r2:// address into the
//                               file itself, with resume support). Free, for everybody.
// GET /android/latest.json  ->  its version, size and SHA-256, for the Android page.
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

export async function GET(request, env) {
  const info = await latestInfo(env);
  if (!info) return text('The Android app has not been published here yet.', 404);
  if (new URL(request.url).pathname.endsWith('/latest.json')) {
    const { version, file, bytes, sha256, date } = info;
    return new Response(JSON.stringify({ version, file, bytes: Number(bytes) || 0, sha256: /^[0-9a-f]{64}$/.test(String(sha256)) ? sha256 : '', date: String(date || '') }), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
    });
  }
  const base = process.env.DOWNLOAD_BASE_URL?.startsWith('r2://') ? process.env.DOWNLOAD_BASE_URL : '';
  if (!base) return text('Downloads are not set up yet.', 503);
  return new Response(null, {
    status: 302,
    headers: { Location: `${base.replace(/\/+$/, '')}/android/${encodeURIComponent(info.version)}/${encodeURIComponent(info.file)}`, 'Cache-Control': 'no-store' },
  });
}
