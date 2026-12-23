// Scorpion Voice: the weather from Open-Meteo (free for apps without a price or ads; its data is CC BY 4.0, so it is credited) and the news from
// Wikipedia's "In the news" (CC BY-SA, credited). No account and no key. Only the name of a town, and then its place on the map, is sent, and only when
// the weather is asked for. Your town is what you say it is: it is never looked up from this computer. The sentences: shared/daily-ask.js.
import { weatherLine, newsLine } from '../shared/daily-ask.js';

const told = (say) => Object.assign(new Error(say), { say });
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const STATES = { usa: 'united states', us: 'united states', america: 'united states', uk: 'united kingdom', england: 'united kingdom' };
const text = (html) => String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\(pictured[^)]*\)/gi, '').replace(/\s+/g, ' ').replace(/ ([.,;])/g, '$1').trim();

export function createDaily({ home, saveHome, fahrenheit = () => false, fetchImpl = (...a) => fetch(...a), now = Date.now }) {
  const kept = new Map(); // an answer is used again for ten minutes
  let stories = [];
  async function get(url) {
    const old = kept.get(url);
    if (old && now() - old.at < 600_000) return old.data;
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'ScorpionVoice (desktop app)' }, signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw Object.assign(new Error(`answered ${res.status}`), { status: res.status });
    const data = await res.json();
    if (kept.size > 30) kept.clear();
    kept.set(url, { at: now(), data });
    return data;
  }
  // "Paris", "Paris, Texas", "Miami Florida" → the biggest place of that name (in that state or country).
  async function find(said) {
    const name = /^port(?:o|e)?(?: o| of| au)? prince$/.test(norm(said)) ? 'Port-au-Prince' : said; // as Whisper writes it
    const words = String(name).split(/[\s,]+/).filter(Boolean);
    const tries = name.includes(',') ? [[name.split(',')[0].trim(), name.split(',').slice(1).join(' ')]] : words.map((_, i) => [words.slice(0, words.length - i).join(' '), words.slice(words.length - i).join(' ')]);
    for (const [town, where] of tries.slice(0, 4)) {
      const list = (await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(town)}&count=20&language=en&format=json`)).results || [];
      const area = norm(where), want = STATES[area] || area;
      const fits = want ? list.filter((r) => [r.admin1, r.admin2, r.country, r.country_code].some((x) => norm(x) === want)) : list;
      const best = fits.sort((a, b) => (b.population || 0) - (a.population || 0))[0];
      if (best) return { name: best.name, label: [...new Set([best.name, best.country_code === 'US' ? best.admin1 : best.country].filter(Boolean))].join(', '), lat: Math.round(best.latitude * 100) / 100, lon: Math.round(best.longitude * 100) / 100 };
    }
    throw told(`I couldn't find a place called ${name}.`);
  }
  return {
    async setHome(name) { const p = await find(name); saveHome(p); return { say: `Okay, I'll use ${p.label} for the weather.` }; },
    async weather(q) {
      const p = q.place ? await find(q.place) : home();
      if (!p?.label) return { needTown: true };
      const data = await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=8&timezone=auto${fahrenheit() ? '&temperature_unit=fahrenheit' : ''}`);
      return { say: weatherLine(data, p.label, q), credit: 'Weather: Open-Meteo.com' };
    },
    async news() {
      const day = (back) => new Date(now() - back * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '/');
      let list = [];
      for (const back of [0, 1]) { list = (await get(`https://en.wikipedia.org/api/rest_v1/feed/featured/${day(back)}`).catch((err) => { if (back || !err.status) throw err; return {}; })).news || []; if (list.length) break; }
      if (!list.length) throw told("I couldn't get the news right now.");
      stories = list.slice(0, 5).map((n) => {
        const bold = /<b[^>]*>[\s\S]*?title="([^"]+)"/.exec(n.story)?.[1];
        const page = (n.links || []).find((l) => text(l.titles?.normalized) === text(bold)) || n.links?.[0];
        const url = page?.content_urls?.desktop?.page || '';
        const more = text(page?.extract).match(/[^.!?]+(?:[.!?](?!\s)[^.!?]*)*[.!?]+/g)?.slice(0, 3).join('').trim();
        return { title: text(n.story), more: more || '', url: /^https:\/\/en\.wikipedia\.org\//.test(url) ? url : '' };
      }).filter((x) => x.title);
      return { say: newsLine(stories), items: stories.map(({ title, more }) => ({ title, more })), credit: 'Wikipedia, CC BY-SA' };
    },
    link: (n) => stories[n - 1]?.url || null,
  };
}
