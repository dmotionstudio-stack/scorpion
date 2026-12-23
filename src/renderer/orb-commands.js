import { asOrder } from '../shared/directions.js';
// What the orb understands without asking the model: the wake word, a spoken
// yes or no for approvals, and the names of the shortcuts around it. Plain
// functions (no page access), so they are tested on their own.

const clean = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Whisper writes the name a few ways.
const WAKE = /^(?:(?:hey|hi|ok|okay|yo) )?(?:scorpion|scorpions|scorpio|scorpian|scorpeon|scorpio n)\b ?(.*)$/;

// "Scorpion" alone → { command: '' }; "Hey Scorpion, open files" → { command:
// 'open files' }; anything else → null.
export function parseWake(text) {
  const m = WAKE.exec(clean(text));
  return m ? { command: m[1].trim() } : null;
}

// What was said after the name, as it was said: its commas, capitals and "5:30" matter for several steps in one request (shared/directions.js).
export const afterWake = (text) => asOrder(String(text || '').replace(/^\W*(?:(?:hey|hi|ok|okay|yo)\W+)?scorp(?:ions?|io n|io|ian|eon)\b[\s,.!?:;-]*/i, '').trim());

const YES = /^(?:yes|yeah|yep|yup|sure|ok|okay|do it|go ahead|allow( it)?|please do|confirm(ed)?|affirmative|of course|oui|si|sim|wi|ja)\b/;
const NO = /^(?:no|nope|nah|don'?t|do not|stop|cancel|deny|never mind|nevermind|negative|non|nein|nao|non merci)\b/;

// A spoken answer to "Should I …?": true, false, or null when unclear.
export function parseYesNo(text) {
  const t = clean(text);
  if (!t) return null;
  if (NO.test(t)) return false;
  if (YES.test(t)) return true;
  return null;
}

// A spoken answer to a risky question (delete, close, restart, run a command): only a plain yes counts as yes. "ok", "sure" and
// "of course" are fine for a small question but not here; anything unclear is null (the orb then cancels, never guesses).
const SURE = /^(?:yes|yeah|yep|confirm(?:ed)?|do it|go ahead|affirmative)\b/;
export function parseConfirm(text) {
  const t = clean(text);
  if (!t) return null;
  if (NO.test(t) || /\b(?:don'?t|do not|no|stop|cancel|wait)\b/.test(t)) return false;
  return SURE.test(t) ? true : null;
}

// What Scorpion says when it is called by name and nothing else ("Scorpion"). Time of
// day in English; a short "yes, I'm listening" in the languages with a line here, and a
// plain "Yes?" for the rest. pick: a function giving 0 to 1 (for tests).
const CALLED = {
  fr: ['Oui ? Je vous écoute.', 'Je suis là. Que puis-je faire ?'],
  es: ['¿Sí? Te escucho.', 'Aquí estoy. ¿En qué puedo ayudarte?'],
  pt: ['Sim? Estou ouvindo.', 'Estou aqui. Como posso ajudar?'],
  de: ['Ja? Ich höre zu.', 'Ich bin da. Wie kann ich helfen?'],
};
export function callGreeting({ hour = new Date().getHours(), lang = 'en', pick = Math.random } = {}) {
  const l = String(lang || 'en').toLowerCase().split('-')[0];
  const options = l === 'en'
    ? [`${hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}. How can I help?`, 'Yes? I’m listening.', 'Hi. How can I help?']
    : CALLED[l] || ['Yes?'];
  return options[Math.min(options.length - 1, Math.floor(pick() * options.length))];
}

// Things the orb answers or does at once, without the model: the time, the date, the volume. English only (the
// other languages go to the model). now: a Date (for tests). Returns { say, volume? } or null.
const TIME_Q = /^(?:what(?:'s| is)? the time|what time is it|tell me the time|do you have the time|what(?:'s| is) the time now|time please|current time)(?: now| right now| please)?$/;
const DATE_Q = /^(?:what(?:'s| is)? (?:the )?(?:date|day)(?: is it)?(?: today)?|what day is it(?: today)?|what is today'?s date|today'?s date|what(?:'s| is) today)(?: please)?$/;
const VOL_UP = /^(?:(?:turn|put|pump|crank)? ?(?:the )?(?:volume|sound) up|(?:turn|put) it up|louder|volume up|raise the volume|increase the volume)(?: a bit| a little| please)?$/;
const VOL_DOWN = /^(?:(?:turn|put|bring)? ?(?:the )?(?:volume|sound) down|(?:turn|put) it down|quieter|softer|volume down|lower the volume|decrease the volume)(?: a bit| a little| please)?$/;
const MUTE = /^(?:mute|mute (?:the )?(?:volume|sound|it)|unmute|unmute (?:the )?(?:volume|sound|it)|toggle (?:the )?(?:mute|sound))(?: please)?$/;
export function instantCommand(text, { now = new Date(), lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = clean(text).replace(/^(?:hey |ok |okay )?(?:scorpion )?(?:please )?/, '').trim();
  if (!t) return null;
  if (TIME_Q.test(t)) return { say: `It's ${now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.` };
  if (DATE_Q.test(t)) return { say: `Today is ${now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}.` };
  if (VOL_UP.test(t)) return { say: 'Louder.', volume: 'up' };
  if (VOL_DOWN.test(t)) return { say: 'Quieter.', volume: 'down' };
  if (MUTE.test(t)) return { say: /^un/.test(t) ? 'Sound on.' : 'Muted.', volume: 'mute' };
  return null;
}

// "Transform into the humanoid", "show me your humanoid", and back: "transform into the orb", "show me the orb".
// Returns { look: 'humanoid' | 'classic', say, same } or null. English only; it has to start with a verb of showing or changing,
// so a question about humanoids still goes to the model.
const LOOK_VERB = /^(?:please )?(?:transform|turn|change|morph|switch|become|go back|go|show|bring|let me see|can i see|i want to see|i would like to see)\b/;
export function parseLook(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = clean(text).replace(/^(?:hey |ok |okay )?(?:scorpion )?/, '').trim();
  if (!t || t.split(' ').length > 10 || !LOOK_VERB.test(t)) return null;
  if (/\bhumanoid\b/.test(t)) return { look: 'humanoid', say: 'Transforming into the humanoid.', same: "I'm already the humanoid." };
  if (/\b(?:orb|sphere)\b/.test(t)) return { look: 'classic', say: 'Back to the orb.', same: "I'm already the orb." };
  return null;
}

// Scorpion's own music player: "play some music", "play Bob Marley", "pause the music", "next song", "stop the music", "what's playing".
// Returns { action, query } for the player (music.js decides what plays) or null. English only. "Play" has to start the sentence, and
// the other words are specific (the music, the song), so a bare "stop" or "next" is still what it was.
const MUSIC_NOUN = '(?:the |this |my |that )?(?:music|song|songs|track|tracks|playback|playing|tune|tunes)';
export function parseMusic(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = clean(text).replace(/^(?:hey |ok |okay )?(?:scorpion )?(?:please |can you |could you |would you )?/, '').replace(/ please$/, '').trim();
  if (!t || t.split(' ').length > 12) return null;
  if (new RegExp(`^(?:pause|hold)(?: ${MUSIC_NOUN})$`).test(t)) return { action: 'pause' };
  if (new RegExp(`^(?:resume|continue|unpause|keep playing|carry on)(?: ${MUSIC_NOUN})?$`).test(t) || /^(?:play|start) (?:the )?(?:music|song) again$/.test(t)) return { action: 'resume' };
  if (new RegExp(`^(?:stop|end|turn off|switch off|quit)(?: ${MUSIC_NOUN})$`).test(t)) return { action: 'stop' };
  if (/^(?:next|skip)(?: (?:the |this |that )?(?:song|track|tune|one))$|^skip$/.test(t)) return { action: 'next' };
  if (/^(?:previous|last|go back(?: to the previous)?|play the previous|play the last)(?: (?:the |this |that )?(?:song|track|tune|one))$|^(?:previous|play previous)$/.test(t)) return { action: 'previous' };
  if (/^(?:what(?:s| is) (?:this song|playing|this track|the song playing|currently playing)|what song is (?:this|playing)|who(?:s| is) this by|what am i listening to)$/.test(t)) return { action: 'now_playing' };
  const shuffle = /^(?:turn |switch )?(shuffle|repeat)(?: (?:mode|the music))?( on| off| all| one)?$|^(?:turn |switch )(on|off) (shuffle|repeat)$/.exec(t);
  if (shuffle) { const word = shuffle[1] || shuffle[4]; const v = (shuffle[2] || (shuffle[3] ? ` ${shuffle[3]}` : ' on')).trim(); return { action: word, query: v }; }
  if (t !== 'play' && /^(?:play|put on|start playing|start)(?: (?:me|us))?(?: (?:some|any|the|my|a bit of|a little))?(?: (?:music|songs|tunes|something|anything|a song|a tune))?(?: for me)?$/.test(t)) return { action: 'play', query: '' };
  const m = /^(?:play|put on|start playing|i want to hear|i want to listen to|let me hear)(?: me)? (.{2,80})$/.exec(t);
  if (m) {
    if (/^(?:a game|games?|a video|videos?|a movie|movies?|chess|cards|a bit|dead|along|around|back|again|it|that|this|with|the game|the video|the movie)$/.test(m[1])) return null;
    const q = m[1].trim(); // music.js drops the filler words (some, the, songs by…) and keeps the names
    if (!q) return null;
    return { action: 'play', query: q };
  }
  return null;
}

// Switches Scorpion turns on and off itself: "turn off hand gestures", "enable face tracking", "turn the wake word on",
// "stop face tracking", "start talk mode". Returns { key, on } or null. English only. The switches are listed in app.js (applySwitch).
const SWITCH_WORDS = {
  gestures: /^(?:the |my |your )?(?:hand |hands |finger )?(?:gestures?|tracking|control|hands?)(?: tracking| control| gestures?)?$|^hand (?:gestures?|tracking|control)$/,
  face: /^(?:the |my |your )?(?:face|facial)(?: tracking| tracker| recognition| detection| id| camera| cam)?$|^face (?:tracking|tracker|recognition|detection|id|camera)$/,
  talk: /^(?:the |my |your )?(?:talk|talk mode|conversation|conversation mode|listening|microphone|mic)$/,
  voice: /^(?:the |my |your )?(?:voice|voice replies|spoken replies|speech|read aloud|reading aloud|reading replies aloud|read replies aloud|replies aloud|spoken answers)$/,
  text: /^(?:the |my |your )?(?:text|typing|typing box|text box|text input|text mode|keyboard|keyboard input|type box)$/,
  wake: /^(?:the |my |your )?(?:wake word|wake up word|wake words|hey scorpion|wake phrase)$/,
  sounds: /^(?:the |my |your )?(?:soft sounds|sound effects|chimes|orb sounds|beeps)$/,
  lines: /^(?:the |my |your )?(?:background lines|lines|constellation|stars|background|background animation)$/,
};
SWITCH_WORDS.claps = /^(?:the |my |your )?(?:claps?|clapping|snaps?|snapping|finger snaps?|finger snapping|clap wake|wake sounds?|clapping and snapping|claps and snaps|snaps and claps|wake by claps|waking by claps)$/;
SWITCH_WORDS.noise = /^(?:the |my |your )?(?:background )?(?:noise|noises|noise blocking|noise filter|noise filtering|noise cancelling|noise cancellation|voice focus|noise reduction)$/;
SWITCH_WORDS.camview = /^(?:the |my |your )?(?:camera|tracking|hand|hands|face|gesture)(?: tracking| gesture| gestures)? (?:view|preview|feed|display|window|panel)$|^(?:the )?(?:camera|tracking) (?:on screen|on the screen)$|^(?:the )?(?:camera|tracking) (?:status|overlay)$/;
const SWITCH_ON = '(?:turn|switch|put|set)(?: it| them)? on|enable|activate|start|begin|use';
const SWITCH_OFF = '(?:turn|switch|put|set)(?: it| them)? off|disable|deactivate|stop|end|quit|hide';
function switchKey(words) {
  const w = words.replace(/\b(?:please|now|for me|again)\b/g, '').replace(/\s+/g, ' ').trim();
  for (const [key, re] of Object.entries(SWITCH_WORDS)) if (re.test(w)) return key;
  return null;
}
export function parseSwitch(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = clean(text).replace(/^(?:hey |ok |okay )?(?:scorpion )?(?:please |can you |could you |would you )?/, '').replace(/ please$/, '').trim();
  if (!t || t.split(' ').length > 8) return null;
  // "turn off the wake word", "enable face tracking", "stop talk mode"
  let m = new RegExp('^(' + SWITCH_ON + '|' + SWITCH_OFF + ') (.+)$').exec(t);
  if (m) {
    // "turn on" and "turn off" have the target after them; "turn the wake word off" has it between
    const on = new RegExp('^(?:' + SWITCH_ON + ')$').test(m[1]);
    // "turn off" (two words) is matched whole; a trailing "on/off" in the target is handled below
    const key = switchKey(m[2]);
    if (key) return { key, on };
  }
  // "show the camera view" (and "hide" is an off word above): only for the camera view, so "show me the orb" is still the orb.
  m = /^show(?: me)? (.+)$/.exec(t);
  if (m && switchKey(m[1]) === 'camview') return { key: 'camview', on: true };
  // "block background noises" / "stop blocking background noise"
  if (/^(?:block|filter out|ignore|cancel|cut|mute) (?:the |all )?(?:background )?(?:noise|noises|sounds)$/.test(t)) return { key: 'noise', on: true };
  if (/^(?:stop (?:blocking|ignoring|filtering|filtering out|cancelling)|unblock|allow|let in|stop muting) (?:the |all )?(?:background )?(?:noise|noises|sounds)$/.test(t)) return { key: 'noise', on: false };
  // "turn the wake word off", "switch hand gestures on"
  m = /^(?:turn|switch|put|set) (.+) (on|off)$/.exec(t);
  if (m) { const key = switchKey(m[1]); if (key) return { key, on: m[2] === 'on' }; }
  return null;
}

// "What's that noise?", "identify the background noises": the one time Scorpion listens to the room itself, for a few seconds.
export function parseSoundCheck(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return false;
  const t = clean(text).replace(/^(?:hey |ok |okay )?(?:scorpion )?(?:please |can you |could you )?/, '').replace(/ please$/, '').trim();
  return /^(?:what(?:'s|s| is| are) (?:that|this|those|the) (?:background )?(?:noise|noises|sound|sounds)(?: (?:i hear|you hear|around me|around|in the background|in here|in the room))?|what(?: do|'s|s) (?:you|i) hear(?: around me| in the background| in here)?|(?:identify|detect|analyse|analyze|check|tell me|describe|listen to|listen for) (?:the |any |all )?(?:background )?(?:noises?|sounds?)(?: (?:around me|around|in the background|in here|in the room))?|what(?:'s|s| is) making (?:that|this) (?:noise|sound))$/.test(t);
}

// More things done without the model: open an installed app by name, a screenshot, dark or light mode, the battery.
// Returns { open: 'name' } | { intent: 'screenshot' | 'dark-mode' | 'light-mode', say } | { battery: true } or null. English only.
// (The app name is matched against the installed apps by bestApp: no match, and the model gets the request.)
const OPEN_APP = /^(?:open|launch|start|run)(?: up)?(?: the| my)? (.+?)(?: app| application)?$/;
export function parseAction(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = clean(text).replace(/^(?:hey |ok |okay )?(?:scorpion )?(?:please )?/, '').replace(/ please$/, '').trim();
  if (!t) return null;
  if (/^(?:take (?:a )?(?:screenshot|screen shot)|screenshot|capture the screen)$/.test(t)) return { intent: 'screenshot', say: 'Taking a screenshot.' };
  if (/^(?:(?:switch|go|turn) to dark (?:mode|theme)|(?:turn on|enable) dark (?:mode|theme)|dark (?:mode|theme)(?: on)?|night mode)$/.test(t)) return { intent: 'dark-mode', say: 'Dark mode.' };
  if (/^(?:(?:switch|go|turn) to light (?:mode|theme)|(?:turn on|enable) light (?:mode|theme)|light (?:mode|theme)(?: on)?|day mode)$/.test(t)) return { intent: 'light-mode', say: 'Light mode.' };
  if (/^(?:(?:what(?:'s| is)|tell me|check|say) (?:my |the )?battery(?: level| at| percentage| status)?|how much battery(?: do i have| is left| left| power)?|battery level|battery status)$/.test(t)) return { battery: true };
  const m = OPEN_APP.exec(t);
  if (m && m[1].split(' ').length <= 4) return { open: m[1] };
  return null;
}

// Quick controls of the computer, done at once without the model: "set the volume to 40 percent", "brightness 70",
// "minimize Chrome", "maximize the calculator", "restore Spotify". Returns { say, control: 'set_volume' | 'brightness', amount }
// or { say, window, action } or null. English only. A level must be a number (written or spoken as digits); the window name is
// matched against the open windows by the caller, and a name that matches none goes to the model.
const LEVEL_WORDS = { zero: 0, ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, 'a hundred': 100, 'one hundred': 100, half: 50, max: 100, maximum: 100, full: 100 };
const levelOf = (s) => {
  const w = String(s || '').trim();
  if (/^\d{1,3}$/.test(w)) return Math.min(100, Number(w));
  return Object.hasOwn(LEVEL_WORDS, w) ? LEVEL_WORDS[w] : null;
};
const WINDOW_VERBS = { minimize: 'minimize', minimise: 'minimize', maximize: 'maximize', maximise: 'maximize', restore: 'restore', 'bring up': 'focus', 'bring back': 'restore', close: 'close', quit: 'close', exit: 'close' };
export function parseQuickControl(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = clean(text).replace(/^(?:hey |ok |okay )?(?:scorpion )?(?:please |can you |could you |would you )?/, '').replace(/ please$/, '').trim();
  if (!t || t.split(' ').length > 9) return null;
  const vol = /^(?:set |turn |put |change )?(?:the )?(?:volume|sound)(?: up| down)?(?: to| at| on)? ([a-z0-9 ]+?)(?: percent| %)?$/.exec(t);
  if (vol) { const n = levelOf(vol[1]); if (n !== null) return { say: `Volume ${n} percent.`, control: 'set_volume', amount: n }; }
  const bright = /^(?:set |turn |put |change )?(?:the |my )?(?:screen |display )?brightness(?: up| down)?(?: to| at| on)? ([a-z0-9 ]+?)(?: percent| %)?$/.exec(t);
  if (bright) { const n = levelOf(bright[1]); if (n !== null) return { say: `Brightness ${Math.max(5, n)} percent.`, control: 'brightness', amount: Math.max(5, n) }; }
  // "close Chrome", "quit the calculator": asks the app to close, as its X does (it may ask to save). Never Scorpion itself, full screen, or a place.
  const win = /^(minimi[sz]e|maximi[sz]e|restore|bring up|bring back|close|quit|exit)(?: the| my)? ([a-z0-9][a-z0-9 .+-]{0,30}?)(?: window| app| program)?$/.exec(t);
  if (win && !/^(?:it|that|this|everything|all|all windows|windows)$/.test(win[2]) && !(['close', 'quit', 'exit'].includes(win[1]) && /scorpion|orb|full ?screen|settings|menu|tab|door|file|document/.test(win[2]))) {
    const action = WINDOW_VERBS[win[1]] || 'focus';
    return { say: `${action === 'focus' ? 'Bringing up' : action === 'restore' ? 'Restoring' : action === 'minimize' ? 'Minimizing' : action === 'close' ? 'Closing' : 'Maximizing'} ${win[2]}.`, window: win[2], action };
  }
  return null;
}

// The installed app a spoken name means: an exact name, then one that starts with it, then a word of it, then one containing it.
// apps: [{ name, id }]. Null when nothing fits well (the model then gets the request).
export function bestApp(query, apps) {
  const q = clean(query);
  if (!q || q.length < 2) return null;
  let best = null;
  for (const app of apps || []) {
    const n = clean(app.name);
    const score = n === q ? 100 : n.startsWith(q) ? 80 - Math.min(30, n.length - q.length) / 3 : n.split(' ').some((w) => w.startsWith(q)) ? 60 : q.length >= 4 && n.includes(q) ? 40 : 0;
    if (score && (!best || score > best.score || (score === best.score && n.length < clean(best.app.name).length))) best = { app, score };
  }
  return best && best.score >= 40 ? best.app : null;
}

const OPENERS =/^(?:please )?(?:open|show(?: me)?|go to|switch to|bring up|take me to|launch)(?: the| my)? /;
const BACK = /^(?:(?:go )?back|close( it| that| this)?|home|desktop|show (?:the )?(?:orb|desktop)|minimi[sz]e( it| that| this)?)$/;

// A short command for one of the shortcuts: "files", "open my files",
// "switch to Chrome". Returns { item } for a shortcut, { back: true } for
// "back"/"close it", or null when it is a request for the model.
export function matchShortcut(text, items) {
  const t = clean(text).replace(/ please$/, '');
  if (!t) return null;
  if (BACK.test(t)) return { back: true };
  const opened = OPENERS.test(t);
  const name = t.replace(OPENERS, '').trim();
  // Only short commands: longer sentences go to the model, which has the tools.
  if (!name || name.split(' ').length > 4) return null;
  const norm = (s) => clean(s);
  const exact = items.find((i) => [i.label, ...(i.say || [])].some((n) => norm(n) === name));
  if (exact) return { item: exact };
  // Windows are matched by the start of their title only after "open"/"switch to".
  if (opened) {
    const win = items.find((i) => i.kind === 'window' && (norm(i.label).startsWith(name) || norm(i.app || '').startsWith(name)));
    if (win) return { item: win };
  }
  return null;
}

// The next window for a swipe, wrapping around.
export function nextIndex(current, count, direction) {
  if (!count) return -1;
  const step = direction === 'left' ? -1 : 1;
  return ((current < 0 ? (step > 0 ? -1 : 0) : current) + step + count) % count;
}
