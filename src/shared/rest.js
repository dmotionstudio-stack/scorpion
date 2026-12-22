// Scorpion Voice rests while the computer does: asleep, locked, or (on a Mac) with its screen off. It then neither talks nor listens.
// Several reasons can hold at once (a Mac that sleeps also locks and turns its screen off), and they end in any order: it wakes when the last one is gone.
// Signing in (unlocked) ends them all, so a missed "screen on" can't leave it silent.
export function createRest(onChange) {
  const why = new Set();
  let on = false;
  const settle = () => { const now = why.size > 0; if (now !== on) { on = now; onChange(on); } };
  return {
    begin(reason) { why.add(reason); settle(); },
    end(reason) { if (reason === 'locked') why.clear(); else why.delete(reason); settle(); },
    get on() { return on; },
  };
}
