// Scorpion OS: what one person chose about their session (Settings → Power and sleep, Language and keyboard, Storage), kept in
// ~/.config/scorpion-os/session.json, which the session's own programs read (os/rootfs/usr/lib/scorpion-os/scorpion-session-config).
export const DEFAULTS = { lock: 600, screen: 900, sleepBattery: 0, sleepAc: 0, lockAfterSleep: true, saverLow: false, lid: 'sleep', powerKey: 'ask', language: null, region: null, keyboards: [], repeat: null, numlock: null, binDays: 0 };
export const WAITS = [0, 60, 300, 600, 900, 1800, 3600, 7200];
export const LID = ['sleep', 'lock', 'shutdown', 'nothing'];
export const POWER_KEY = ['ask', 'sleep', 'shutdown', 'nothing'];
export const LOCALE = /^[a-z]{2,3}_[A-Z]{2}\.UTF-8$/;
export const KEYBOARD = /^[a-z]{2,12}(?:\([\w-]{1,32}\))?$/;
export const MAX_KEYBOARDS = 4; // all that xkb can hold at once

const RULES = {
  lock: (v) => WAITS.includes(v), screen: (v) => WAITS.includes(v), sleepBattery: (v) => WAITS.includes(v), sleepAc: (v) => WAITS.includes(v),
  lockAfterSleep: (v) => typeof v === 'boolean', saverLow: (v) => typeof v === 'boolean',
  lid: (v) => LID.includes(v), powerKey: (v) => POWER_KEY.includes(v),
  language: (v) => v === null || LOCALE.test(v), region: (v) => v === null || LOCALE.test(v),
  keyboards: (v) => Array.isArray(v) && v.length <= MAX_KEYBOARDS && v.every((k) => KEYBOARD.test(k)) && new Set(v).size === v.length,
  repeat: (v) => v === null || (Number.isInteger(v) && v >= 10 && v <= 60), numlock: (v) => v === null || typeof v === 'boolean',
  binDays: (v) => v === 0 || v === 30,
};
export const isPref = (key, value) => Object.hasOwn(RULES, key) && Boolean(RULES[key](value));
export const cleanPrefs = (raw) => Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, raw && typeof raw === 'object' && Object.hasOwn(raw, k) && isPref(k, raw[k]) ? raw[k] : v]));
