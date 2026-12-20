// GET /api/voice  ->  { version, published, page, files: [{ key, label, short, name, size, href }] }
// The newest Scorpion Voice release (the small voice orb, a separate download) and its installers. href is our own address
// (/dl/voice-<kind>), which sends the visitor to the file.

import { latestVoiceRelease, voiceFiles } from '../lib/latest.js';
import { json } from '../lib/stripe.js';

export async function GET(_request, env) {
  try {
    const release = await latestVoiceRelease(env);
    const files = release ? voiceFiles(release).map(({ url, ...f }) => ({ ...f, href: `/dl/${f.key}` })) : [];
    if (!files.length) return json({ error: 'There is no Scorpion Voice release yet.' }, 404);
    const response = json({ version: release.version, published: release.published, page: release.page, files });
    response.headers.set('Cache-Control', 'public, max-age=300');
    return response;
  } catch (err) {
    return json({ error: 'The Scorpion Voice release could not be read.' }, 502);
  }
}
