// The orb that floats over open apps (src/main/orb-pet.js). It draws the orb (or the humanoid) and follows what Scorpion's own
// window says it is doing (listening, thinking, speaking); a click brings Scorpion back.
const api = window.scorpion;
const stage = document.getElementById('stage');

let orb = null;
let kind = '';
let building = null;

async function build(msg) {
  const look = msg.look === 'humanoid' ? 'humanoid' : 'classic';
  if (orb && kind === look) return orb;
  if (building) return building;
  building = (async () => {
    orb?.dispose();
    stage.textContent = '';
    const options = { accent: msg.accent, quality: 'low', transparent: true }; // a small orb: the light kind, the graphics card is shared
    orb = look === 'humanoid'
      ? await import('./humanoid.js').then(({ createHumanoid }) => createHumanoid(stage, { ...options, lines: msg.lines, style: msg.style, glow: msg.glow }))
      : await import('./orb.js').then(({ createOrb }) => createOrb(stage, options));
    kind = look;
    orb.setFrameCap?.(30);
    orb.start();
    return orb;
  })().finally(() => { building = null; });
  return building;
}

let state = '';
api.onPetState?.(async (msg) => {
  const o = await build(msg);
  if (msg.accent && o.setAccent && msg.accent !== o.petAccent) { o.setAccent(msg.accent); o.petAccent = msg.accent; }
  if (msg.state && msg.state !== state) { state = msg.state; o.setState(state); }
  o.setLevel?.(msg.level || 0);
});

// The window is resized as the free space changes: the picture follows.
window.addEventListener('resize', () => window.dispatchEvent(new Event('orb-resize')));
stage.addEventListener('click', () => api.petClick?.());
