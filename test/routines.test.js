import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDirections, parseTaskControl, parseWaiting, matchWaiting, whenText, reminder, createDirections } from '../src/shared/directions.js';
import { parseRoutine, findRoutine, withRoutine, nameTaken } from '../src/shared/routines.js';
import { parseOrders } from '../src/shared/voice-mouse.js';
import { parseQuickControl, parseAction, instantCommand, bestApp } from '../src/renderer/orb-commands.js';

const APPS = ['Notepad', 'Google Chrome', 'Calculator', 'Spotify'].map((name) => ({ name, id: name }));
const quick = (t) => { const a = parseAction(t); return Boolean(instantCommand(t) || parseOrders(t) || parseQuickControl(t) || (a && (!a.open || bestApp(a.open, APPS)))); };
const now = new Date(2026, 11, 22, 14, 0, 0).getTime();
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
const D = (t) => parseDirections(t, { quick, whole: (x) => Boolean(parseOrders(x)), now });

test('every day, tomorrow, tonight', () => {
  for (const [t, when, say] of [
    ['remind me every day at 9 am to take my pills', at(23, 9), 'take my pills'],
    ['remind me to take my pills every day at 9', at(23, 9), 'take my pills'],
    ['every evening at 8:30 remind me to lock the door', at(22, 20, 30), 'lock the door'],
    ['remind me at 6 pm every day to walk the dog', at(22, 18), 'walk the dog'],
    ['every morning remind me to stretch', at(23, 9), 'stretch'],
  ]) { const p = D(t); assert.deepEqual([p?.daily, p?.at, p?.steps, p?.times], [true, when, [{ say }], null], t); }
  for (const [t, when] of [
    ['remind me tomorrow at 9 to call the bank', at(23, 9)], ['remind me to call the bank tomorrow at 3', at(23, 15)], ['remind me tomorrow to call the bank', at(23, 9)],
    ['remind me tonight at 8 to call the bank', at(22, 20)], ['tomorrow morning at 7 remind me to call the bank', at(23, 7)],
  ]) { const p = D(t); assert.deepEqual([p?.daily, p?.at, p?.steps, p?.times], [undefined, when, [{ say: 'call the bank' }], 1], t); }
  assert.deepEqual([D('every day at 9 am open Chrome').steps[0].text, D('open Chrome every day at 9 am').at], ['open Chrome', at(23, 9)]);
  for (const t of ['write a poem every day', 'find a flight tomorrow at 9', 'what is the weather tomorrow', 'tell me what I should eat every day']) assert.equal(D(t), null, t);
  assert.equal(D('remind me every hour to drink water').at, now + 3_600_000, 'the first one comes after an hour, not at once');
});

test('asking about reminders, and cancelling them', () => {
  for (const t of ['what reminders do I have?', 'What are my reminders', 'list my timers', 'do I have any reminders', 'my reminders', 'show me my reminders', 'what timers are running']) assert.deepEqual(parseWaiting(t), { do: 'list' }, t);
  for (const t of ['cancel all my reminders', 'cancel my timers', 'delete all of the reminders', 'stop all timers', 'clear my reminders']) assert.equal(parseWaiting(t)?.which, 'all', t);
  assert.deepEqual(parseWaiting('cancel the water reminder'), { do: 'cancel', which: 'words', about: 'water' });
  assert.deepEqual(parseWaiting('delete the reminder to call my mom'), { do: 'cancel', which: 'words', about: 'call my mom' });
  assert.deepEqual(parseWaiting('stop reminding me to drink water'), { do: 'cancel', which: 'words', about: 'drink water' });
  assert.deepEqual([parseWaiting('cancel reminder 2').which, parseWaiting('cancel the second reminder').which, parseWaiting('cancel the last reminder').which, parseWaiting('cancel that reminder').which, parseWaiting('cancel my reminder').which], [2, 2, 'last', 'last', 'one']);
  for (const t of ['what is a timer', 'stop', 'cancel everything', 'open the reminders app', 'remind me in 5 minutes to eat', 'delete the file reminders.txt', 'stop the music', 'how do timers work']) assert.equal(parseWaiting(t), null, t);
  const list = [{ id: 1, title: 'drink water', when: 'every hour, next at 3:00 PM' }, { id: 2, title: 'call your mom', when: 'at 5:00 PM' }, { id: 3, title: 'call the bank', when: 'tomorrow at 9:00 AM' }];
  const ids = (a) => matchWaiting(list, a).map((x) => x.id);
  assert.deepEqual([ids('water'), ids('drinking water'), ids('call my mom'), ids('call'), ids('the dentist'), ids('5:00')], [[1], [1], [2], [2, 3], [], [2]]);
});

test('routines: made, found by name, told and deleted', () => {
  const S = (t) => { const r = parseRoutine(t); return r && [r.do, r.name, r.text]; };
  assert.deepEqual(S('When I say start work, open Chrome, open my email and set the volume to 30.'), ['save', 'start work', 'open Chrome, open my email and set the volume to 30']);
  assert.deepEqual(S('when I say start work open Chrome, then open Spotify'), ['save', 'start work', 'open Chrome, then open Spotify']);
  assert.deepEqual(S('When I say "movie time", turn the volume to 60 and open Spotify'), ['save', 'movie time', 'turn the volume to 60 and open Spotify']);
  assert.deepEqual(S('Whenever I say good night. I want you to lock the screen.'), ['save', 'good night', 'lock the screen']);
  assert.deepEqual(S('create a routine called focus: mute the sound and close Spotify'), ['save', 'focus', 'mute the sound and close Spotify']);
  assert.deepEqual(S('make a morning routine: open Chrome and tell me the time'), ['save', 'morning', 'open Chrome and tell me the time']);
  assert.deepEqual(parseRoutine('save that as a routine called lunch break'), { do: 'saveLast', name: 'lunch break' });
  for (const t of ['what routines do I have', 'list my routines', 'my routines']) assert.deepEqual(parseRoutine(t), { do: 'list' }, t);
  assert.deepEqual([parseRoutine('what does start work do'), parseRoutine('delete the start work routine')], [{ do: 'tell', name: 'start work' }, { do: 'delete', name: 'start work' }]);
  for (const t of ['when I say hello people often ignore me', 'what is a good morning routine', 'if I say no, is that rude?', 'when is lunch', 'save that as letter.docx', 'open Chrome', 'write a workout routine for me']) assert.equal(parseRoutine(t), null, t);
  assert.equal(parseRoutine('When I say start work, open Chrome', { lang: 'fr' }), null);
  let list = withRoutine(withRoutine([], { name: 'start work', text: 'open Chrome' }), { name: 'good night', text: 'lock the screen' });
  for (const t of ['start work', 'Start work.', 'Scorpion, start work please', 'run my start work routine', 'do start work', 'startwork']) assert.equal(findRoutine(list, t)?.name, 'start work', t);
  assert.equal(findRoutine(list, 'Goodnight!')?.name, 'good night');
  for (const t of ['start working on my essay', 'work', 'good', 'routine']) assert.equal(findRoutine(list, t), null, t);
  list = withRoutine(list, { name: 'Start Work', text: 'open Spotify' });
  assert.deepEqual([list.length, list.at(-1).text], [2, 'open Spotify']);
  assert.ok(nameTaken('stop') && nameTaken('Yes') && !nameTaken('good night'));
});

// ---- the runner, on a pretend clock ----
function bench(start = now, kept = []) {
  const t = { now: start, log: [], said: [], kept, asleep: false };
  t.d = createDirections({ now: () => t.now, wait: async (ms) => { if (t.now < t.end) t.now += ms; await new Promise((r) => setImmediate(r)); }, blocked: () => t.asleep, say: (l) => t.said.push(l), keep: (l) => { t.kept = JSON.parse(JSON.stringify(l)); },
    step: async (s, info) => { t.log.push([t.now, s.say ? reminder(s.say, info.late, t.now) : s.text]); return t.act?.(s) || { ok: true, spoke: Boolean(s.say) }; } });
  t.until = async (end) => { t.end = end; for (let i = 0; i < 400_000 && t.now < end; i++) await new Promise((r) => setImmediate(r)); for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  t.close = () => t.d.cancel(t.d.waiting.map((j) => j.id));
  return t;
}
const names = (t) => t.log.map((x) => x[1]);

test('a reminder is still there after a restart, and one that was missed is told', async () => {
  const a = bench();
  a.d.add(D('remind me in 30 minutes to call my mom'));
  a.d.add(D('remind me every hour to drink water'));
  a.d.add(D('in 30 minutes lock the screen'));
  a.d.add(D('open Notepad, then close Notepad'));
  const file = a.kept;
  assert.deepEqual(file.map((x) => x.steps[0].say || x.steps[0].text), ['call my mom', 'drink water', 'lock the screen'], 'what is done right now is not kept');
  a.close();
  // Opened again in time: as if nothing happened.
  const b = bench(now + 600_000);
  b.d.restore(file);
  assert.equal(b.d.working, false, 'waiting is not working');
  assert.deepEqual(b.d.waiting.map((j) => j.title), ['call your mom', 'lock the screen', 'drink water']);
  await b.until(now + 2_400_000);
  assert.deepEqual(names(b).sort(), ['Reminder: call your mom.', 'lock the screen']);
  assert.deepEqual(b.kept.map((x) => x.steps[0].say), ['drink water']);
  b.close();
  // Opened again hours too late: the reminder is told, the screen is not locked, and the hourly one goes on at its usual time.
  const c = bench(now + 5.5 * 3_600_000);
  c.d.restore(file);
  await c.until(now + 5.6 * 3_600_000);
  assert.deepEqual(names(c), [`You had a reminder ${whenText(now + 1_800_000, now)}: call your mom.`]);
  assert.match(c.said.join(), /^I did not do this: lock the screen\. It was set for 2:30/);
  assert.deepEqual(c.kept.map((x) => x.next), [now + 6 * 3_600_000]);
  c.close();
  assert.deepEqual(c.kept, []);
});

test('a routine on a timer is told by its name, also after a restart', () => {
  const a = bench();
  a.d.add({ ...D('every day at 9 am open Chrome'), title: 'start work' });
  const b = bench(now, a.kept);
  b.d.restore(a.kept);
  assert.deepEqual(b.d.waiting.map((j) => [j.title, /^every day at 9:00/.test(j.when)]), [['start work', true]]);
  a.close(); b.close();
});

test('every day at the same time; a missed day is told once', async () => {
  const p = D('remind me every day at 9 am to take my pills');
  const a = bench();
  assert.match(a.d.add(p), /^Okay, every day at 9:00/);
  const file = a.kept;
  a.close();
  const b = bench(at(25, 12));
  b.d.restore(file);
  await b.until(at(25, 12, 5));
  assert.equal(b.log.length, 1);
  assert.match(b.log[0][1], /^You had a reminder .*9:00.*: take your pills\.$/);
  assert.equal(b.kept[0].next, at(26, 9));
  b.close();
});

test('stop ends what is being done, not the reminders; one that comes again keeps its next time', async () => {
  const t = bench();
  t.d.add(D('remind me every hour to drink water'));
  assert.equal(parseTaskControl('stop', { working: t.d.working }), null, 'nothing to stop: "stop" ends the conversation as before');
  let r;
  t.act = () => { r = t.d.stop(); return { ok: false }; };
  await t.until(now + 3_700_000);
  assert.deepEqual(r, { stopped: 1, kept: true });
  assert.deepEqual(t.d.waiting.map((j) => j.title), ['drink water']);
  assert.equal(t.kept[0].next, now + 7_200_000);
  assert.equal(t.d.cancel(t.d.waiting.map((j) => j.id)), 1);
  assert.deepEqual([t.d.waiting, t.kept], [[], []]);
});

test('a number of times and an end are kept too; a damaged file does no harm', async () => {
  const a = bench();
  a.d.add({ steps: [{ text: 'tick' }], times: 3, every: 60_000, until: null, at: null });
  await a.until(now + 70_000);
  assert.deepEqual([a.log.length, a.kept[0].count], [2, 2]);
  const file = a.kept;
  a.close();
  const b = bench(now + 80_000);
  b.d.restore([null, {}, { steps: 'x' }, { steps: [{ text: 'no time' }] }, ...file]);
  await b.until(now + 600_000);
  assert.deepEqual([names(b), b.d.waiting, b.kept], [['tick'], [], []]);
});

test('wired up: kept by the app in its own folder, and the orb asks for it when it starts', () => {
  const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(read('../src/main/main.js'), /h\('lite:saved'[\s\S]{0,500}voice-tasks\.json/);
  assert.match(read('../src/preload.cjs'), /liteSaved: invoke\('lite:saved'\)/);
  const orb = read('../src/renderer/orb-system.js');
  assert.match(orb, /tasks\.restore\(kept\.tasks\);\s*O\.kept = true;/);
});
