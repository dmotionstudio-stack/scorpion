import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDirections, parseTaskControl, splitSteps, parseWaiting, matchWaiting, whenText, durationOf, timesOf, clockOf, createDirections, reminder } from '../src/shared/directions.js';
import { parseOrders, parseControl } from '../src/shared/voice-mouse.js';
import { parseQuickControl, parseAction, instantCommand, bestApp } from '../src/renderer/orb-commands.js';
import { parseLocalAsk } from '../src/shared/local-ask.js';

// As the orb does it: what it can do at once, with a few apps installed.
const APPS = ['Notepad', 'Google Chrome', 'Calculator', 'Spotify'].map((name) => ({ name, id: name }));
const quick = (t) => { const a = parseAction(t); return Boolean(instantCommand(t) || parseLocalAsk(t) || parseOrders(t) || parseQuickControl(t) || (a && (!a.open || bestApp(a.open, APPS)))); };
const now = new Date(2026, 11, 22, 14, 0, 0).getTime();
const D = (t) => parseDirections(t, { quick, whole: (x) => Boolean(parseOrders(x)), now });
const texts = (t) => D(t)?.steps.map((s) => (s.wait ? `wait ${s.wait}` : s.say ? `say ${s.say}` : s.text + (s.times ? ` x${s.times}` : '')));

test('several things in one request, in order', () => {
  assert.deepEqual(texts('Open Notepad, then write a poem about the sea, and after that turn the volume to 20.'), ['Open Notepad', 'write a poem about the sea', 'turn the volume to 20']);
  assert.deepEqual(texts('open notepad and write a poem about the sea'), ['open notepad', 'write a poem about the sea']);
  assert.deepEqual(texts('First, search the web for the weather in Paris. Then tell me what to wear. Finally, lock the screen.'), ['search the web for the weather in Paris', 'tell me what to wear', 'lock the screen']);
  assert.deepEqual(texts('Scorpion, please count my pictures, take a screenshot and close Chrome'), ['count my pictures', 'take a screenshot', 'close Chrome']);
  assert.deepEqual(texts('1. open Chrome 2. scroll down 3. tell me what you see'), ['open Chrome', 'scroll down', 'tell me what you see']);
  assert.deepEqual(texts('open Calculator, wait 5 seconds, then close Calculator'), ['open Calculator', 'wait 5000', 'close Calculator']);
  assert.deepEqual(texts('open Calculator, wait 1 second, type 12+30, press enter, and after that tell me the battery level'), ['open Calculator', 'wait 1000', 'type 12+30', 'press enter', 'tell me the battery level']);
  assert.deepEqual(texts('open notepad then type "one, then press two" then press enter'), ['open notepad', 'type "one, then press two"', 'press enter'].slice(0, 3));
});

test('a later step can be a question', () => {
  assert.deepEqual(texts('count my pictures, then tell me one fact about the sea, and after that what is 12 times 12'), ['count my pictures', 'tell me one fact about the sea', 'what is 12 times 12']);
  assert.equal(D('tell me who you are and what you do'), null);
  assert.equal(D('explain what is a black hole and how big is it'), null);
});

test('one request stays one request', () => {
  for (const t of ['write a letter to my landlord and save it on my desktop', 'open Chrome', 'open Calculator and type 12 and press enter', 'what is the time', 'tell me about salt and pepper', 'if it rains, open Spotify and tell me',
    'how do I open a file and then print it', 'compare cats and dogs', 'type hello and go home', 'write hello five times', 'play some music for 10 minutes', 'remind me about the meeting', 'find a flight at 5 pm', 'what did we do then']) assert.equal(D(t), null, t);
  assert.equal(parseDirections('ouvre Notepad puis ferme Notepad', { quick, lang: 'fr' }), null);
});

test('again and again', () => {
  assert.deepEqual(D('press tab 5 times').steps, [{ text: 'press tab', times: 5 }]);
  assert.deepEqual(D('type hello three times').steps, [{ text: 'type hello', times: 3 }]);
  const a = D('open Notepad, then close Notepad, and do that three times');
  assert.deepEqual([a.steps.length, a.times, a.every], [2, 3, null]);
  assert.equal(D('repeat 4 times: click, then press enter').times, 4);
  const b = D('every 10 minutes tell me the battery level');
  assert.deepEqual([b.every, b.times, b.steps[0].text], [600000, null, 'tell me the battery level']);
  const c = D('take a screenshot every 30 seconds for 5 minutes');
  assert.deepEqual([c.every, c.until, c.steps[0].text], [30000, now + 300000, 'take a screenshot']);
  assert.deepEqual([D('take a screenshot every minute 3 times').times, D('check my downloads folder every hour until 6 pm').until], [3, new Date(2026, 11, 22, 18).getTime()]);
  for (const t of ['keep scrolling down until I say stop', 'keep scrolling down', 'scroll down over and over']) assert.deepEqual([D(t).steps[0].text, D(t).times, D(t).every], ['scroll down', null, 2000], t);
  assert.equal(D('keep me company'), null);
});

test('later, and reminders', () => {
  assert.equal(D('in 20 minutes lock the screen').at, now + 1200000);
  assert.equal(D('open Spotify in half an hour').at, now + 1800000);
  assert.equal(D('at 5 pm open Spotify').at, new Date(2026, 11, 22, 17).getTime());
  assert.deepEqual([texts('remind me in ten minutes to call my mom'), D('remind me in ten minutes to call my mom').at], [['say call my mom'], now + 600000]);
  assert.equal(D('remind me to drink water every hour').every, 3600000);
  assert.equal(reminder('call my mom'), 'Reminder: call your mom.');
  assert.deepEqual([durationOf('a minute'), durationOf('45 seconds'), timesOf('twice'), timesOf('ten times'), timesOf('500 times')], [60000, 45000, 2, 10, 100]);
  assert.equal(clockOf("3 o'clock", now), new Date(2026, 11, 22, 15).getTime());
  assert.equal(clockOf('9:30 am', now), new Date(2026, 11, 23, 9, 30).getTime());
});

test('what is said meanwhile', () => {
  const c = (t) => parseTaskControl(t, { working: true })?.do;
  for (const t of ['stop', 'Stop.', 'cancel everything', 'stop scrolling', 'stop all the tasks']) assert.equal(c(t), 'stop', t);
  assert.deepEqual([c('pause'), c('hold on'), c('continue'), c('keep going'), c('skip this step'), c('what are you doing?'), c("what's left")], ['pause', 'pause', 'resume', 'resume', 'skip', 'status', 'status']);
  assert.deepEqual(parseTaskControl('then open Chrome', { working: true }), { do: 'more', text: 'open Chrome' });
  assert.deepEqual([parseTaskControl('do that again 3 times'), parseTaskControl('again'), parseTaskControl('stop'), parseTaskControl('do it')], [{ do: 'again', times: 3 }, { do: 'again', times: 1 }, null, null]);
  assert.equal(c('stop the music'), undefined);
  assert.equal(c('open Chrome'), undefined);
});

// ---- the runner, on a pretend clock ----
function bench(act = () => ({ ok: true })) {
  const t = { now: 0, log: [], said: [], asleep: false };
  t.d = createDirections({ now: () => t.now, wait: async (ms) => { t.now += ms; await new Promise((r) => setImmediate(r)); }, blocked: () => t.asleep, say: (l) => t.said.push(l), step: async (s, info) => { t.log.push([t.now, s.text || s.say]); return act(s, info, t); } });
  t.idle = async () => { for (let i = 0; i < 5000 && (t.d.working || t.d.waiting.length); i++) await new Promise((r) => setImmediate(r)); assert.equal(t.d.working, false); };
  t.names = () => t.log.map((x) => x[1]).join(',');
  return t;
}
const plan = (steps, more) => ({ steps: steps.map((s) => (typeof s === 'string' ? { text: s } : s)), times: 1, every: null, until: null, at: null, ...more });

test('steps run in order, waits wait, and rounds repeat', async () => {
  const t = bench();
  t.d.add(plan(['a', { wait: 5000 }, { text: 'b', times: 2 }], { times: 2 }));
  await t.idle();
  assert.equal(t.names(), 'a,b,b,a,b,b');
  assert.ok(t.log[1][0] >= 5000);
  assert.deepEqual(t.said, ['Done, 2 times.']);
});

test('a second task waits its turn; a timed one does not hold the others up', async () => {
  const t = bench();
  assert.match(t.d.add(plan(['tick'], { every: 60000, times: 3 })), /every minute, 3 times/);
  await new Promise((r) => setImmediate(r));
  t.d.add(plan(['a', 'b']));
  t.d.add(plan(['c']));
  await t.idle();
  assert.equal(t.names(), 'tick,a,b,c,tick,tick');
  assert.ok(Math.abs(t.log.at(-1)[0] - 120000) < 1000);
});

test('a step that fails: what needs it is not done, what does not is', async () => {
  const fail = (s) => (s.text === 'open X' ? { ok: false, error: 'No such app.' } : { ok: true });
  const a = bench(fail);
  a.d.add(plan(['open X', 'type hello', 'press enter']));
  await a.idle();
  assert.equal(a.names(), 'open X', 'nothing is typed into whatever is in front');
  assert.deepEqual(a.said, ['I stopped at step 1, open X. No such app.']);
  const b = bench(fail);
  b.d.add(plan(['open X', 'take a screenshot']));
  await b.idle();
  assert.equal(b.names(), 'open X,take a screenshot');
  assert.match(b.said[0], /^Done, except step 1/);
});

test('stop, no, pause, skip, and asleep', async () => {
  const s = bench((x, i, t) => { if (x.text === 'b') t.d.stop(); return { ok: true }; });
  s.d.add(plan(['a', 'b', 'c'], { every: 5000, times: null }));
  s.d.add(plan(['z']));
  await s.idle();
  assert.equal(s.names(), 'a,b');
  assert.deepEqual(s.said, []);
  const no = bench((x) => (x.text === 'b' ? { ok: false, stopped: true, error: 'Okay, I left it.' } : { ok: true }));
  no.d.add(plan(['a', 'b', 'c']));
  await no.idle();
  assert.equal(no.names(), 'a,b');
  const p = bench((x, i, t) => { if (x.text === 'a') { t.d.pause(); setTimeout(() => { t.seen = t.names(); t.d.resume(); }, 20); } return { ok: true }; });
  p.d.add(plan(['a', 'b']));
  await new Promise((r) => setTimeout(r, 40));
  await p.idle();
  assert.deepEqual([p.seen, p.names()], ['a', 'a,b']);
  const k = bench((x, i, t) => { if (x.text === 'a') t.d.skip(); return { ok: true }; });
  k.d.add(plan(['a', 'b']));
  await k.idle();
  assert.equal(k.names(), 'a,b');
  const z = bench();
  z.asleep = true;
  z.d.add(plan(['a']));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(z.names(), '', 'nothing is clicked or typed on a locked computer');
  z.asleep = false;
  await z.idle();
  assert.equal(z.names(), 'a');
});

test('stop works even while a step waits for something that never comes', async () => {
  const t = bench((x, i, b) => { setImmediate(() => b.d.stop()); return new Promise(() => {}); });
  t.d.add(plan(['ask', 'b']));
  await t.idle();
  assert.equal(t.names(), 'ask');
});

test('the end-of-thinking tag never reaches the answer, however it is cut up', async () => {
  const { thinkTagFilter } = await import('../src/main/think-tag.js');
  const go = (pieces) => { const f = thinkTagFilter(); return pieces.map((p) => f.feed(p)).join('') + f.flush(); };
  assert.equal(go(['Snow', '.</th', 'ink>', 'Sn', 'ow.']), 'Snow.');
  assert.equal(go(['Snow.</think>Snow. It is cold.']), 'Snow. It is cold.');
  assert.equal(go(['We should say hi', '</think>\n\n', 'Hello there']), 'We should say hi\nHello there');
  assert.equal(go(['</think>', 'Hello']), 'Hello');
  assert.equal(go(['a < b and 1 <', '/2']), 'a < b and 1 </2');
  assert.equal(go(['Hello ', 'world <']), 'Hello world <');
  const main = (await import('node:fs')).readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /aborted && \(ev\.type === 'text' \|\| ev\.type === 'thought'\)\) return;/);
});

test('wired up: the orb tries directions first, sleep stops them, the stop key and "Scorpion, stop" reach them', async () => {
  const read = async (f) => (await import('node:fs')).readFileSync(new URL(f, import.meta.url), 'utf8');
  const orb = await read('../src/renderer/orb-system.js'), app = await read('../src/renderer/app.js'), main = await read('../src/main/main.js');
  assert.match(orb, /if \(S\.lite && directions\(text\)\) return true;\s*return atOnce\(text\);/);
  assert.match(orb, /if \(!auto\) stopTasks\(\);/);
  assert.match(orb, /blocked: \(\) => Boolean\(O\.resting \|\| \(O\.muted && !O\.autoStopped\)\)/);
  assert.match(orb, /\(voiceBusy\(\) && !tasks\.working\)/);
  assert.match(main, /send\('lite:stop', \{\}\)/);
  assert.match(app, /onLiteStop\?\.\(\(\) => orbSys\?\.stopTasks\(\)\)/);
  assert.match(app, /if \(orbSys\?\.acting\) return;/, 'its own voice is not heard as yours');
  const { afterWake } = await import('../src/renderer/orb-commands.js');
  assert.equal(afterWake('Hey Scorpion, open Notepad, then type "Hi".'), 'open Notepad, then type "Hi".');
});

test('as speech is written down: "Scorpion keeps", "8.30pm", no pause before "press enter"', async () => {
  const { afterWake } = await import('../src/renderer/orb-commands.js');
  for (const [heard, order] of [['Scorpion keeps scrolling down until I say stop.', 'keep scrolling down until I say stop.'], ['Scorpion saved that as a routine called lunch.', 'save that as a routine called lunch.'], ['Scorpion Stops.', 'Stop.'], ['Scorpion, tries to help', 'tries to help'], ['Scorpion this is a test', 'this is a test'], ['Scorpion, news', 'news'], ['Scorpion copied that', 'copy that'], ['Scorpion skipped this step', 'skip this step']]) assert.equal(afterWake(heard), order);
  assert.deepEqual([D('every day at 8.30pm open Chrome').at, D('remind me every day at 9 p.m. to eat').at, D('remind me at 5 30 pm to eat').at], [new Date(2026, 11, 22, 20, 30).getTime(), new Date(2026, 11, 22, 21).getTime(), new Date(2026, 11, 22, 17, 30).getTime()]);
  assert.equal(D('every day at 8;30 open Chrome'), null, 'a time it does not understand is not left in the task');
  assert.deepEqual(texts('open calculator, wait one second, type 12+30 press enter. And after that tell me the battery level.'), ['open calculator', 'wait 1000', 'type 12+30', 'press enter', 'tell me the battery level']);
  assert.deepEqual(texts('in 20 minutes locked the screen'), ['lock the screen']);
  assert.deepEqual([parseTaskControl('Paws.', { working: true }), parseTaskControl('paws')], [{ do: 'pause' }, null]);
});
