// Scorpion OS: what one person chose about their session (Settings → Power and sleep, Language and keyboard, Storage), kept in
// ~/.config/scorpion-os/session.json, which the session's own programs read (os/rootfs/usr/lib/scorpion-os/scorpion-session-config).
export const DEFAULTS = { lock: 600, screen: 900, sleepBattery: 0, sleepAc: 0, lockAfterSleep: true, saverLow: false, lid: 'sleep', powerKey: 'ask', language: null, region: null, keyboards: [], repeat: null, numlock: null, binDays: 0, screens: {}, nightlight: { on: false, warmth: 50, schedule: 'always', from: '20:00', to: '06:00' }, btReceive: false, scan: { resolution: 300, format: 'pdf' } };
export const DISPLAY_SCALES = [1, 1.25, 1.5, 1.75, 2, 2.5];
export const DISPLAY_TRANSFORMS = ['normal', '90', '180', '270'];
export const NIGHT_SCHEDULES = ['always', 'custom']; // warm all the time, or only between two times
export const SCAN_RESOLUTIONS = [150, 300, 600]; // dots per inch, for Printers & scanners → Scan to file
export const SCAN_FORMATS = ['pdf', 'png', 'jpeg']; // what a scan is saved as
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MAX_SCREENS = 16; // remembered (os-pages.js screenKey)
export const WAITS = [0, 60, 300, 600, 900, 1800, 3600, 7200];
export const LID = ['sleep', 'lock', 'shutdown', 'nothing'];
export const POWER_KEY = ['ask', 'sleep', 'shutdown', 'nothing'];
export const LOCALE = /^[a-z]{2,3}_[A-Z]{2}\.UTF-8$/;
export const KEYBOARD = /^[a-z]{2,12}(?:\([\w-]{1,32}\))?$/;
export const MAX_KEYBOARDS = 4; // all that xkb can hold at once

export const SCREEN_SIDES = ['left', 'right', 'above', 'below']; // where a screen sits, next to the main one
const isScreen = (v) => Boolean(v) && typeof v === 'object' && typeof v.on === 'boolean' && (v.mode === null || /^\d{1,5}x\d{1,5}@[\d.]{1,12}$/.test(v.mode)) && DISPLAY_SCALES.includes(v.scale) && DISPLAY_TRANSFORMS.includes(v.transform) && (v.side === undefined || v.side === 'main' || SCREEN_SIDES.includes(v.side));
const isNight = (v) => Boolean(v) && typeof v === 'object' && typeof v.on === 'boolean' && Number.isInteger(v.warmth) && v.warmth >= 0 && v.warmth <= 100 && NIGHT_SCHEDULES.includes(v.schedule) && TIME.test(v.from) && TIME.test(v.to);
const isScan = (v) => Boolean(v) && typeof v === 'object' && SCAN_RESOLUTIONS.includes(v.resolution) && SCAN_FORMATS.includes(v.format);
const RULES = {
  lock: (v) => WAITS.includes(v), screen: (v) => WAITS.includes(v), sleepBattery: (v) => WAITS.includes(v), sleepAc: (v) => WAITS.includes(v),
  lockAfterSleep: (v) => typeof v === 'boolean', saverLow: (v) => typeof v === 'boolean',
  lid: (v) => LID.includes(v), powerKey: (v) => POWER_KEY.includes(v),
  language: (v) => v === null || LOCALE.test(v), region: (v) => v === null || LOCALE.test(v),
  keyboards: (v) => Array.isArray(v) && v.length <= MAX_KEYBOARDS && v.every((k) => KEYBOARD.test(k)) && new Set(v).size === v.length,
  repeat: (v) => v === null || (Number.isInteger(v) && v >= 10 && v <= 60), numlock: (v) => v === null || typeof v === 'boolean',
  binDays: (v) => v === 0 || v === 30,
  screens: (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= MAX_SCREENS && Object.entries(v).every(([k, s]) => k.length <= 200 && isScreen(s)),
  nightlight: isNight,
  btReceive: (v) => typeof v === 'boolean',
  scan: isScan,
};
export const isPref = (key, value) => Object.hasOwn(RULES, key) && Boolean(RULES[key](value));
export const cleanPrefs = (raw) => Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, raw && typeof raw === 'object' && Object.hasOwn(raw, k) && isPref(k, raw[k]) ? raw[k] : v]));
