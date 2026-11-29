// GET /api/downloads-count  ->  { total, github, own }: how many times Scorpion has been downloaded (lib/downloads.js).
// If GitHub can't be read there is no honest total, so it is an error and the home page just doesn't show the number.

import { totalDownloads } from '../lib/downloads.js';
import { json } from '../lib/stripe.js';

export async function GET(_request, env) {
  try {
    const response = json(await totalDownloads(env));
    response.headers.set('Cache-Control', 'public, max-age=300');
    return response;
  } catch (err) {
    console.error('download count failed:', err.message);
    return json({ error: 'The download count is not available right now.' }, 502);
  }
}
