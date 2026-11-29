// Hand gestures for Interact, after ULTRON Orb UI's hand tracker
// (lib/handTracker.ts, MIT; see ORB-LICENSE.txt), extended into a full set for
// running the orb and the apps inside it. MediaPipe's hand landmarker runs here
// on WebAssembly that ships with Scorpion; its model is downloaded once into
// the model library.
//
//   Point (index finger up)          move the pointer
//   Pinch thumb + index, quickly     click / select
//   Pinch thumb + middle, quickly    right-click
//   Pinch, hold and move             drag (in an app) or spin the orb
//   Bunched fingers, then open wide  "zoom in": open what you point at
//   Two fingers up, move up/down     scroll
//   Pinch with both hands, spread    zoom in or out
//   Open hand, sweep left/right      previous / next app
//   Open hand, sweep up              home (the orb)
//   Open hand, sweep down            the Apps screen
//   Open hand, push toward screen    back
//   Thumb up / thumb down (hold)     yes / no to a question
//   Three fingers up (hold)          Files
//   Thumb + little finger out        talk / stop talking
//   Open palm held still             stop (Scorpion stops speaking)
//   Fist held                        pause / resume the hand controls
//   Fist, thrown toward the screen   swap the orb and the humanoid (any number of times)
//   Point at a shortcut and hold     open it (on the orb)

// Landmark indices of MediaPipe's hand model.
const WRIST = 0;
const THUMB_IP = 3;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const MIDDLE_TIP = 12;
const PINKY_MCP = 17;
// tip and middle joint of index, middle, ring and pinky
const FINGERS = { index: [8, 6], middle: [12, 10], ring: [16, 14], pinky: [20, 18] };
// Bones between landmarks, for the preview overlay.
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

// Pinch hysteresis: thumb-to-fingertip distance relative to hand size, so a
// pinch doesn't flicker on and off at the threshold.
export const PINCH_ON = 0.32;
export const PINCH_OFF = 0.45;
// Radians of spin per screen width of hand movement.
const ROTATE_SPEED = 5;
// Steadying the pointer and the pinch point: a One Euro filter (Casiez,
// Roussel and Vogel, CHI 2012). Held still, it smooths hard (MIN_CUTOFF, in
// hertz), so the pointer doesn't shiver; moving, it smooths less the faster
// the hand goes (BETA), so the pointer keeps up instead of trailing behind.
// Tuned on a synthetic hand at 30 frames a second (test/gestures.test.js):
// against the old fixed smoothing it's about 3.5 times less behind a hand
// moving at a normal pace and a third steadier held still. The speed is
// smoothed too (D_CUTOFF), or the camera's own shiver reads as movement.
const MIN_CUTOFF = 0.6;
const BETA = 26; // per (camera width per second)
const D_CUTOFF = 0.45; // for the speed itself
const RESTART_S = 0.25; // a point not seen for this long starts afresh where the hand is

const TAP_MS = 450; // a pinch released within this is a tap, not a drag
const TAP_MOVE = 0.06;
const DRAG_AFTER_MS = 180; // a held pinch drags (or spins) after this
const SWIPE_MS = 350;
const SWIPE_DX = 0.28; // of the camera's width
const SWIPE_DY = 0.24; // of its height
const PUSH_MS = 400;
const PUSH_GROWTH = 1.4; // the hand looks this much bigger: pushed toward the camera
const BLOOM_MS = 500; // bunched fingers opening wide within this
const THUMB_HOLD_MS = 600;
const BLOOM_FIST_MS = 800; // a longer fist is a hold, not the start of a bloom
const FIST_HOLD_MS = 1500;
const SIGN_HOLD_MS = 400;
const PALM_HOLD_MS = 1000;
const STILL_MOVE = 0.03;
const SCROLL_SPEED = 12; // notches per hand-height of movement
const COOLDOWN_MS = 900;
const THROW_MS = 450; // a fist that looks this much bigger within this long is thrown at the screen
const THROW_GROWTH = 1.3;
const THROW_COOLDOWN_MS = 1100;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// A One Euro filter for a point (x, y in 0..1); t in seconds.
export function pointFilter({ minCutoff = MIN_CUTOFF, beta = BETA, dCutoff = D_CUTOFF } = {}) {
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  let last = null; // { x, y, dx, dy, t }
  return (p, t) => {
    const dt = last ? t - last.t : 0;
    if (!last || dt <= 0 || dt > RESTART_S) {
      last = { x: p.x, y: p.y, dx: 0, dy: 0, t };
      return { x: p.x, y: p.y };
    }
    const ad = alpha(dCutoff, dt);
    const dx = last.dx + ad * ((p.x - last.x) / dt - last.dx);
    const dy = last.dy + ad * ((p.y - last.y) / dt - last.dy);
    const a = alpha(minCutoff + beta * Math.hypot(dx, dy), dt);
    last = { x: last.x + a * (p.x - last.x), y: last.y + a * (p.y - last.y), dx, dy, t };
    return { x: last.x, y: last.y };
  };
}

// Which fingers are stretched out, and the hand's pose:
// 'point' (index only), 'two' (index and middle), 'three' (index, middle,
// ring), 'open' (all four), 'fist' (none), 'thumbUp' / 'thumbDown' (fist with
// the thumb out), 'shaka' (thumb and little finger out), or 'other'.
export function handPose(lm) {
  const size = dist(lm[WRIST], lm[MIDDLE_MCP]);
  const out = {};
  for (const [name, [tip, pip]] of Object.entries(FINGERS)) out[name] = dist(lm[tip], lm[WRIST]) > dist(lm[pip], lm[WRIST]) * 1.08;
  out.thumb = size > 1e-6 && dist(lm[THUMB_TIP], lm[MIDDLE_MCP]) > size * 0.85 && dist(lm[THUMB_TIP], lm[WRIST]) > dist(lm[THUMB_IP], lm[WRIST]);
  const n = ['index', 'middle', 'ring', 'pinky'].filter((f) => out[f]).length;
  let pose = 'other';
  if (n === 4) pose = 'open';
  else if (n === 0 && out.thumb && lm[THUMB_TIP].y < lm[INDEX_MCP].y - size * 0.4) pose = 'thumbUp';
  else if (n === 0 && out.thumb && lm[THUMB_TIP].y > lm[PINKY_MCP].y + size * 0.4) pose = 'thumbDown';
  else if (n === 0) pose = 'fist';
  else if (out.index && out.middle && !out.ring && !out.pinky) pose = 'two';
  else if (out.index && out.middle && out.ring && !out.pinky) pose = 'three';
  else if (out.pinky && out.thumb && !out.index && !out.middle && !out.ring) pose = 'shaka';
  else if (out.index && !out.middle && !out.ring && !out.pinky) pose = 'point';
  return { fingers: out, pose, size };
}

export function createGestures() {
  return { hands: new Map(), mode: 'idle', spinGrab: null, zoomDist: null, spinSince: 0, lastSwipe: -Infinity, lastPush: -Infinity, lastBloom: -Infinity, lastThrow: -Infinity };
}

// One video frame: the landmarks of each hand and its "Left"/"Right" label.
// Returns what happened this frame (positions are 0..1 across the mirrored
// camera view):
//   hands, mode ('idle'|'spin'|'zoom'), pose (of a single hand)
//   rotate: [dTheta, dPhi] | null    zoom: factor | null (below 1: closer)
//   pointer: {x, y} | null           tap / rightTap / bloom: {x, y} | null
//   drag: { phase: 'start'|'move'|'end', x, y } | null
//   scroll: lines (up positive) | null
//   swipe: 'left'|'right'|'up'|'down'|null   push: boolean   throw: boolean   thumb: 'up'|'down'|null
//   sign: 'three'|'shaka'|null (held briefly)   hold: 'palm'|'fist'|null (held still)
export function stepGestures(g, landmarks, labels, now = performance.now()) {
  const pinched = [];
  const seen = new Set();
  const r = { pointer: null, tap: null, rightTap: null, bloom: null, drag: null, scroll: null, swipe: null, push: false, throw: false, thumb: null, sign: null, hold: null, pose: null };
  landmarks.forEach((lm, i) => {
    // Hand state is kept per label so it survives hands swapping order;
    // two hands given the same label still get one each.
    const key = seen.has(labels[i]) ? `${labels[i]}#${i}` : labels[i];
    seen.add(key);
    const { pose, size, fingers } = handPose(lm);
    if (size < 1e-6) return;
    const single = landmarks.length === 1;
    if (single) r.pose = pose;
    const ratio = dist(lm[THUMB_TIP], lm[INDEX_TIP]) / size;
    const mRatio = dist(lm[THUMB_TIP], lm[MIDDLE_TIP]) / size;
    // Mirrored, so moving your hand right moves it right on screen.
    const raw = { x: 1 - (lm[THUMB_TIP].x + lm[INDEX_TIP].x) / 2, y: (lm[THUMB_TIP].y + lm[INDEX_TIP].y) / 2 };
    const tip = { x: 1 - lm[INDEX_TIP].x, y: lm[INDEX_TIP].y };
    const palm = { x: 1 - (lm[WRIST].x + lm[MIDDLE_MCP].x) / 2, y: (lm[WRIST].y + lm[MIDDLE_MCP].y) / 2 };
    let hand = g.hands.get(key);
    if (!hand) g.hands.set(key, (hand = { pinching: false, mPinching: false, grab: raw, point: tip, hist: [], dragging: false, grabF: pointFilter(), pointF: pointFilter() }));
    const was = hand.pinching;
    if (hand.pinching && ratio > PINCH_OFF) hand.pinching = false;
    else if (!hand.pinching && ratio < PINCH_ON) hand.pinching = true;
    hand.grab = hand.grabF(raw, now / 1000);
    if (hand.pinching) pinched.push(hand.grab);
    // Pointing: the index fingertip, steadied; it follows the index finger
    // whenever it's out and the middle one isn't (so a ring or little finger
    // flickering in and out doesn't stop it), and holds still during a pinch,
    // so a tap picks what the finger was on before the pinch pulled it toward
    // the thumb.
    const pointing = pose === 'point' || (fingers.index && !fingers.middle && pose === 'other');
    if (!hand.pinching && pointing) hand.point = hand.pointF(tip, now / 1000);
    if (single && !hand.pinching && pointing) r.pointer = hand.point;

    // Pinch: a quick one is a tap; held and moved (or held long), a drag.
    if (!was && hand.pinching) hand.pinchAt = { t: now, grab: hand.grab, point: hand.point };
    if (single && hand.pinching && hand.pinchAt) {
      const moved = dist(hand.grab, hand.pinchAt.grab);
      const held = now - hand.pinchAt.t;
      const at = { x: hand.pinchAt.point.x + hand.grab.x - hand.pinchAt.grab.x, y: hand.pinchAt.point.y + hand.grab.y - hand.pinchAt.grab.y };
      if (!hand.dragging && held >= DRAG_AFTER_MS && (moved >= TAP_MOVE || held >= TAP_MS)) { hand.dragging = true; r.drag = { phase: 'start', ...hand.pinchAt.point }; }
      else if (hand.dragging) r.drag = { phase: 'move', ...at };
    }
    if (was && !hand.pinching && hand.pinchAt) {
      if (hand.dragging) r.drag = { phase: 'end', x: hand.pinchAt.point.x + hand.grab.x - hand.pinchAt.grab.x, y: hand.pinchAt.point.y + hand.grab.y - hand.pinchAt.grab.y };
      else if (now - hand.pinchAt.t < TAP_MS && dist(hand.grab, hand.pinchAt.grab) < TAP_MOVE) r.tap = hand.pinchAt.point;
    }
    if (!hand.pinching) { hand.pinchAt = null; hand.dragging = false; }

    // Thumb and middle finger: a quick pinch is a right-click.
    const mWas = hand.mPinching;
    if (hand.mPinching && mRatio > PINCH_OFF) hand.mPinching = false;
    else if (!hand.mPinching && !hand.pinching && mRatio < PINCH_ON) hand.mPinching = true;
    if (!mWas && hand.mPinching) hand.mPinchAt = now;
    if (single && mWas && !hand.mPinching && !hand.pinching && now - (hand.mPinchAt || 0) < TAP_MS) r.rightTap = hand.point;

    // Two fingers up and moving: scroll.
    if (single && pose === 'two') {
      if (hand.scrollY != null) {
        const dy = (hand.scrollY - palm.y) * SCROLL_SPEED / size * 0.2;
        if (Math.abs(dy) > 0.004) r.scroll = dy;
      }
      hand.scrollY = palm.y;
    } else hand.scrollY = null;

    // A fist: brief, then opened wide, is a "zoom in" (bloom) on what you
    // point at; held, it pauses or resumes the hand controls.
    if (pose === 'fist') {
      if (hand.fistStart == null) hand.fistStart = now;
      hand.fistAt = now;
      if (single && !hand.fistHeld && now - hand.fistStart >= FIST_HOLD_MS) { r.hold = 'fist'; hand.fistHeld = true; }
    } else if (hand.fistStart != null) {
      hand.fistRun = { start: hand.fistStart, end: hand.fistAt, held: hand.fistHeld };
      hand.fistStart = null;
      hand.fistHeld = false;
    }
    // A closed hand thrown forward: it looks bigger, quickly, and stays about where it is. It swaps the orb and the humanoid. (The
    // fist that follows, opening again, is not a "zoom in".)
    hand.fistHist = pose === 'fist' ? [...(hand.fistHist || []).filter((h) => now - h.t <= THROW_MS), { t: now, size, x: palm.x, y: palm.y }] : [];
    if (single && pose === 'fist' && now - g.lastThrow > THROW_COOLDOWN_MS) {
      const first = hand.fistHist[0];
      if (first && size > first.size * THROW_GROWTH && dist(palm, first) < SWIPE_DX) {
        r.throw = true;
        g.lastThrow = now;
        g.lastBloom = now;
        hand.fistHist = [];
      }
    }
    const run = hand.fistRun;
    if (single && pose === 'open' && run && !run.held && now - run.end < BLOOM_MS && run.end - run.start < BLOOM_FIST_MS && now - g.lastBloom > COOLDOWN_MS) {
      r.bloom = hand.point;
      g.lastBloom = now;
      hand.fistRun = null;
      hand.hist = [];
    }

    // A thumb held up or down: yes or no.
    const thumbPose = pose === 'thumbUp' ? 'up' : pose === 'thumbDown' ? 'down' : null;
    if (thumbPose !== hand.thumbPose) { hand.thumbPose = thumbPose; hand.thumbSince = now; hand.thumbFired = false; }
    if (single && thumbPose && !hand.thumbFired && now - hand.thumbSince >= THUMB_HOLD_MS) { r.thumb = thumbPose; hand.thumbFired = true; }

    // Signs held a moment: three fingers up, or thumb and little finger out.
    const sign = pose === 'three' || pose === 'shaka' ? pose : null;
    if (sign !== hand.sign) { hand.sign = sign; hand.signSince = now; hand.signFired = false; }
    if (single && sign && !hand.signFired && now - hand.signSince >= SIGN_HOLD_MS) { r.sign = sign; hand.signFired = true; }

    // An open palm held still: "stop".
    if (single && pose === 'open' && !hand.pinching) {
      if (!hand.still || dist(palm, hand.still.at) > STILL_MOVE) hand.still = { at: palm, since: now, fired: false };
      else if (!hand.still.fired && now - hand.still.since >= PALM_HOLD_MS) { r.hold = 'palm'; hand.still.fired = true; }
    } else hand.still = null;

    // The open hand's recent positions and sizes: sweeps and pushes.
    hand.hist = pose === 'open' && !hand.pinching ? [...hand.hist.filter((h) => now - h.t <= Math.max(SWIPE_MS, PUSH_MS)), { t: now, ...palm, size }] : [];
    if (single && pose === 'open' && !r.bloom) {
      const old = hand.hist.find((h) => now - h.t <= SWIPE_MS);
      if (old && now - g.lastSwipe > COOLDOWN_MS) {
        const dx = palm.x - old.x;
        const dy = palm.y - old.y;
        if (Math.abs(dx) > SWIPE_DX && Math.abs(dy) < SWIPE_DX / 2) r.swipe = dx > 0 ? 'right' : 'left';
        else if (Math.abs(dy) > SWIPE_DY && Math.abs(dx) < SWIPE_DY / 2) r.swipe = dy < 0 ? 'up' : 'down';
        if (r.swipe) { g.lastSwipe = now; hand.hist = []; }
      }
      const first = hand.hist.find((h) => now - h.t <= PUSH_MS);
      if (!r.swipe && first && now - g.lastPush > COOLDOWN_MS && size > first.size * PUSH_GROWTH && dist(palm, first) < SWIPE_DX / 2) {
        r.push = true;
        g.lastPush = now;
        hand.hist = [];
      }
    }
  });
  for (const key of g.hands.keys()) if (!seen.has(key)) g.hands.delete(key);

  const mode = pinched.length >= 2 ? 'zoom' : pinched.length === 1 ? 'spin' : 'idle';
  // A new gesture starts from where the hands are now, without a jump.
  if (mode !== g.mode) {
    g.mode = mode;
    g.spinGrab = null;
    g.zoomDist = null;
    g.spinSince = now;
  }
  let rotate = null;
  let zoom = null;
  if (mode === 'spin') {
    const grab = pinched[0];
    if (g.spinGrab && now - g.spinSince >= DRAG_AFTER_MS) {
      const dx = grab.x - g.spinGrab.x;
      const dy = grab.y - g.spinGrab.y;
      if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4) rotate = [dx * ROTATE_SPEED, dy * ROTATE_SPEED];
    }
    g.spinGrab = grab;
  } else if (mode === 'zoom') {
    const d = dist(pinched[0], pinched[1]);
    // Spreading the hands brings the orb closer (factor below 1).
    if (g.zoomDist && d > 1e-4) zoom = Math.min(1.18, Math.max(0.85, g.zoomDist / d));
    g.zoomDist = d;
  }
  return { hands: landmarks.length, mode, rotate, zoom, ...r };
}

// Camera errors in words a person can act on.
export function cameraError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'CAMERA ACCESS DENIED. Allow camera access for desktop apps in your system\'s privacy settings, then press G.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'NO CAMERA FOUND. Connect a webcam, then press G.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'CAMERA BUSY. Another app is using it; close that app, then press G.';
  return `CAMERA ERROR: ${err?.message || err}`;
}

// The tracker: load() the hand model, then startCamera(). onFrame gets each
// stepGestures() result. The model runs in a worker (gestures-worker.js):
// each camera frame goes to it, and while it's busy newer frames replace the
// waiting one, so the hand is never seen late. Where a worker can't run the
// model, it runs here on the page as before.
export class HandTracker {
  constructor(video, overlay, { onFrame, color = '#f0a830' }) {
    this.video = video;
    this.overlay = overlay;
    this.onFrame = onFrame;
    this.color = color;
    this.landmarker = null; // on the page (no worker)
    this.worker = null;
    this.delegate = null; // where the model runs: 'GPU' or 'CPU'
    this.busy = false; // a frame is with the worker
    this.modelMs = 0; // how long the model takes a frame, smoothed
    this.loading = null;
    this.stream = null;
    this.running = false;
    this.gestures = createGestures();
    // What the tracker can say about itself (the camera box shows it while no hand is seen): a tracker that runs but sees nothing, and a
    // tracker that fails on every frame, look the same from outside.
    this.seen = 0; // frames looked at
    this.everSeen = false; // a hand has been seen since the camera started
    this.errors = 0; // frames in a row the model failed on
    this.lastError = '';
    this.healed = false; // switched to the CPU once
    this.healing = false;
    this.startedAt = 0;
  }

  // What is going on, for the status line.
  health() {
    const secs = this.startedAt ? (performance.now() - this.startedAt) / 1000 : 0;
    return { delegate: this.delegate, fps: secs > 2 ? Math.round(this.seen / secs) : null, modelMs: Math.round(this.modelMs), errors: this.errors, lastError: this.lastError, healed: this.healed, everSeen: this.everSeen };
  }

  // The graphics path (GPU) can load and then give nothing back on some computers (the log of a hand in front of the camera says "no
  // hands"). The CPU path always works: after the model fails on several frames in a row, or has seen no hand at all for a good while with
  // the camera running, it is switched to the CPU, once.
  async heal(reason) {
    if (this.healed || this.healing || this.delegate === 'CPU') return;
    this.healing = true;
    this.healed = true;
    this.lastError = this.lastError || reason;
    try {
      if (this.worker) {
        await new Promise((resolve, reject) => {
          const previous = this.worker.onmessage;
          this.worker.onmessage = ({ data }) => {
            if (data.loaded) { this.worker.onmessage = previous; this.delegate = data.loaded; resolve(); }
            else if (data.error && !('t' in data)) { this.worker.onmessage = previous; reject(new Error(data.error)); }
          };
          this.worker.postMessage({ load: { modelUrl: this.modelUrl, delegate: 'CPU' } });
        });
      } else {
        await this.createLandmarker(this.modelUrl, 'CPU');
      }
      this.errors = 0;
      this.busy = false;
    } catch (err) {
      this.lastError = String(err?.message || err);
    } finally {
      this.healing = false;
    }
  }

  load(modelUrl) {
    this.modelUrl = new URL(modelUrl, location.href).href;
    this.loading ??= this.createWorker(modelUrl)
      .catch(() => { this.worker?.terminate(); this.worker = null; return this.createLandmarker(modelUrl); })
      .catch((err) => { this.loading = null; throw err; });
    return this.loading;
  }

  async createWorker(modelUrl) {
    if (typeof Worker === 'undefined' || typeof VideoFrame === 'undefined') throw new Error('no worker');
    // A classic worker: MediaPipe's loader (importScripts) needs one.
    const worker = new Worker(new URL('./gestures-worker.js', import.meta.url));
    this.worker = worker;
    const loaded = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : resolve(data.loaded));
      worker.onerror = (e) => reject(new Error(e.message || 'the hand tracker worker failed'));
      worker.postMessage({ load: { modelUrl: new URL(modelUrl, location.href).href, delegate: 'GPU' } });
    });
    this.delegate = loaded;
    worker.onmessage = ({ data }) => this.result(data);
    worker.onerror = () => { this.busy = false; };
  }

  async createLandmarker(modelUrl, only = null) {
    const { FilesetResolver, HandLandmarker } = await import('/vendor/mediapipe/vision_bundle.mjs');
    const fileset = await FilesetResolver.forVisionTasks('/vendor/mediapipe/wasm');
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: modelUrl, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      // MediaPipe's own default (0.5): 0.6 let a hand in dim light or a webcam's soft picture slip by unseen.
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      // Lower: a hand already found keeps being followed frame to frame
      // rather than searched for again, which is slower.
      minTrackingConfidence: 0.5,
    });
    try {
      if (only === 'CPU') throw new Error('CPU asked for');
      this.landmarker = await HandLandmarker.createFromOptions(fileset, options('GPU'));
      this.delegate = 'GPU';
    } catch {
      // Some graphics drivers refuse the GPU path; the CPU one always works.
      this.landmarker = await HandLandmarker.createFromOptions(fileset, options('CPU'));
      this.delegate = 'CPU';
    }
  }

  // As many frames a second as the camera gives (60 where it can): each one
  // is a fresher look at the hand.
  async startCamera() {
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: { ideal: 60 }, facingMode: 'user' }, audio: false });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.running = true;
    this.seen = 0; this.everSeen = false; this.startedAt = performance.now();
    this.video.requestVideoFrameCallback(this.frame);
    this.fitExposure(this.stream).catch(() => {});
  }

  // In dim light a webcam lengthens each frame's exposure and drops its frame
  // rate (a laptop's went from 30 to 15 a second, each frame blurred), so the
  // hand is seen half as often. A camera that allows it keeps its full rate:
  // the exposure is fixed at the longest that fits a frame, and goes back to
  // automatic when the camera stops.
  async fitExposure(stream) {
    const track = stream.getVideoTracks()[0];
    const caps = track?.getCapabilities?.() || {};
    if (!caps.exposureMode?.includes('manual') || !caps.exposureTime) return;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(1500); // the camera settles first
    const ticks = this.tick;
    await wait(2000);
    if (this.stream !== stream) return;
    const fps = (this.tick - ticks) / 2;
    const full = Math.min(caps.frameRate?.max || 30, 60);
    if (fps >= full * 0.8) return;
    const step = caps.exposureTime.step || 1;
    // exposureTime counts 100 µs: a frame at 30 a second has 333 of them.
    const longest = Math.floor(10000 / full / step) * step;
    await track.applyConstraints({ advanced: [{ exposureMode: 'manual', exposureTime: Math.max(caps.exposureTime.min, Math.min(caps.exposureTime.max, longest)) }] });
    this.fixedExposure = track;
  }

  // Always-on tracking stays light: with no hand in view for a couple of
  // seconds, only some camera frames are looked at (stride.idle), until one
  // appears; then every frame, or every other one (stride.active, set by
  // Performance in Settings).
  empty = 0;
  tick = 0;
  stride = { active: 1, idle: 3 };
  preview = true; // draw the hand on the preview canvas
  frame = () => {
    if (!this.running) return;
    try {
      this.tick += 1;
      const every = this.empty > 60 ? this.stride.idle : this.stride.active;
      if (this.tick % every || this.healing) return;
      const t = performance.now();
      if (this.worker) {
        if (this.busy) return; // the worker's still on the last one: this frame waits for the next
        this.busy = true;
        const frame = new VideoFrame(this.video, { timestamp: Math.round(t * 1000) });
        this.worker.postMessage({ frame, t }, [frame]);
        return;
      }
      const result = this.landmarker.detectForVideo(this.video, t);
      this.modelMs += (performance.now() - t - this.modelMs) * 0.1;
      this.handle(result.landmarks, result.handedness.map((h) => h[0]?.categoryName ?? '?'), t);
    } catch (err) {
      this.busy = false; // a frame that couldn't be taken: the next one tries again
      this.failed(err);
    } finally {
      if (this.running) this.video.requestVideoFrameCallback(this.frame);
    }
  };

  // The worker's answer for a frame.
  result({ t, landmarks, labels, ms, error }) {
    this.busy = false;
    if (!this.running) return;
    if (error) { this.failed(new Error(error)); return; } // (it used to count as a frame with no hand: a model that failed was invisible)
    this.errors = 0;
    if (ms != null) this.modelMs += (ms - this.modelMs) * 0.1;
    this.handle(landmarks, labels, t);
  }

  // The model failed on a frame. A few in a row: the CPU path instead.
  failed(err) {
    this.errors += 1;
    this.lastError = String(err?.message || err);
    if (this.errors >= 5) this.heal('the model failed on every frame');
  }

  // A frame's hands, as gestures. t: when the frame was taken.
  handle(landmarks, labels, t) {
    this.seen += 1;
    if (landmarks.length) this.everSeen = true;
    // The camera has run for a good while (about 20 seconds of frames), the guide has been on the screen the whole time, and not one hand
    // has been seen: try the CPU path (once) in case the graphics path is the one that sees nothing.
    else if (!this.everSeen && this.seen >= 500 && this.delegate === 'GPU') this.heal('no hand seen on the graphics path');
    this.empty = landmarks.length ? 0 : this.empty + 1;
    this.onFrame(stepGestures(this.gestures, landmarks, labels, t), landmarks);
    if (this.preview) this.draw(landmarks);
  }

  // Skeletons on the mirrored preview; the thumb-index line lights up while pinched.
  draw(hands) {
    const ctx = this.overlay.getContext('2d');
    const { width: w, height: h } = this.overlay;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = ctx.fillStyle = this.color;
    for (const lm of hands) {
      const p = (i) => [(1 - lm[i].x) * w, lm[i].y * h];
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const [a, b] of BONES) { ctx.moveTo(...p(a)); ctx.lineTo(...p(b)); }
      ctx.stroke();
      for (let i = 0; i < lm.length; i++) { ctx.beginPath(); ctx.arc(...p(i), 1.6, 0, Math.PI * 2); ctx.fill(); }
      const size = dist(lm[WRIST], lm[MIDDLE_MCP]);
      const pinched = size > 1e-6 && dist(lm[THUMB_TIP], lm[INDEX_TIP]) / size < PINCH_ON;
      ctx.globalAlpha = pinched ? 1 : 0.7;
      ctx.lineWidth = pinched ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(...p(THUMB_TIP));
      ctx.lineTo(...p(INDEX_TIP));
      ctx.stroke();
      for (const i of [THUMB_TIP, INDEX_TIP]) { ctx.beginPath(); ctx.arc(...p(i), pinched ? 5 : 3, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }

  // Turns the camera off; the model stays loaded for next time.
  stopCamera() {
    this.running = false;
    // A fixed exposure back to automatic before the camera is let go, so
    // other apps get it as it was.
    const fixed = this.fixedExposure;
    this.fixedExposure = null;
    for (const t of this.stream?.getTracks() || []) {
      if (t === fixed) t.applyConstraints({ advanced: [{ exposureMode: 'continuous' }] }).catch(() => {}).finally(() => t.stop());
      else t.stop();
    }
    this.stream = null;
    this.video.srcObject = null;
    this.gestures = createGestures();
    this.overlay.getContext('2d').clearRect(0, 0, this.overlay.width, this.overlay.height);
  }
}
