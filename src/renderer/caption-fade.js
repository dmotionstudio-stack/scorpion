// The conversation text on the orb's (and the humanoid's) screen fades away after a quiet while, instead of staying on screen for good.
// Settings → General → Orb → "Hide it after": never, 10 s, 30 s, 2 min (the default) or 5 min. It waits while Scorpion is listening,
// thinking or speaking, and any new words bring the text back at once.
export const FADE_CHOICES = [0, 10, 30, 120, 300]; // seconds; 0 = never
export const fadeSeconds = (v) => (v !== undefined && v !== null && v !== '' && FADE_CHOICES.includes(Number(v)) ? Number(v) : 120);

// box: the captions (it gets the class that fades it); lines: the elements with the words; seconds(): the setting now; busy(): whether
// Scorpion is listening, thinking or speaking (the text stays meanwhile). touched() is called whenever the words change.
export function createCaptionFader({ box, lines, seconds, busy, schedule = setTimeout, cancel = clearTimeout, fadeMs = 1500 }) {
  let timer = 0;
  let clearTimer = 0;
  const empty = () => lines.every((l) => !l.textContent);
  function check() {
    if (empty()) return;
    if (busy()) { timer = schedule(check, 2000); return; } // look again in a moment
    box.classList.add('ix-captions-faded');
    // Once faded, the words go too (the next ones start on a clean line).
    clearTimer = schedule(() => { clearTimer = 0; for (const l of lines) l.textContent = ''; box.classList.remove('ix-captions-faded'); }, fadeMs);
  }
  function touched() {
    cancel(timer);
    cancel(clearTimer); // new words while it fades: they stay
    clearTimer = 0;
    box.classList.remove('ix-captions-faded');
    const s = seconds();
    if (!s || empty()) return;
    timer = schedule(check, s * 1000);
  }
  return { touched, stop() { cancel(timer); cancel(clearTimer); timer = 0; clearTimer = 0; } };
}
