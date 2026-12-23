import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseWeather, parseHome, parseNews, townOnly, weatherLine, sky } from '../src/shared/daily-ask.js';
import { parseDirections } from '../src/shared/directions.js';
import { createDaily } from '../src/main/daily.js';

const W = (t) => { const r = parseWeather(t); return r && [r.when, r.place, r.want].join('|'); };
test('asking for the weather', () => {
  for (const [t, want] of [
    ["What's the weather?", 'now||all'], ['weather', 'now||all'], ["what's the weather like in Tokyo tomorrow", '1|Tokyo|all'], ["what's the weather tomorrow in Port-au-Prince", '1|Port-au-Prince|all'],
    ['give me the forecast for this weekend', 'weekend||all'], ['weather forecast for the next few days in Paris, Texas', 'week|Paris, Texas|all'], ["what's tomorrow's weather", '1||all'],
    ['how hot is it outside', 'now||all'], ['is it cold in Moscow right now', 'now|Moscow|all'], ["what's the temperature", 'now||all'], ['will it rain tomorrow', '1||rain'], ['is it going to rain on Friday in London', 'friday|London|rain'],
    ['do I need an umbrella today', 'now||rain'], ['will its snow this week in Oslo', 'week|Oslo|snow'], ['will it snow this week', 'week||snow'], ['Scorpion, tell me the weather please', 'now||all'], ['how is the weather in New York City', 'now|New York City|all'],
  ]) assert.equal(W(t), want, t);
  for (const t of ['how hot is the sun', 'why does it rain', 'what is the temperature of my processor', 'write a poem about the weather', 'how does weather work', 'set the temperature to 20', 'is it cold in space', 'what time is it in Tokyo', 'research climate change', 'open the weather app']) assert.equal(W(t), null, t);
  assert.equal(parseWeather('weather', { lang: 'fr' }), null);
});

test('your town, and the news', () => {
  assert.deepEqual([parseHome('I live in Miami.'), parseHome('set my town to Paris, Texas'), parseHome('my city is Port-au-Prince'), parseHome('I live in a small house'), parseHome('I live in the woods'), parseHome('my home is messy and I live here')], ['Miami', 'Paris, Texas', 'Port-au-Prince', null, null, null].slice(0, 6));
  assert.deepEqual([townOnly("I'm in Miami."), townOnly('New York'), townOnly('never mind'), townOnly('what do you mean by that question then')], ['Miami', 'New York', null, null]);
  for (const t of ["what's in the news", 'the news', 'read me the headlines', 'any news today?', "what's happening in the world", 'give me the latest news', 'tell me the world news']) assert.deepEqual(parseNews(t), { news: true }, t);
  for (const t of ['sports news', 'news about Tesla', 'any news from my brother', 'what is a newspaper', 'more about the second one', 'open the first one']) assert.equal(parseNews(t), null, t);
  assert.deepEqual([parseNews('tell me more about the second one', { after: true }), parseNews('more about number 3', { after: true }), parseNews('open the first story', { after: true }), parseNews('open Chrome', { after: true })], [{ more: 2 }, { more: 3 }, { open: 1 }, null]);
  const quick = (t) => Boolean(parseWeather(t) || parseNews(t));
  assert.deepEqual(parseDirections('every day at 8 am tell me the weather and then read me the news', { quick }).steps.map((s) => s.text), ['tell me the weather', 'read me the news']);
});

const daily = { time: ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'], weather_code: [3, 63, 0, 73, 0, 0, 0, 0], temperature_2m_max: [78.6, 80, 70, 30, 60, 60, 60, 60], temperature_2m_min: [70, 63, 60, 20, 50, 50, 50, 50], precipitation_probability_max: [10, 70, 0, 40, 0, 0, 0, null] };
const data = { current: { temperature_2m: 74.4, weather_code: 2 }, daily };
const L = (t) => weatherLine(data, 'Miami, Florida', parseWeather(t));
test('the sentences', () => {
  assert.equal(L('weather'), "It's 74 degrees and partly cloudy in Miami. Today: cloudy, high 79, low 70.");
  assert.equal(L('weather tomorrow'), 'In Miami. Tomorrow: rain, high 80, low 63, 70 percent chance of rain.');
  assert.match(L('weather this weekend'), /^In Miami\. Saturday: snow, high 30, low 20, 40 percent chance of snow\. Sunday: clear/);
  assert.equal(L('do I need an umbrella tomorrow'), 'Yes, probably: 70 percent chance of rain in Miami tomorrow. Take an umbrella.');
  assert.equal(L('will it rain'), 'Probably not: 10 percent chance of rain in Miami today.');
  assert.match(L('will it snow this week'), /^Yes, snow is expected in Miami on Saturday/);
  assert.match(weatherLine({ ...data, current: { temperature_2m: 40, weather_code: 61 } }, 'Oslo, Norway', parseWeather('weather')), /^It's 40 degrees with light rain in Oslo\./);
  assert.deepEqual([sky(45), sky(85), sky(95)], ['foggy', 'snow showers', 'thunderstorms']);
});

function bench(home = null) {
  const t = { home, asked: [] };
  const places = [{ name: 'Paris', country: 'France', country_code: 'FR', population: 2_000_000, latitude: 48.853, longitude: 2.349 }, { name: 'Paris', admin1: 'Texas', country: 'United States', country_code: 'US', population: 25_000, latitude: 33.66, longitude: -95.55 }];
  t.d = createDaily({ home: () => t.home, saveHome: (h) => { t.home = h; }, fahrenheit: () => true, now: () => Date.UTC(2026, 11, 23, 0, 5),
    fetchImpl: async (url) => {
      t.asked.push(url);
      const json = url.includes('geocoding') ? { results: /name=Paris&/.test(url) ? places : [] } : url.includes('open-meteo') ? data
        : url.endsWith('2026/12/22') ? { news: [{ story: '<!--x-->A <b id="q"><a href="./Big_quake" title="Big quake">quake</a></b> hits <a title="Chile">Chile</a>&nbsp;<i>(pictured)</i>.', links: [{ titles: { normalized: 'Chile' }, extract: 'A country.' }, { titles: { normalized: 'Big quake' }, extract: 'It was a Mw 7.1 quake. It hit at noon. Many felt it. A fourth sentence.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Big_quake' } } }] }] } : {};
      return { ok: true, json: async () => json };
    } });
  return t;
}
test('only what is needed is sent, and a town is never guessed', async () => {
  const t = bench();
  assert.deepEqual(await t.d.weather(parseWeather('weather')), { needTown: true });
  assert.deepEqual(t.asked, [], 'nothing is sent before a town is known');
  assert.match((await t.d.setHome('Paris Texas')).say, /Paris, Texas/);
  assert.deepEqual([t.home.lat, t.home.lon], [33.66, -95.55]);
  assert.match((await t.d.setHome('Paris')).say, /Paris, France/);
  const w = await t.d.weather(parseWeather('weather'));
  assert.match(w.credit, /Open-Meteo/);
  const n = t.asked.length;
  await t.d.weather(parseWeather('weather tomorrow'));
  assert.equal(t.asked.length, n, 'asked again within ten minutes: the same answer is used');
  await t.d.setHome('Porto Prince.').catch(() => {});
  assert.match(t.asked.at(-1), /name=Port-au-Prince&/);
  await assert.rejects(t.d.setHome('Qwxz'), (e) => /couldn't find a place called Qwxz/.test(e.say));
});

test('the news: headlines, more about one, and its page', async () => {
  const t = bench();
  const r = await t.d.news(); // just after midnight: today's page is still empty
  assert.equal(r.say, 'In the news, from Wikipedia. 1: A quake hits Chile.');
  assert.equal(r.items[0].more, 'It was a Mw 7.1 quake. It hit at noon. Many felt it.');
  assert.deepEqual([t.d.link(1), t.d.link(2)], ['https://en.wikipedia.org/wiki/Big_quake', null]);
});

test('wired up, and saving a reminder does not forget your town', () => {
  const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(read('../src/main/main.js'), /const next = \{ \.\.\.kept, tasks:/);
  assert.match(read('../src/renderer/orb-system.js'), /if \(S\.lite && dailyAsk\(text, /);
});
