import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isVoiceFrame, describeSound, frameFeatures } from '../src/renderer/voice-focus.js';
import { parseSoundCheck, parseSwitch } from '../src/renderer/orb-commands.js';

const R = 16000, N = 2048;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());

// A voice: a stack of harmonics shaped by three formants, with a little breath.
function voice(f0, amp = 0.2, noise = 0.01) {
  const d = new Float32Array(N);
  for (let h = 1; h * f0 < 4000; h++) {
    const f = h * f0;
    const env = 0.6 * Math.exp(-((f - 500) ** 2) / (2 * 250 ** 2)) + 0.5 * Math.exp(-((f - 1500) ** 2) / (2 * 400 ** 2)) + 0.3 * Math.exp(-((f - 2500) ** 2) / (2 * 500 ** 2)) + 0.02;
    for (let i = 0; i < N; i++) d[i] += (amp * env * Math.sin((2 * Math.PI * f * i) / R + h)) / 2;
  }
  for (let i = 0; i < N; i++) d[i] += gauss() * noise;
  return d;
}
const white = (a) => Float32Array.from({ length: N }, () => gauss() * a);
const fan = () => Float32Array.from({ length: N }, (_, i) => 0.08 * Math.sin((2 * Math.PI * 90 * i) / R) + 0.04 * Math.sin((2 * Math.PI * 180 * i) / R) + gauss() * 0.01);
const click = () => { const d = new Float32Array(N); for (const at of [300, 1200]) for (let i = 0; i < 80; i++) d[at + i] = gauss() * 0.5 * Math.exp(-i / 15); return d; };
const share = (make, n = 30) => { let k = 0; for (let i = 0; i < n; i++) if (isVoiceFrame(make())) k++; return k / n; };
// A few seconds of one kind of sound, as the room check would hear it.
const seconds = (make, frames = 36) => { const out = new Float32Array(frames * N); for (let i = 0; i < frames; i++) out.set(make(i), i * N); return out; };

test('a human voice is a voice, whatever its pitch or loudness', () => {
  for (const f0 of [100, 140, 200, 260]) assert.ok(share(() => voice(f0)) > 0.95, `f0 ${f0}`);
  assert.ok(share(() => voice(150, 0.03, 0.002)) > 0.95, 'quiet speech');
});

test('fans, hiss, clicks and keyboards are not a voice', () => {
  assert.equal(share(() => fan()), 0, 'a fan hums low');
  assert.equal(share(() => white(0.1)), 0, 'hiss is flat');
  assert.equal(share(() => click()), 0, 'clicks are flat and short');
  const f = frameFeatures(fan());
  assert.ok(f.lowShare > 0.5, 'its energy is rumble');
});

test('asked what the room sounds like, it says what it hears, in a few words', () => {
  assert.match(describeSound(seconds(() => white(0.0005))), /very quiet/);
  assert.match(describeSound(seconds(() => voice(150))), /voices/);
  assert.match(describeSound(seconds(() => fan())), /low hum/);
  assert.match(describeSound(seconds((i) => (i % 9 === 0 ? click() : white(0.004)))), /clicks or taps/);
  assert.match(describeSound(seconds(() => white(0.06))), /hiss/);
  assert.match(describeSound(new Float32Array(100)), /could not listen long enough/);
});

test('it listens to the room only when asked, and blocking noise is a switch', () => {
  for (const say of ["what's that noise", 'what is that sound', 'identify the background noises', 'what do you hear', 'listen to the background sounds', 'Scorpion, what are the background noises around me', 'tell me the sounds in the background']) {
    assert.equal(parseSoundCheck(say), true, say);
  }
  for (const say of ['what is the weather', 'turn up the sound', 'play some music', 'what time is it', 'block background noises']) {
    assert.equal(parseSoundCheck(say), false, say);
  }
  assert.deepEqual(parseSwitch('block background noises'), { key: 'noise', on: true });
  assert.deepEqual(parseSwitch('turn on noise cancellation'), { key: 'noise', on: true });
  assert.deepEqual(parseSwitch('stop blocking background noise'), { key: 'noise', on: false });
  assert.deepEqual(parseSwitch('turn off background noise blocking'), { key: 'noise', on: false });
  assert.deepEqual(parseSwitch('allow background sounds'), { key: 'noise', on: false });
});

test('Scorpion waits until you have finished talking: a pause to think does not end your turn', async () => {
  const { endPause } = await import('../src/renderer/voice.js');
  // never the old 0.6 to 0.8 seconds, and longer the longer you have spoken
  assert.ok(endPause(1000) >= 1400, 'a short sentence still gets a second and a half');
  assert.ok(endPause(5000) > endPause(1000) && endPause(12000) > endPause(5000), 'longer talk, longer patience');
  // a sentence that trails off gets more time, a finished one a little less
  assert.ok(endPause(4000, 'I was thinking that we could, and') > endPause(4000, 'I was thinking that we could.') + 1000);
  assert.ok(endPause(4000, 'Remind me about the meeting,') > endPause(4000, null) + 1000);
  assert.ok(endPause(4000, 'What time is it?') < endPause(4000, null));
  assert.equal(endPause(4000, ''), endPause(4000, null), 'no text yet: the usual wait');
  assert.ok(endPause(4000, 'Tell me about the history of') > endPause(4000, 'Tell me about the history of Rome.'), 'a dangling word');
});

// ---- the recorder, with a pretend microphone: frames go in one at a time, as the audio graph would deliver them ----
async function listenTo(frames, options = {}) {
  const { Recorder } = await import('../src/renderer/voice.js');
  let node = null;
  const connectable = () => ({ connect(next) { return next; }, frequency: {}, Q: {} });
  const realNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const realCtx = globalThis.AudioContext;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => ({ getAudioTracks: () => [{ muted: false }], getTracks: () => [{ stop() {} }] }) } } });
  globalThis.AudioContext = class {
    constructor() { this.destination = {}; }
    createMediaStreamSource() { return connectable(); }
    createBiquadFilter() { return connectable(); }
    createScriptProcessor() { node = { ...connectable(), onaudioprocess: null }; return node; }
    close() { return Promise.resolve(); }
  };
  const ends = [];
  const recorder = new Recorder();
  try {
    await recorder.start({ onEnd: (pcm) => ends.push(pcm.length), ...options });
    for (const frame of frames) { if (node?.onaudioprocess) node.onaudioprocess({ inputBuffer: { getChannelData: () => frame } }); }
  } finally {
    node && (node.onaudioprocess = null);
    if (realNav) Object.defineProperty(globalThis, 'navigator', realNav); else delete globalThis.navigator;
    globalThis.AudioContext = realCtx;
  }
  return ends;
}
const times = (n, make) => Array.from({ length: n }, () => make());

test('a pause to think does not end the turn; the end of the thought does', async () => {
  const talk = () => voice(150);
  const hush = () => white(0.0005);
  // 1 s of talk, a 1 s pause (the old recorder answered here), 1 s more talk, then silence
  const ends = await listenTo([...times(8, talk), ...times(8, hush), ...times(8, talk), ...times(16, hush)]);
  assert.equal(ends.length, 1, 'one turn, not two');
  assert.ok(ends[0] > R * 2.5, 'with both parts of what was said');
  // a pause of a second and a half, with nothing after: the turn is over
  assert.equal((await listenTo([...times(8, talk), ...times(16, hush)])).length, 1);
  // while the pause is still short, nothing has ended yet
  assert.equal((await listenTo([...times(8, talk), ...times(8, hush)])).length, 0, 'a second of quiet is not the end');
});

test('a sentence that trails off is given more time still', async () => {
  const talk = () => voice(150);
  const hush = () => white(0.0005);
  const frames = [...times(8, talk), ...times(13, hush)]; // about 1.7 s of quiet
  assert.equal((await listenTo(frames, { hint: () => 'I was thinking that we could.' })).length, 1, 'a finished sentence: over');
  assert.equal((await listenTo(frames, { hint: () => 'I was thinking that we could, and' })).length, 0, 'trailing off: still waiting');
});

test('noises that are not a voice never start a turn', async () => {
  assert.equal((await listenTo([...times(40, () => fan()), ...times(20, () => white(0.0005))])).length, 0, 'a fan');
  assert.equal((await listenTo([...times(40, () => click()), ...times(20, () => white(0.0005))])).length, 0, 'a keyboard');
  assert.equal((await listenTo([...times(40, () => white(0.1)), ...times(20, () => white(0.0005))])).length, 0, 'hiss');
  assert.equal((await listenTo([...times(8, () => voice(150)), ...times(24, () => white(0.0005))])).length, 1, 'but a voice does');
});

const rms = (d) => Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length);

test('a TV or people across the room do not keep Scorpion listening after you stop, even when you start softly', async () => {
  const tv = () => voice(210, 0.1); // a voice about a sixth as loud as yours, talking on and on
  assert.ok(rms(tv()) > 0.04, 'the TV is loud enough that the recorder used to count it as speech');
  // a second of the quiet room (a real microphone hears it before you speak), then "um…" softly, then you, then only the TV
  const frames = [...times(8, () => white(0.0005)), ...times(2, () => voice(150, 0.08)), ...times(8, () => voice(150, 0.5)), ...times(40, tv)];
  const ends = await listenTo(frames);
  assert.equal(ends.length, 1, 'your turn ends on your pause, with the TV still talking');
  assert.ok(ends[0] < R * 3.5, 'and the TV did not stretch it out');
});

test('speaking a little softer is still you: the turn is not cut', async () => {
  const ends = await listenTo([...times(8, () => voice(150, 0.5)), ...times(8, () => voice(150, 0.25)), ...times(16, () => white(0.0005))]);
  assert.equal(ends.length, 1);
  assert.ok(ends[0] > R * 1.8, 'with the softer part too');
});

test('another voice as loud as yours still counts (it may be you, moving): only a much quieter one is left out', async () => {
  const ends = await listenTo([...times(8, () => voice(150, 0.5)), ...times(16, () => voice(200, 0.45))]);
  assert.equal(ends.length, 0, 'still listening');
});

// 0.1.97: "listening, no words, and it never stops". A voice's pitch (85 to 250 Hz) and first harmonics were left out of what
// counted as a voice, so most frames of clear speech were taken for noise; and the room's "quiet" rose with the voice it missed.
const vowel = (f0, sec, amp, seed = 1) => {
  const a = new Float32Array(Math.floor(16000 * sec));
  let s = seed;
  for (let i = 0; i < a.length; i++) {
    let v = 0;
    for (let h = 1; h * f0 < 4000; h++) {
      const f = h * f0;
      const formant = Math.exp(-(((f - 600) / 250) ** 2)) + 0.6 * Math.exp(-(((f - 1100) / 300) ** 2)) + 0.3 * Math.exp(-(((f - 2500) / 400) ** 2)) + 0.35 / h;
      v += formant * Math.sin((2 * Math.PI * f * i) / 16000 + h);
    }
    const syllable = 0.55 + 0.45 * Math.sin((2 * Math.PI * 3 * i) / 16000); // three syllables a second
    s = (s * 16807) % 2147483647;
    a[i] = v * syllable + (s / 2147483647 - 0.5) * 0.02;
  }
  const rms = Math.sqrt(a.reduce((t, v) => t + v * v, 0) / a.length);
  return a.map((v) => (v / rms) * amp);
};

test('a low or ordinary voice counts as a voice, hiss and rumble do not', async () => {
  const { isVoiceFrame } = await import('../src/renderer/voice-focus.js');
  for (const f0 of [95, 120, 210]) {
    const a = vowel(f0, 1, 0.06);
    let v = 0, n = 0;
    for (let at = 0; at + 2048 <= a.length; at += 2048, n++) if (isVoiceFrame(a.subarray(at, at + 2048))) v++;
    assert.ok(v / n >= 0.7, `${f0} Hz: ${v}/${n} frames`);
  }
  let s = 3, lp = 0;
  const noise = (fn) => { const a = new Float32Array(16000); for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = fn(s / 2147483647 - 0.5); } return a; };
  for (const [name, a] of [['hiss', noise((r) => r * 0.1)], ['fan', noise((r) => (lp = lp * 0.97 + r * 0.1))]]) {
    let v = 0;
    for (let at = 0; at + 2048 <= a.length; at += 2048) if (isVoiceFrame(a.subarray(at, at + 2048))) v++;
    assert.ok(v <= 1, `${name}: ${v} frames (a turn needs two within half a second)`);
  }
});

test('the recorder hears a turn start and end, and noise alone never starts one', async () => {
  const { Recorder } = await import('../src/renderer/voice.js');
  let node = null;
  const fakeNode = () => ({ connect() {}, frequency: {}, Q: {} });
  globalThis.AudioContext = class { createMediaStreamSource() { return fakeNode(); } createBiquadFilter() { return fakeNode(); } createScriptProcessor() { node = fakeNode(); return node; } close() { return Promise.resolve(); } };
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia: async () => ({ getAudioTracks: () => [{ muted: false }], getTracks: () => [{ stop() {} }] }) } }, configurable: true });
  async function listen(pcm) {
    const r = new Recorder();
    let ended = null, heardAt = null;
    await r.start({ vad: true, voiceFocus: true, pauseMs: 2000, onEnd: (p) => { ended = p; } });
    for (let at = 0; at + 2048 <= pcm.length && !ended; at += 2048) {
      node.onaudioprocess({ inputBuffer: { getChannelData: () => pcm.subarray(at, at + 2048) } });
      if (heardAt === null && r.heard) heardAt = (at + 2048) / 16000;
    }
    if (r.active) r.stop();
    return { heardAt, ended: Boolean(ended) };
  }
  const room = (sec, amp) => { let s = 9; return Float32Array.from({ length: 16000 * sec }, () => { s = (s * 16807) % 2147483647; return (s / 2147483647 - 0.5) * amp * 3.4; }); };
  const join = (...parts) => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
  for (const [f0, amp, bg] of [[95, 0.05, 0.002], [120, 0.03, 0.01], [210, 0.02, 0.005]]) {
    const bed = room(3, bg);
    const r = await listen(join(room(2, bg), vowel(f0, 3, amp).map((v, i) => v + bed[i]), room(4, bg)));
    assert.ok(r.heardAt !== null && r.heardAt < 2.8, `${f0} Hz voice heard (at ${r.heardAt})`);
    assert.ok(r.ended, `${f0} Hz: the turn ends after the pause`);
  }
  assert.equal((await listen(room(8, 0.03))).heardAt, null, 'a hiss is never a turn');
});
