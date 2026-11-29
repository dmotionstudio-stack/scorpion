// GET /checksums/<os|version>/<file>  ->  the checksum files of a release and their signatures, for anybody (they are not secret:
// they let a download be checked). Only SHA256SUMS, *.sha256 and their .asc signatures are served, never the installers themselves.
// See /verify.html for how to check a download.
const NAME = /^(SHA256SUMS|[A-Za-z0-9][A-Za-z0-9._ -]*\.sha256)(\.asc)?$/;
const FOLDER = /^(os|\d+\.\d+\.\d+)$/;

export async function GET(request, env) {
  const [, , folder, ...rest] = new URL(request.url).pathname.split('/');
  const name = decodeURIComponent(rest.join('/'));
  if (!FOLDER.test(folder || '') || !NAME.test(name)) return new Response('Not found', { status: 404 });
  const object = await env?.DOWNLOADS?.get(`${folder}/${name}`);
  if (!object) return new Response('That file is not available.', { status: 404 });
  return new Response(await object.text(), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
