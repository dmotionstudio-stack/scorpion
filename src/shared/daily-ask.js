// Scorpion Voice: the weather and the news, answered at once from a free public service, without the model reading web pages for it.
// "What's the weather tomorrow in Paris?", "do I need an umbrella?", "I live in Miami", "what's in the news?", "more about the second one".
// This file understands the words and makes the sentences; main/daily.js fetches. English only: other languages go to the model as before.
const plain = (s) => String(s || '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim()
  .replace(/^(?:(?:hey |ok |okay )?scorpion[, ]+)/i, '').replace(/^(?:(?:please|can you|could you|would you|hey|ok|okay|so|and)[, ]+)+/i, '').replace(/[\s?!.,]+$/, '').replace(/ (?:please|for me)$/i, '').trim();
const en = (lang) => String(lang || 'en').toLowerCase().split('-')[0] === 'en';
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WHEN = new RegExp(`(?:^| )(?:(?:for|on|this|next|during|over) )*(today|tonight|tomorrow|this (?:morning|afternoon|evening|week|weekend)|the (?:week|weekend)|week|weekend|(?:the )?(?:next|coming) (?:few |couple of |\\w+ )?days|${DAYS.join('|')}|right now|now|currently|at the moment|outside|out there|here|later)(?: (?:morning|afternoon|evening|night))?$`, 'i');
const PLACE = /^(.*?\S) (?:in|for|at|near|around) ((?:(?! (?:in|for|at) )[\p{L}\p{M}'.,\- ]){2,60})$/iu;
const NOT_PLACE = /^(?:the (?:morning|afternoon|evening|night|house|room|moment|world|next|last)|general|an? |my |me$|it$|this |that |celsius|fahrenheit|degrees|bed|space|winter|summer|spring|autumn|fall)\b/i;
const LEAD = "(?:(?:what(?:'s| is| will| was)?|how(?:'s| is| will)?|tell me|give me|show me|check|get|say|read(?: me)?|look up|i want(?: to know)?|do you know)(?: |$))*";
const ALL = new RegExp(`^${LEAD}(?:about )?(?:the |my |a |today's |tomorrow's |tonight's |current |local |latest |weekend )*(?:weather(?: forecast| report)?|forecast|temperature)(?: (?:going to be|supposed to be|will be|is|be|like|looking|looks|look))*$`, 'i');
const FEEL = /^(?:how (?:hot|cold|warm|windy) (?:is it|will it be|is it going to be|does it get|will it get)|(?:is it|will it be|is it going to be) (?:very |really |too )?(?:hot|cold|warm|sunny|windy|cloudy|nice|freezing))$/i;
const WET = /^(?:(?:will its?|is it going to|is it|could it|does it look like it will|is it supposed to) (?:be )?(rain|raining|rainy|snow|snowing|snowy|storm|storming|stormy|pour)|(?:will|is) there (?:be )?(?:any |going to be (?:any )?)?(rain|snow|storms?))$/i;
const UMBRELLA = /^(?:do|will|should) i (?:need|take|bring|wear|have to take)(?: to (?:take|bring))?(?: an?| my| the)? (umbrella|raincoat|rain ?coat)$/i;

// → { when: 'now' | 1 | 'weekend' | 'week' | 'sunday'…, place: '' | 'Paris', want: 'all' | 'rain' | 'snow' } or null
export function parseWeather(text, { lang = 'en' } = {}) {
  if (!en(lang)) return null;
  let t = plain(text), when = null, place = '';
  if (!t || t.length > 140) return null;
  if (/\btomorrow's\b/i.test(t)) when = 'tomorrow';
  for (let i = 0; i < 4; i++) {
    const w = WHEN.exec(t);
    if (w) { const x = w[1].toLowerCase(); if (!when && !/^(?:right now|now|currently|at the moment|outside|out there|here|later)$/.test(x)) when = x; t = t.slice(0, w.index).trim(); continue; }
    const p = !place && PLACE.exec(t);
    if (p && !NOT_PLACE.test(p[2]) && p[2].split(' ').length <= 6) { place = p[2].replace(/[\s,.]+$/, ''); t = p[1]; continue; }
    break;
  }
  const day = /weekend/.test(when || '') ? 'weekend' : /week|days/.test(when || '') ? 'week' : when === 'tomorrow' ? 1 : DAYS.includes(when) ? when : 'now';
  if (ALL.test(t) || FEEL.test(t)) return { when: day, place, want: 'all' };
  const wet = WET.exec(t);
  if (wet) return { when: day, place, want: /snow/i.test(wet[1] || wet[2]) ? 'snow' : 'rain' };
  if (UMBRELLA.test(t)) return { when: day, place, want: 'rain' };
  return null;
}

// "I live in Miami", "set my town to Paris, Texas" → 'Miami'. "I live in a small house" is not a town.
export function parseHome(text, { lang = 'en' } = {}) {
  if (!en(lang)) return null;
  const m = /^(?:i(?:'m| am)? (?:live|living|based|located) in|my (?:town|city|home ?town|location|home) is|(?:set|change|make) my (?:town|city|home ?town|location|home)(?: for the weather)? (?:to|as)|i(?:'ve| have)? moved to) ([\p{L}\p{M}'.,\- ]{2,60})$/iu.exec(plain(text));
  return m && !/^(?:an?|the (?!hague|bronx|villages|woodlands|dalles)|my|this|that|here|fear|it|with|peace)\b|\b(?:and|i|is|but|because|now)\b/i.test(m[1]) && m[1].split(' ').length <= 6 ? m[1].replace(/[\s,.]+$/, '') : null;
}
// What is said after "Which town are you in?": a name, with or without "in".
export const townOnly = (text) => { const t = plain(text).replace(/^(?:i(?:'m| am) in|it's|it is|in|near) /i, ''); return /^[\p{L}\p{M}'.,\- ]{2,60}$/u.test(t) && t.split(' ').length <= 5 && !/^(?:no|nope|never ?mind|cancel|stop|nothing|what|why|how|who)\b/i.test(t) ? t : null; };

const NTH = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, one: 1, two: 2, three: 3, four: 4, five: 5, to: 2, too: 2, for: 4 };
// → { news: true } | { more: 2 } | { open: 2 } | null. more and open only make sense after the headlines were read (after: true).
// Only the news in general: "sports news" or "news about Tesla" is looked up on the web by the model.
export function parseNews(text, { lang = 'en', after = false } = {}) {
  if (!en(lang)) return null;
  const t = plain(text).toLowerCase();
  if (after) {
    const n = '(?:(?:the|number|story|headline|news) )*(first|second|third|fourth|fifth|one|two|three|four|five|to|too|for|[1-5])(?: (?:one|story|headline|news|article))?';
    const m = new RegExp(`^(?:(open|show(?: me)?|go to)|(?:(?:tell me|say|read(?: me)?|i want|give me|hear) )?(?:more(?: (?:about|on|of))?|about|details (?:about|on|of)|read(?: me)?)) ${n}$`).exec(t);
    if (m) { const k = NTH[m[2]] || Number(m[2]); return m[1] ? { open: k } : { more: k }; }
  }
  const q = t.replace(/ (?:today|tonight|right now|now|this (?:morning|evening|week)|at the moment)$/, '');
  if (/^what(?:'s| is) (?:happening|going on|new) in the (?:world|news)$/.test(q)) return { news: true };
  return /^(?:(?:what(?:'s| is| are)|tell me|give me|read(?: me)?|show me|is there|are there|do you have|check|get|let me hear|i want(?: to hear)?|play)(?: |$))*(?:(?:the|any|some|today's|this morning's|in|about|latest|recent|new|breaking|top|main|world|international|global|daily) )*(?:news|headlines|news headlines)(?: (?:in|around|from around|from) the world)?$/.test(q) ? { news: true } : null;
}

// ---- the sentences ----
// The weather codes of the World Meteorological Organization, as Open-Meteo gives them.
const SKY = [[0, 'clear'], [1, 'mostly clear'], [2, 'partly cloudy'], [3, 'cloudy'], [48, 'foggy'], [55, 'drizzle'], [57, 'freezing drizzle'], [61, 'light rain'], [63, 'rain'], [65, 'heavy rain'], [67, 'freezing rain'], [71, 'light snow'], [73, 'snow'], [77, 'heavy snow'], [80, 'light showers'], [81, 'showers'], [82, 'heavy showers'], [86, 'snow showers'], [99, 'thunderstorms']];
export const sky = (code) => (SKY.find(([n]) => code <= n) || SKY[3])[1];
const isSnow = (c) => (c >= 71 && c <= 77) || c === 85 || c === 86;
const dayName = (iso, i) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' }));
const low = (s) => (/^To/.test(s) ? s.toLowerCase() : `on ${s}`);
const rainOf = (d, i) => d.precipitation_probability_max?.[i] ?? null;
const dayLine = (d, i) => `${dayName(d.time[i], i)}: ${sky(d.weather_code[i])}, high ${Math.round(d.temperature_2m_max[i])}, low ${Math.round(d.temperature_2m_min[i])}${rainOf(d, i) >= 15 ? `, ${rainOf(d, i)} percent chance of ${isSnow(d.weather_code[i]) ? 'snow' : 'rain'}` : ''}`;
// data: Open-Meteo's answer (current, daily); q: parseWeather's.
export function weatherLine(data, place, q) {
  const d = data.daily, name = place.split(',')[0];
  const days = d.time.map((iso) => DAYS[new Date(`${iso}T12:00:00`).getDay()]);
  let pick = q.when === 'now' ? [0] : q.when === 'week' ? [0, 1, 2, 3, 4] : q.when === 'weekend' ? days.map((x, i) => (/^s[au]/.test(x) ? i : -1)).filter((i) => i >= 0).slice(0, 2) : typeof q.when === 'number' ? [q.when] : [days.indexOf(q.when)];
  pick = pick.filter((i) => i >= 0 && i < d.time.length);
  if (!pick.length) pick = [0];
  if (q.want !== 'all') {
    const best = pick.reduce((a, b) => ((rainOf(d, b) ?? 0) > (rainOf(d, a) ?? 0) ? b : a));
    const p = rainOf(d, best) ?? 0, on = low(dayName(d.time[best], best));
    if (q.want === 'snow') { const s = pick.find((i) => isSnow(d.weather_code[i])); return s !== undefined ? `Yes, snow is expected in ${name} ${low(dayName(d.time[s], s))}, with a low of ${Math.round(d.temperature_2m_min[s])}.` : `No snow is expected in ${name} ${pick.length > 1 ? 'on those days' : on}.`; }
    return `${p >= 60 ? 'Yes, probably' : p >= 30 ? 'Maybe' : 'Probably not'}: ${p} percent chance of rain in ${name} ${on}.${p >= 40 ? ' Take an umbrella.' : ''}`;
  }
  if (pick.length > 1 || pick[0] !== 0) return `In ${name}. ${pick.map((i) => dayLine(d, i)).join('. ')}.`;
  return `It's ${Math.round(data.current.temperature_2m)} degrees and ${sky(data.current.weather_code).replace(/^((?:light |heavy |freezing )?(?:rain|snow|drizzle|showers)|snow showers|thunderstorms)$/, 'there is $1')} in ${name}. ${dayLine(d, 0)}.`.replace('and there is', 'with');
}
export const newsLine = (items) => `In the news, from Wikipedia. ${items.map((x, i) => `${i + 1}: ${x.title.replace(/[.\s]+$/, '')}`).join('. ')}.`;
