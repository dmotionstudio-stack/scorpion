// Exact answers small models often get wrong, worked out here at once instead of guessed: the time anywhere, dates (days between,
// a date plus or minus days, the day of the week) and unit conversions. All offline. Tools date_time and convert_units (tools.js).

// ---------- time zones ----------
// Places people ask about that are not in a time zone's own name, or are spelt differently.
const PLACE_ZONES = {
  'new york': 'America/New_York', nyc: 'America/New_York', boston: 'America/New_York', miami: 'America/New_York', washington: 'America/New_York', atlanta: 'America/New_York', toronto: 'America/Toronto', montreal: 'America/Toronto',
  'los angeles': 'America/Los_Angeles', la: 'America/Los_Angeles', 'san francisco': 'America/Los_Angeles', seattle: 'America/Los_Angeles', 'las vegas': 'America/Los_Angeles', vancouver: 'America/Vancouver',
  chicago: 'America/Chicago', dallas: 'America/Chicago', houston: 'America/Chicago', austin: 'America/Chicago', denver: 'America/Denver', phoenix: 'America/Phoenix',
  'mexico city': 'America/Mexico_City', 'sao paulo': 'America/Sao_Paulo', 'são paulo': 'America/Sao_Paulo', rio: 'America/Sao_Paulo', 'buenos aires': 'America/Argentina/Buenos_Aires', 'port-au-prince': 'America/Port-au-Prince', haiti: 'America/Port-au-Prince',
  london: 'Europe/London', uk: 'Europe/London', england: 'Europe/London', dublin: 'Europe/Dublin', paris: 'Europe/Paris', france: 'Europe/Paris', berlin: 'Europe/Berlin', germany: 'Europe/Berlin', madrid: 'Europe/Madrid', spain: 'Europe/Madrid',
  rome: 'Europe/Rome', italy: 'Europe/Rome', amsterdam: 'Europe/Amsterdam', brussels: 'Europe/Brussels', lisbon: 'Europe/Lisbon', portugal: 'Europe/Lisbon', moscow: 'Europe/Moscow', istanbul: 'Europe/Istanbul', athens: 'Europe/Athens',
  dubai: 'Asia/Dubai', 'abu dhabi': 'Asia/Dubai', india: 'Asia/Kolkata', delhi: 'Asia/Kolkata', 'new delhi': 'Asia/Kolkata', mumbai: 'Asia/Kolkata', bangalore: 'Asia/Kolkata', beijing: 'Asia/Shanghai', china: 'Asia/Shanghai', 'hong kong': 'Asia/Hong_Kong',
  tokyo: 'Asia/Tokyo', japan: 'Asia/Tokyo', seoul: 'Asia/Seoul', korea: 'Asia/Seoul', singapore: 'Asia/Singapore', bangkok: 'Asia/Bangkok', jakarta: 'Asia/Jakarta', manila: 'Asia/Manila',
  sydney: 'Australia/Sydney', melbourne: 'Australia/Melbourne', perth: 'Australia/Perth', auckland: 'Pacific/Auckland', 'new zealand': 'Pacific/Auckland', cairo: 'Africa/Cairo', lagos: 'Africa/Lagos', nairobi: 'Africa/Nairobi', johannesburg: 'Africa/Johannesburg',
  utc: 'UTC', gmt: 'UTC',
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[_\s]+/g, ' ').trim();
let zones = null;
// A time zone for a place ("Paris", "new york", "Asia/Tokyo"), or null.
export function zoneFor(place) {
  const p = norm(place).replace(/^(the|in|at)\s+/, '');
  if (!p) return null;
  if (PLACE_ZONES[p]) return PLACE_ZONES[p];
  // A zone's own name ("Asia/Kolkata"): the clock knows it even when the list below spells it otherwise.
  if (String(place).includes('/')) { try { new Intl.DateTimeFormat('en-US', { timeZone: String(place).trim() }); return String(place).trim(); } catch { /* not a zone */ } }
  zones ??= typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const exact = zones.find((z) => norm(z) === p);
  if (exact) return exact;
  return zones.find((z) => norm(z.split('/').pop()) === p) ?? null;
}

const fmt = (date, zone, opts) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }).format(date);
// "14:05 on Saturday, 5 December 2026 (Europe/Paris, UTC+1)": the time now in a place (or here, without one).
export function timeIn(place, now = new Date()) {
  const zone = place ? zoneFor(place) : Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!zone) throw new Error(`I don't know the time zone of "${place}". Give a city or a zone such as Europe/Paris.`);
  const time = fmt(now, zone, { hour: 'numeric', minute: '2-digit', hour12: true });
  const day = fmt(now, zone, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const offset = (fmt(now, zone, { timeZoneName: 'shortOffset' }).split(' ').pop() || '').replace('GMT', 'UTC') || 'UTC';
  return `${time} on ${day} (${place ? `${zone}, ` : 'here, '}${offset === 'UTC' ? 'UTC' : offset})`;
}

// ---------- dates ----------
const DAY = 86400000;
// "2026-12-25", "today", "tomorrow", "yesterday" as a UTC midnight (dates only, so time zones and daylight saving never shift a day).
export function parseDay(s, today = new Date()) {
  const t = norm(s);
  const base = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  if (!t || t === 'today' || t === 'now') return base;
  if (t === 'tomorrow') return base + DAY;
  if (t === 'yesterday') return base - DAY;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) {
    const v = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (new Date(v).getUTCDate() === Number(m[3])) return v;
    throw new Error(`"${s}" isn't a date I can read. Use YYYY-MM-DD, today, tomorrow or yesterday.`);
  }
  const parsed = Date.parse(`${s} UTC`);
  if (Number.isFinite(parsed)) return parsed - (parsed % DAY);
  throw new Error(`"${s}" isn't a date I can read. Use YYYY-MM-DD, today, tomorrow or yesterday.`);
}
const dayText = (v) => new Date(v).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

// date_time's work. place: the time there now. from + to: days between. date + add_days: a date plus (or minus) days. date alone: its weekday.
export function dateTime({ place = '', date = '', from = '', to = '', add_days } = {}, now = new Date()) {
  if (from || to) {
    const a = parseDay(from || 'today', now);
    const b = parseDay(to || 'today', now);
    const days = Math.round((b - a) / DAY);
    const weeks = Math.floor(Math.abs(days) / 7);
    return `From ${dayText(a)} to ${dayText(b)}: ${days} day${Math.abs(days) === 1 ? '' : 's'}${weeks ? ` (${weeks} week${weeks === 1 ? '' : 's'} and ${Math.abs(days) % 7} day${Math.abs(days) % 7 === 1 ? '' : 's'})` : ''}.`;
  }
  if (add_days !== undefined && add_days !== null && add_days !== '') {
    const n = Number(add_days);
    if (!Number.isFinite(n)) throw new Error('add_days must be a number.');
    const start = parseDay(date || 'today', now);
    return `${dayText(start)} ${n < 0 ? 'minus' : 'plus'} ${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} is ${dayText(start + Math.round(n) * DAY)}.`;
  }
  if (date) return `${dayText(parseDay(date, now))}.`;
  return `It is ${timeIn(place, now)}.`;
}

// ---------- units ----------
// Each unit: [kind, factor to the kind's base unit]. Temperatures are worked out apart.
const U = {};
const add = (kind, names, factor) => { for (const n of names) U[n] = [kind, factor]; };
add('length', ['m', 'meter', 'meters', 'metre', 'metres'], 1);
add('length', ['km', 'kilometer', 'kilometers', 'kilometre', 'kilometres'], 1000);
add('length', ['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres'], 0.01);
add('length', ['mm', 'millimeter', 'millimeters', 'millimetre', 'millimetres'], 0.001);
add('length', ['mi', 'mile', 'miles'], 1609.344);
add('length', ['yd', 'yard', 'yards'], 0.9144);
add('length', ['ft', 'foot', 'feet'], 0.3048);
add('length', ['in', 'inch', 'inches'], 0.0254);
add('length', ['nmi', 'nautical mile', 'nautical miles'], 1852);
add('mass', ['kg', 'kilogram', 'kilograms', 'kilo', 'kilos'], 1);
add('mass', ['g', 'gram', 'grams'], 0.001);
add('mass', ['mg', 'milligram', 'milligrams'], 1e-6);
add('mass', ['t', 'tonne', 'tonnes', 'metric ton', 'metric tons'], 1000);
add('mass', ['lb', 'lbs', 'pound', 'pounds'], 0.45359237);
add('mass', ['oz', 'ounce', 'ounces'], 0.028349523125);
add('mass', ['st', 'stone', 'stones'], 6.35029318);
add('volume', ['l', 'liter', 'liters', 'litre', 'litres'], 1);
add('volume', ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'], 0.001);
add('volume', ['gal', 'gallon', 'gallons', 'us gallon', 'us gallons'], 3.785411784);
add('volume', ['qt', 'quart', 'quarts'], 0.946352946);
add('volume', ['pt', 'pint', 'pints'], 0.473176473);
add('volume', ['cup', 'cups'], 0.2365882365);
add('volume', ['fl oz', 'fluid ounce', 'fluid ounces'], 0.0295735295625);
add('volume', ['tbsp', 'tablespoon', 'tablespoons'], 0.01478676478125);
add('volume', ['tsp', 'teaspoon', 'teaspoons'], 0.00492892159375);
add('speed', ['m/s', 'meters per second'], 1);
add('speed', ['km/h', 'kmh', 'kph', 'kilometers per hour', 'kilometres per hour'], 1 / 3.6);
add('speed', ['mph', 'miles per hour'], 0.44704);
add('speed', ['knot', 'knots', 'kn'], 1852 / 3600);
add('area', ['m2', 'square meter', 'square meters', 'sq m'], 1);
add('area', ['km2', 'square kilometer', 'square kilometers', 'sq km'], 1e6);
add('area', ['ft2', 'square foot', 'square feet', 'sq ft'], 0.09290304);
add('area', ['acre', 'acres'], 4046.8564224);
add('area', ['ha', 'hectare', 'hectares'], 10000);
add('area', ['mi2', 'square mile', 'square miles', 'sq mi'], 2589988.110336);
add('data', ['b', 'byte', 'bytes'], 1);
add('data', ['kb', 'kilobyte', 'kilobytes'], 1e3);
add('data', ['mb', 'megabyte', 'megabytes'], 1e6);
add('data', ['gb', 'gigabyte', 'gigabytes'], 1e9);
add('data', ['tb', 'terabyte', 'terabytes'], 1e12);
add('data', ['kib'], 1024);
add('data', ['mib'], 1024 ** 2);
add('data', ['gib'], 1024 ** 3);
add('data', ['tib'], 1024 ** 4);
add('time', ['s', 'sec', 'second', 'seconds'], 1);
add('time', ['min', 'minute', 'minutes'], 60);
add('time', ['h', 'hr', 'hour', 'hours'], 3600);
add('time', ['day', 'days'], 86400);
add('time', ['week', 'weeks'], 604800);
add('time', ['year', 'years'], 31557600); // a Julian year (365.25 days)
add('energy', ['j', 'joule', 'joules'], 1);
add('energy', ['kj', 'kilojoule', 'kilojoules'], 1000);
add('energy', ['cal', 'calorie', 'calories'], 4.184);
add('energy', ['kcal', 'kilocalorie', 'kilocalories'], 4184);
add('energy', ['kwh', 'kilowatt hour', 'kilowatt hours'], 3.6e6);
const TEMP = { c: 'C', celsius: 'C', '°c': 'C', f: 'F', fahrenheit: 'F', '°f': 'F', k: 'K', kelvin: 'K' };

const unitKey = (u) => norm(u).replace(/\.$/, '').replace(/²/g, '2').replace(/^square (\w+?)s?$/, 'square $1');
const lookup = (u) => U[norm(u)] ?? U[unitKey(u)] ?? U[norm(u).replace(/s$/, '')];
const nice = (v) => (Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0) ? v.toPrecision(6) : String(+v.toPrecision(10)));

// convert_units' work: "5 mi is 8.04672 km".
export function convertUnits({ value, from, to } = {}) {
  const v = Number(value);
  if (!Number.isFinite(v)) throw new Error('value must be a number.');
  const tf = TEMP[norm(from)];
  const tt = TEMP[norm(to)];
  if (tf || tt) {
    if (!tf || !tt) throw new Error(`Can't convert ${from} to ${to}: only a temperature converts to a temperature.`);
    const c = tf === 'C' ? v : tf === 'F' ? (v - 32) * (5 / 9) : v - 273.15;
    const out = tt === 'C' ? c : tt === 'F' ? c * (9 / 5) + 32 : c + 273.15;
    const deg = (u) => (u === 'K' ? ' K' : ` °${u}`);
    return `${nice(v)}${deg(tf)} is ${nice(Math.round(out * 100) / 100)}${deg(tt)}`;
  }
  const a = lookup(from);
  const b = lookup(to);
  if (!a) throw new Error(`I don't know the unit "${from}".`);
  if (!b) throw new Error(`I don't know the unit "${to}".`);
  if (a[0] !== b[0]) throw new Error(`Can't convert ${from} (${a[0]}) to ${to} (${b[0]}).`);
  return `${nice(v)} ${from} is ${nice((v * a[1]) / b[1])} ${to}`;
}
