// Scorpion Voice, Settings → Voice → "Stop listening by itself": after this many minutes without anyone talking to it, the orb closes the
// microphone, as holding it for 3 seconds does. A tap (or a hold) wakes it. 0: it never stops by itself.
export const AUTO_STOP_MINUTES = [0, 1, 5, 10, 15, 30, 60];
export const autoStopMinutes = (v) => (AUTO_STOP_MINUTES.includes(Number(v)) ? Number(v) : 0);
// Being talked to is what counts: it is thinking, answering, working or asking. An open microphone that hears nothing (or the television,
// which never says "Scorpion") does not.
export const isUse = (state) => ['thinking', 'speaking', 'acting', 'waiting'].includes(state);
export function autoStopDue({ minutes, lastUse, now, muted = false, state = 'standby' }) {
  const m = autoStopMinutes(minutes);
  return Boolean(m && !muted && !isUse(state) && now - lastUse >= m * 60000);
}
