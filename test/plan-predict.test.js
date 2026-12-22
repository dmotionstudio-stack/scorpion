import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { currentPlan, nextRound, roundMark, endNote, MAX_PLAN_ROUNDS } from '../src/main/plan-runner.js';
import { createPredictor, firstWord } from '../src/renderer/predict.js';
import { createLoopGuard, HARD_STEPS } from '../src/main/agent.js';

// 0.1.98: Build works through its plan to the end, the plan panel shows what runs in the background, and the chat box predicts.
const plan = (...st) => st.map((s, i) => ({ title: `step ${i + 1}`, status: s }));

test('the plan: this answer\'s own, or the one Plan mode just proposed; never an older one', () => {
  const blocks = [];
  const proposed = { role: 'assistant', mode: 'plan', blocks: [{ type: 'plan', steps: plan('pending', 'pending') }] };
  assert.equal(currentPlan([{ role: 'user' }, proposed, { role: 'user' }, { role: 'assistant', blocks }], blocks).length, 2);
  const built = { role: 'assistant', mode: 'build', blocks: [{ type: 'plan', steps: plan('done', 'pending') }] };
  assert.deepEqual(currentPlan([built, { role: 'user' }, { role: 'assistant', blocks }], blocks), [], 'an unfinished older build does not restart');
  const own = [{ type: 'plan', steps: plan('in_progress') }];
  assert.equal(currentPlan([proposed, { role: 'assistant', blocks: own }], own)[0].status, 'in_progress');
});

test('Build goes on until every step is done, and stops for Stop, a no, an error, no progress or the limit', () => {
  const steps = plan('done', 'in_progress', 'pending');
  const go = nextRound({ mode: 'build', steps, round: 1 });
  assert.deepEqual([go.go, go.index, go.total, go.step.title], [true, 2, 3, 'step 2']);
  assert.equal(nextRound({ mode: 'build', steps: plan('done', 'done'), round: 1 }).why, 'done');
  assert.equal(nextRound({ mode: 'build', steps: [], round: 1 }).why, 'done');
  assert.equal(nextRound({ mode: 'plan', steps, round: 1 }).why, 'off');
  assert.equal(nextRound({ mode: 'chat', steps, round: 1 }).why, 'off');
  assert.equal(nextRound({ mode: 'build', enabled: false, steps, round: 1 }).why, 'off');
  assert.equal(nextRound({ mode: 'build', steps, round: 1, stopped: true }).why, 'stopped');
  assert.equal(nextRound({ mode: 'build', steps, round: 1, denied: true }).why, 'denied');
  assert.equal(nextRound({ mode: 'build', steps, round: MAX_PLAN_ROUNDS + 1 }).why, 'limit');
  const blocks = [{ type: 'tool' }];
  const before = roundMark(steps, blocks);
  assert.equal(nextRound({ mode: 'build', steps, round: 2, before, blocks }).why, 'stuck', 'nothing used, plan unchanged');
  assert.ok(nextRound({ mode: 'build', steps, round: 2, before, blocks: [...blocks, { type: 'tool' }] }).go, 'a tool ran: progress');
  assert.ok(nextRound({ mode: 'build', steps: plan('done', 'done', 'pending'), round: 2, before, blocks }).go, 'a step finished: progress');
  assert.match(endNote('limit', steps), /Paused after 12 rounds with 2 steps left/);
  assert.match(endNote('stuck', steps), /Waiting for you: 2 steps left/);
  assert.equal(endNote('done', steps), '');
  const g = createLoopGuard();
  for (let i = 0; i < HARD_STEPS; i++) g.step();
  assert.equal(g.step(), 'hard');
  g.newRound();
  assert.equal(g.step(), null, 'each round has its own step budget');
});

test('main.js runs the rounds; the panel shows the background work', () => {
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /const next = nextRound\(\{ mode: LITE \? 'build' : settings\.mode, enabled: settings\.autoContinue !== false, steps, round, stopped: controller\.signal\.aborted, denied, before, blocks: assistant\.blocks \}\);/);
  assert.match(main, /thread\.history = await raceAbort\(runTurnWith\(source, \{ \.\.\.turn, history: thread\.history, text: continuationPrompt\(steps\) \}\), controller\.signal, thread\.history\);/);
  assert.match(main, /if \(!answer\) denied = true;/);
  assert.match(main, /orb, settings, agent, guard, rag: searcher/);
  const app = fs.readFileSync(new URL('../src/renderer/app.js', import.meta.url), 'utf8');
  assert.match(app, /\$\('#plan-work'\)\.innerHTML = backgroundWorkHtml\(\);/);
  assert.match(app, /is working on: /);
  assert.match(app, /Running: \$\{esc\(p\.id\)\}/);
  assert.match(app, /message\$\{waitingMsgs === 1 \? '' : 's'\} queued/);
  const html = fs.readFileSync(new URL('../src/renderer/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="plan-progress"[\s\S]*id="plan-list"[\s\S]*id="plan-work"/);
  assert.match(html, /id="auto-continue"/);
  const store = fs.readFileSync(new URL('../src/main/store.js', import.meta.url), 'utf8');
  assert.match(store, /autoContinue: true,/);
  assert.match(store, /predictText: true,/);
});

test('prediction text: from what you typed before, then words', () => {
  const p = createPredictor(['Build me a todo app in React', 'what is the weather tomorrow', 'open notepad please', 'open notepad please']);
  assert.equal(p('Buil'), 'd me a todo app in React');
  assert.equal(p('build me'), ' a todo app in React', 'case does not matter');
  assert.equal(p('the weather tom'), 'orrow');
  assert.equal(p('EXPL'), 'AIN', 'shouting stays shouting');
  assert.equal(p('x'), '');
  assert.equal(p('/plan'), '', 'never over a /command');
  assert.equal(p('line one\nline'), '', 'not in a message of several lines');
  assert.equal(p('zzqq'), '');
  assert.equal(firstWord(' a todo app'), ' a');
  assert.equal(firstWord('orrow please'), 'orrow');
});

test('the chat box shows it faded, Tab takes it, → a word, Esc hides it', () => {
  const app = fs.readFileSync(new URL('../src/renderer/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(!open && guessKey\(e\)\) return;/);
  assert.match(app, /if \(e\.key === 'Tab' && !e\.shiftKey\) take = guess\.text;/);
  assert.match(app, /e\.key === 'ArrowRight'[^\n]*take = firstWord\(guess\.text\);/);
  assert.match(app, /if \(!spoken && !orb\) learnTyped\(text\);/);
  assert.match(app, /guess\.text = S\.settings\.predictText !== false && atEnd/);
  const html = fs.readFileSync(new URL('../src/renderer/index.html', import.meta.url), 'utf8');
  assert.match(html, /<div class="input-ghost" id="input-ghost" aria-hidden="true"><\/div>\s*<textarea id="input"/);
  assert.match(fs.readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8'), /typedMessages: invoke\('chat:typed'\)/);
});

test('Stop is held down for 3 seconds, with a button that fills while it is held (0.1.99+)', () => {
  const app = fs.readFileSync(new URL('../src/renderer/app.js', import.meta.url), 'utf8');
  assert.match(app, /const STOP_HOLD_MS = 3000;/);
  assert.match(app, /stopTimer = setTimeout\(stopNow, STOP_HOLD_MS\);/);
  assert.doesNotMatch(app, /\$\('#stop'\)\.onclick = \(\) => \{ speaker\.stop\(\)/, 'a click alone no longer stops');
  assert.match(app, /for \(const ev of \['pointerup', 'pointercancel', 'pointerleave'\]\)[^\n]*stopRelease\(\); toast\('Hold Stop down for 3 seconds/);
  assert.match(app, /e\.key === ' ' \|\| e\.key === 'Enter'\) && !e\.repeat\) \{ e\.preventDefault\(\); stopHold\(\)/, 'the keyboard holds too');
  assert.match(fs.readFileSync(new URL('../src/renderer/styles.css', import.meta.url), 'utf8'), /#stop\.holding \.hold-fill \{ width: 100%; transition: width 3s linear; \}/);
  assert.match(fs.readFileSync(new URL('../src/renderer/index.html', import.meta.url), 'utf8'), /id="stop"[^>]*>\s*<span class="hold-fill"[\s\S]*Hold to stop/);
});

test('Stop ends an answer at once: a stop while waiting or reading is not lost, and the chat gives up on a slow engine (0.1.101)', async () => {
  const { raceAbort } = await import('../src/main/abort-race.js');
  const slow = new Promise((r) => setTimeout(() => r('late'), 400));
  const c = new AbortController();
  const t0 = Date.now();
  setTimeout(() => c.abort(), 20);
  assert.equal(await raceAbort(slow, c.signal, 'kept', 60), 'kept', 'after the grace time it gives up');
  assert.ok(Date.now() - t0 < 300);
  assert.equal(await raceAbort(Promise.resolve('done'), new AbortController().signal, 'kept', 60), 'done', 'no stop: the real result');
  const quick = new AbortController();
  quick.abort();
  assert.equal(await raceAbort(new Promise((r) => setTimeout(() => r('wound down'), 10)), quick.signal, 'kept', 200), 'wound down', 'an engine that stops in time is used');
  await assert.rejects(raceAbort(Promise.reject(new Error('x')), new AbortController().signal, null, 10), /x/);
  const engine = fs.readFileSync(new URL('../src/main/engine.js', import.meta.url), 'utf8');
  assert.match(engine, /if \(signal\?\.aborted\) throw new Error\('Stopped'\);/);
  assert.match(engine, /signal\?\.addEventListener\('abort', wake, \{ once: true \}\)/, 'waiting for a lane ends on stop');
  assert.match(engine, /if \(signal\?\.aborted\) break; \/\/ stopped before this part began/);
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.equal((main.match(/await raceAbort\(runTurnWith\(/g) || []).length, 3, 'first, fallback and plan rounds');
  assert.match(main, /if \(controller\.signal\.aborted\) assistant\.stopped = true; \/\/ stopped while waiting or reading/);
});
