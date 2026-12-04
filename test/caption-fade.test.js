// The orb's conversation text fades away after a quiet while, instead of staying on screen for good.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createCaptionFader, fadeSeconds, FADE_CHOICES } from '../src/renderer/caption-fade.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));

// A pretend clock: timers run when the test moves time on.
function clock() {
  let now = 0;
  let id = 0;
  const timers = new Map();
  return {
    schedule: (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id; },
    cancel: (t) => { timers.delete(t); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = end;
    },
  };
}
const el = (text = '') => ({ textContent: text });
const box = () => { const set = new Set(); return { classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) } }; };

function setup({ seconds = 120, busy = () => false } = {}) {
  const c = clock();
  const b = box();
  const you = el('Hi, how are you?');
  const reply = el("I'm doing well, thanks for asking.");
  const fader = createCaptionFader({ box: b, lines: [you, reply], seconds: () => seconds, busy, schedule: c.schedule, cancel: c.cancel, fadeMs: 1500 });
  return { c, b, you, reply, fader };
}

test('after 2 minutes of nothing new, the text fades, then is cleared', () => {
  const { c, b, you, reply, fader } = setup();
  fader.touched();
  c.advance(119_000);
  assert.equal(b.classList.contains('ix-captions-faded'), false, 'not yet');
  c.advance(1_000);
  assert.equal(b.classList.contains('ix-captions-faded'), true, 'fading');
  assert.equal(reply.textContent, "I'm doing well, thanks for asking.", 'still there while it fades');
  c.advance(1_500);
  assert.deepEqual([you.textContent, reply.textContent], ['', ''], 'gone');
  assert.equal(b.classList.contains('ix-captions-faded'), false, 'ready for the next words');
});

test('new words start the wait again, and bring back text that was fading', () => {
  const { c, b, reply, fader } = setup();
  fader.touched();
  c.advance(100_000);
  reply.textContent = 'And another thing.'; fader.touched();
  c.advance(100_000);
  assert.equal(b.classList.contains('ix-captions-faded'), false, 'the wait started again');
  c.advance(20_000);
  assert.equal(b.classList.contains('ix-captions-faded'), true);
  reply.textContent = 'Something new.'; fader.touched(); // during the fade
  assert.equal(b.classList.contains('ix-captions-faded'), false);
  c.advance(1_500);
  assert.equal(reply.textContent, 'Something new.', 'the new words were not cleared');
});

test('it waits while Scorpion is listening, thinking or speaking', () => {
  let busy = true;
  const { c, b, reply, fader } = setup({ busy: () => busy });
  fader.touched();
  c.advance(10 * 60_000);
  assert.equal(b.classList.contains('ix-captions-faded'), false, 'ten minutes of a long answer: still shown');
  busy = false;
  c.advance(2_000);
  assert.equal(b.classList.contains('ix-captions-faded'), true, 'then it fades');
  c.advance(1_500);
  assert.equal(reply.textContent, '');
});

test('"Never" keeps the text; the other choices are 10 s, 30 s, 2 min and 5 min', () => {
  const { c, b, fader } = setup({ seconds: 0 });
  fader.touched();
  c.advance(60 * 60_000);
  assert.equal(b.classList.contains('ix-captions-faded'), false);
  assert.deepEqual(FADE_CHOICES, [0, 10, 30, 120, 300]);
  assert.equal(fadeSeconds(undefined), 120, 'the default: 2 minutes');
  assert.equal(fadeSeconds('300'), 300);
  assert.equal(fadeSeconds('0'), 0);
  assert.equal(fadeSeconds(7), 120, 'an odd value: the default');
  const short = setup({ seconds: 10 });
  short.fader.touched();
  short.c.advance(10_000);
  assert.equal(short.b.classList.contains('ix-captions-faded'), true);
});

test('Settings offers it, the app watches the captions, and the fade is a CSS transition', () => {
  const html = read('src/renderer/index.html');
  assert.match(html, /id="orb-captions-fade"/);
  for (const v of ['10', '30', '120', '300', '0']) assert.match(html, new RegExp(`<option value="${v}">`));
  const app = read('src/renderer/app.js');
  assert.match(app, /createCaptionFader\(\{ box: \$\('#ix-captions'\)/);
  assert.match(app, /new MutationObserver\(\(\) => captionFader\.touched\(\)\)/);
  assert.match(app, /busy: \(\) => interactState\(\) !== 'standby'/);
  assert.match(read('src/renderer/styles.css'), /\.ix-captions\.ix-captions-faded \{ opacity: 0; \}/);
  assert.match(read('src/main/store.js'), /orbCaptionsFade: 120,/);
});
