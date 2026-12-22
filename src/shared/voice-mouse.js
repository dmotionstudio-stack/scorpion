// Scorpion Voice: the mouse, the keyboard and the windows by voice, at once, without the model ("scroll down", "double click", "move the mouse to the
// center", "click Save", "type hello", "press control s", "move this window to the other screen"). Plain functions, tested on their own.
// Only a single plain order in English is taken; anything longer, or with a second step, is the model's (tools: screen_mouse, screen_click, ...).

// Places on a screen, as fractions of it.
const PLACES = {
  center: [0.5, 0.5], top: [0.5, 0.06], bottom: [0.5, 0.94], left: [0.06, 0.5], right: [0.94, 0.5],
  'top left': [0.06, 0.06], 'top right': [0.94, 0.06], 'bottom left': [0.06, 0.94], 'bottom right': [0.94, 0.94],
};
const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9%.,' ]+/g, ' ').replace(/\s+/g, ' ').trim();

// "center", "the top right corner", "30% 60%", "here", "the other screen" → where it is. null: not a place (then it is a control's name).
export function spotOf(text) {
  const t = plain(text).replace(/[.,]+$/, '').replace(/^(?:the|at|on|in|to) (?:the )?/, '').replace(/ of (?:the |my )?(?:screen|display|monitor)$/, '').replace(/ (?:corner|side|edge)$/, '').trim();
  if (!t || /^(?:here|there|pointer|mouse|cursor|current position)$/.test(t)) return { here: true };
  if (/^(?:other|next|second|another) (?:screen|display|monitor)$/.test(t)) return { other: true };
  const pct = /^(\d{1,3}(?:\.\d+)?) ?%[ ,]*(?:and |by |x )?(\d{1,3}(?:\.\d+)?) ?%$/.exec(t);
  if (pct && pct[1] <= 100 && pct[2] <= 100) return { nx: pct[1] / 100, ny: pct[2] / 100 };
  const key = t.replace(/^(?:middle|centre|screen center|screen)$/, 'center').replace(/^(?:upper|top) /, 'top ').replace(/^(?:lower|bottom) /, 'bottom ').replace(/^(left|right) (top|bottom)$/, '$2 $1');
  return PLACES[key] ? { nx: PLACES[key][0], ny: PLACES[key][1] } : null;
}

const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const KEY_WORDS = { control: 'ctrl', command: 'cmd', option: 'alt', windows: 'win', escape: 'esc', 'page down': 'pagedown', 'page up': 'pageup', 'space bar': 'space', spacebar: 'space', return: 'enter' };
const MOD = /^(?:ctrl|cmd|alt|shift|win)$/;
const KEY = /^(?:enter|esc|tab|space|backspace|delete|insert|up|down|left|right|home|end|pageup|pagedown|f(?:[1-9]|1[0-2])|[a-z0-9])$/;

// "control shift t" → "ctrl+shift+t"; null when any word is not a key.
export function spokenKeys(text) {
  let t = ` ${plain(text).replace(/[.,]/g, ' ').replace(/ (?:key|button)$/, '').replace(/\bplus\b/g, ' ')} `;
  for (const [say, key] of Object.entries(KEY_WORDS)) t = t.replaceAll(` ${say} `, ` ${key} `);
  t = t.replace(/ (?:the|arrow) /g, ' ').replace(/ arrow /g, ' ').replace(/ f (\d{1,2}) /, ' f$1 ');
  const parts = t.trim().split(/\s+/);
  if (!parts[0] || parts.length > 4 || !KEY.test(parts.at(-1)) || !parts.slice(0, -1).every((p) => MOD.test(p))) return null;
  return parts.join('+');
}

// What one spoken order means, or null.
// { do: 'mouse', action, target?, to?, direction?, amount? } | { do: 'type', text } | { do: 'keys', keys } | { do: 'place', where, window? }
export function parseControl(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const said = String(text || '').trim().replace(/^(?:hey |ok |okay )?(?:scorpion[, ]+)?(?:(?:please|can you|could you|would you)[, ]+)*/i, '').trim();
  // Typed as it was said (capitals and all); one sentence loses the full stop the transcript adds. "Type a letter to..." is for the model to write.
  const typed = /^type(?: in| out)?[:,]? (\S[\s\S]{0,300})$/i.exec(said);
  if (typed) {
    if (/^(?:an?|my|the|some|something|me|it|that|this|up|what)\b/i.test(typed[1]) || /\b(?:in|into|on) (?:the |my )?[\w-]+(?: [\w-]+)?[.!]?$/i.test(typed[1]) || /\b(?:and|then) (?:then )?(?:press|click|hit|send|save|open|close|go|scroll)\b/i.test(typed[1])) return null;
    const words = typed[1].trim().replace(/^["“](.*)["”]$/, '$1');
    return { do: 'type', text: /[.!?].*[.!?]$/.test(words) ? words : words.replace(/\.$/, '') };
  }
  const t = plain(said).replace(/[.,]+$/, '').replace(/ (?:please|for me|now)$/, '').trim();
  if (!t || t.split(' ').length > 11 || / (?:and|then) /.test(t.replace(/\d+ ?% and \d+/, ''))) return null;

  const scroll = /^(?:scroll|page)(?: the (?:page|window|screen))?(?: to the)?(?: (up|down|left|right|top|bottom|end))?(?: (?:by )?(a little|a bit|a lot|more|further|all the way|to the (?:top|bottom|end)|(\d+|[a-z]+) times?))?$/.exec(t);
  if (scroll) {
    const dir = scroll[1] || 'down', far = /top|bottom|end|all the way/.test(`${dir} ${scroll[2] || ''}`);
    const n = Number(scroll[3]) || NUMBERS[scroll[3]];
    if (scroll[3] && !n) return null;
    return { do: 'mouse', action: 'scroll', direction: dir === 'top' ? 'up' : /bottom|end/.test(dir) ? 'down' : dir, amount: far ? 'end' : /little|bit/.test(scroll[2] || '') ? 'little' : /lot/.test(scroll[2] || '') ? 'lot' : n ? String(Math.min(20, n)) : 'normal' };
  }

  const click = /^(?:(left|right|double) ?-?)?(?:click|tap)(?: (?:on |in |at )?(.+))?$/.exec(t);
  if (click) {
    const action = click[1] === 'right' ? 'right_click' : click[1] === 'double' ? 'double_click' : 'click';
    const what = (click[2] || '').replace(/^(?:the|my) /, '').replace(/ (?:button|link|menu|tab|icon|checkbox|field|box)$/, '').trim();
    if (!what || spotOf(what)?.here) return { do: 'mouse', action };
    if (spotOf(what)) return { do: 'mouse', action, target: what };
    if (/^(?:it|that|this|them|first|second|third|last|next)\b/.test(what) || / in | on /.test(what) || what.split(' ').length > 4) return null;
    return { do: 'mouse', action, target: what };
  }

  const move = /^(?:move|put|bring|take|send) (?:the |my )?(?:mouse|pointer|cursor)(?: pointer| cursor)? (.+)$/.exec(t);
  if (move) {
    const by = /^(?:to the )?(up|down|left|right)(?: (?:by )?(a little|a bit|a lot|(\d+)(?: pixels?)?))?$/.exec(move[1]) || /^(a little|a bit|a lot)(?: more)?(?: to the)? (up|down|left|right)$/.exec(move[1]);
    if (by) {
      const swapped = /^a /.test(by[1]);
      const dir = swapped ? by[2] : by[1], much = (swapped ? by[1] : by[2]) || '';
      return { do: 'mouse', action: 'move', direction: dir, amount: !swapped && by[3] ? by[3] : /little|bit/.test(much) ? 'little' : /lot/.test(much) ? 'lot' : 'normal' };
    }
    const spot = spotOf(move[1]);
    return spot && !spot.here ? { do: 'mouse', action: 'move', target: move[1] } : null;
  }

  const place = /^(?:move|send|put|bring|snap) (?:the |my )?(.+?)(?: window| app)? (?:to|on|onto) (?:the |my )?(other|next|second|left|right)(?: (screen|display|monitor|side|half)(?: of the screen)?)?$/.exec(t);
  if (place) {
    const screens = /screen|display|monitor/.test(place[3] || '');
    if (!screens && !/left|right/.test(place[2])) return null;
    const where = screens && !/left|right/.test(place[2]) ? 'other_screen' : place[2];
    const name = place[1].replace(/ (?:window|app)$/, '');
    if (/\b(?:file|folder|document|picture|photo|download|note|line|text|tab)s?\b/.test(name)) return null;
    return { do: 'place', where, ...(/^(?:this|that|it|window|app|current|active)$/.test(name) ? {} : { window: name }) };
  }

  const press = /^(?:press|hit|push)(?: on)? (.+)$/.exec(t);
  if (press) { const keys = spokenKeys(press[1]); return keys ? { do: 'keys', keys } : null; }
  return null;
}

const VERBS = '(?:open|launch|start|click|tap|double[ -]?click|right[ -]?click|left[ -]?click|scroll|page|type|press|hit|push|move|send|put|bring|snap)';
const NEXT = new RegExp(`\\s*[,.;]?\\s*(?:\\b(?:and then|and|then|after that)\\b)?[, ]\\s*(?=${VERBS}\\b)`, 'i');

// Several plain orders in one breath: "open Notepad and type hello", "in Chrome, scroll down, then click Images". Every part must be a plain order,
// or the whole request is the model's. Returns the steps, in order, or null.
export function parseOrders(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  let said = String(text || '').trim().replace(/^(?:hey |ok |okay )?(?:scorpion[, ]+)?(?:(?:please|can you|could you|would you)[, ]+)*/i, '').trim();
  const inApp = new RegExp(`^in (?:the |my )?([\\w][\\w .-]{1,30}?)(?: window| app)?,? (?=${VERBS}\\b)`, 'i').exec(said);
  if (inApp) said = said.slice(inApp[0].length);
  const parts = said.split(NEXT).map((s) => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > 8) return null;
  const steps = [];
  for (const part of parts) {
    const open = parts.length > 1 && /^(?:open|launch|start) (?:the |my )?([a-z0-9][\w .+-]{1,30}?)(?: app)?[.!]?$/i.exec(part);
    if (open && !/\b(?:file|folder|document|website|page|link|tab|settings|menu|it|that)\b|\.(?:com|org|net|pdf|docx?|txt)\b/i.test(open[1])) { steps.push({ do: 'open', name: open[1].trim() }); continue; }
    let step = parseControl(part, { lang });
    // "scroll down in Chrome", "click Bookmarks in Firefox"
    const tail = !step && !/^(?:type|move|put|send|bring)\b/i.test(part) && /^(.+?) in (?:the |my )?([\w][\w .-]{1,30}?)(?: window| app)?[.!]?$/i.exec(part);
    if (tail) { step = parseControl(tail[1], { lang }); if (step) step = { ...step, window: tail[2] }; }
    if (!step) return null;
    steps.push(inApp && !step.window ? { ...step, window: inApp[1] } : step);
  }
  return steps;
}
