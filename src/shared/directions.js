// Scorpion Voice: directions. Several things in one request, one after the other ("open Notepad, then write a poem about the sea, and after that turn
// the volume down"), again and again ("press tab 5 times", "every 10 minutes tell me the battery", "keep scrolling until I say stop"), later ("in 20 minutes
// lock the screen"), and what you say meanwhile ("stop", "pause", "continue", "skip that", "what are you doing").
// This file only understands the words and keeps the order; the orb (renderer/orb-system.js) does each step, at once when it can, else with the model.
// English only: other languages go to the model as before. A request that is not clearly several steps is left whole (null).

const NUM = { a: 1, an: 1, one: 1, two: 2, 'a couple of': 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, 'forty five': 45, 'forty-five': 45, forty: 40, fifty: 50, sixty: 60, ninety: 90, half: 0.5, 'half a': 0.5, 'half an': 0.5 };
const N = `\\d{1,4}|${Object.keys(NUM).sort((a, b) => b.length - a.length).join('|')}`;
const UNIT = '(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)';
const DUR = `(?:(?:${N})[ -])?${UNIT}`;
const TIMES = `(?:(?:${N}) (?:more )?times|once|twice|thrice)(?: in a row)?`;
const CLOCK = "(?:\\d{1,2}(?::\\d{2})? ?(?:a\\.?m\\.?|p\\.?m\\.?)|\\d{1,2}:\\d{2}|\\d{1,2} o'?clock|noon|midnight)";
const num = (s) => { const t = String(s || '1').trim().toLowerCase(); return /^\d+$/.test(t) ? Number(t) : NUM[t] ?? null; };
const MAX_TIMES = 100, MIN_EVERY = 2000, DAY = 86_400_000;
export const TIMER = 15_000; // repeated less often than this it is a timer: it waits off the screen, and is kept when Scorpion Voice closes

export function durationOf(text) {
  const m = new RegExp(`^(?:(${N})[ -])?(${UNIT})$`, 'i').exec(String(text || '').trim());
  if (!m) return null;
  return Math.round(num(m[1]) * (/^s/i.test(m[2]) ? 1000 : /^m/i.test(m[2]) ? 60_000 : 3_600_000));
}
export function timesOf(text) {
  const t = String(text || '').trim().toLowerCase().replace(/ in a row$/, '');
  if (t === 'once') return 1;
  if (t === 'twice') return 2;
  if (t === 'thrice') return 3;
  const m = new RegExp(`^(${N}) (?:more )?times$`).exec(t);
  const n = m && num(m[1]);
  return n >= 1 ? Math.min(MAX_TIMES, Math.floor(n)) : null;
}
// "5 pm", "17:30" → the next time it is that o'clock, in ms.
export function clockOf(text, now = Date.now()) {
  const t = String(text || '').trim().toLowerCase().replace(/\./g, '');
  const m = /^(\d{1,2})(?::(\d{2}))? ?(am|pm|o'?clock)?$/.exec(t === 'noon' ? '12 pm' : t === 'midnight' ? '12 am' : t);
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return null;
  let h = +m[1];
  if (m[3] === 'pm' && h < 12) h += 12; else if (m[3] === 'am' && h === 12) h = 0;
  const d = new Date(now);
  d.setHours(h, +(m[2] || 0), 0, 0);
  // "at 5 o'clock", without morning or evening: the next one.
  if (!/^[ap]m$/.test(m[3] || '') && h > 0 && h < 12 && d.getTime() <= now) { d.setHours(h + 12); }
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

// What a step can begin with.
export const VERB = "(?:open|launch|start|run|close|quit|exit|minimi[sz]e|maximi[sz]e|restore|bring|switch|go|turn|set|put|mute|unmute|lower|raise|increase|decrease|play|pause|resume|stop|skip|search|google|look|find|browse|visit|research|compare|check|count|list|show|read|tell|say|give|explain|summari[sz]e|translate|calculate|write|type|draft|create|make|add|save|rename|delete|remove|empty|move|copy|paste|cut|select|send|email|message|press|hit|push|click|double[ -]?click|right[ -]?click|left[ -]?click|tap|scroll|drag|snap|take|capture|lock|sleep|shut|restart|install|uninstall|update|download|convert|zip|unzip|print|remind|wait|hold on|enable|disable|connect|disconnect|describe|do|repeat|organi[sz]e|sort|clean|clear|fill|enter|join|call|log)";
const ASKS = "(?:what(?:'s)?|how (?:many|much|big|large|long|far|old|do|is)|which|who(?:'s)?|where(?:'s)?|when(?:'s)?|is|are)";
const STARTS = new RegExp(`^(?:${VERB}|${ASKS})\\b`, 'i'); // a later step can be a question
const FIRST = new RegExp(`^${VERB}\\b`, 'i');
export const POLITE = /^(?:(?:hey |ok |okay )?(?:scorpion)?[, ]*)?(?:(?:please|can you|could you|would you|will you|i want you to|i need you to|i'd like you to|go ahead and)[, ]+)*/i;
const tidy = (s) => String(s || '').trim().replace(/^[\s,;:]+|[\s,;:]+$/g, '').replace(/^(?:(?:please|also|and|then|now|just)[, ]+)+(?=\S)/i, '').trim();
export const bare = (s) => tidy(s).replace(/(?<!\.)[.!]$/, '').replace(/ (?:please|for me)$/i, '').trim();

const STRONG = `(?:[,.;]?\\s*\\b(?:and |but )?(?:then|after that|afterwards?|after this|next|finally|lastly|followed by|(?<!(?:${N})[ -])second(?:ly)?|third(?:ly)?|fourth(?:ly)?|step (?:\\d|one|two|three|four|five|six))\\b[,:]?\\s*(?:then\\s+)?|[.;\\n]+\\s*(?:\\d[.)]\\s*)?|\\s\\d[.)]\\s+)`;
const WEAK = '(?:,\\s*(?:and\\s+)?(?:also\\s+)?|\\s+and\\s+(?:also\\s+)?)';
const SPLIT = new RegExp(`(${STRONG}|${WEAK})(?=(?:please |also |you )?(?:${VERB}|${ASKS})\\b)`, 'gi');
const IS_STRONG = new RegExp(`^${STRONG}$`, 'i');

const WAIT = new RegExp(`^(?:wait|hold on|pause|sleep)(?: for)? (${DUR})$`, 'i');
const TAIL_TIMES = new RegExp(`^(.+?),? (${TIMES})$`, 'i');

// One step: { text, times? } or { wait }. quick(text): can this be done at once, without the model?
function stepOf(text, quick) {
  const t = bare(text);
  const w = WAIT.exec(t);
  if (w) return { wait: Math.min(DAY, durationOf(w[1])) };
  const n = TAIL_TIMES.exec(t);
  // "press tab 5 times". "Write hello 5 times" is what to write, so it stays whole.
  if (n && timesOf(n[2]) && quick(n[1]) && (/^type\b/i.test(t) || !quick(t))) return { text: n[1], times: timesOf(n[2]) };
  return { text: t };
}
const sure = (text, quick) => { const s = stepOf(text, quick); return Boolean(s.wait || s.times || quick(s.text)); };

export function splitSteps(text, quick = () => false) {
  const quotes = [];
  const src = String(text || '').replace(/["“][^"”]*["”]/g, (q) => `\u0001${quotes.push(q) - 1}\u0001`);
  const back = (s) => s.replace(/\u0001(\d+)\u0001/g, (_, i) => quotes[i]);
  // "type 12+30 press enter", said without a pause.
  const said = src.replace(/(\btype\b[^,.;]*?\S) ((?:press|hit) (?:enter|return|tab|escape)\b)/gi, '$1, $2');
  const bits = said.replace(/^\s*(?:first(?:ly)?(?: of all)?|to start|step (?:1|one)|1[.)])[,:]?\s+/i, '').split(SPLIT);
  const parts = [bits[0]];
  for (let i = 1; i < bits.length; i += 2) {
    const sep = bits[i], next = bits[i + 1], prev = back(parts.at(-1));
    const typing = /^(?:please )?type\b/i.test(tidy(prev));
    // "and" and a comma also join words of one request ("write a letter and save it"): they only split next to something that is done at once.
    const asks = !new RegExp(`^(?:please |also |you )?${VERB}\\b`, 'i').test(next) && !quick(bare(next));
    const apart = asks ? /\b(?:then|after|next|finally|lastly)\b|[.;\n]/i.test(sep) && !typing : IS_STRONG.test(sep) ? !typing || sure(back(next), quick) : typing ? sure(back(next), quick) : sure(prev, quick) || sure(back(next), quick);
    if (apart) parts.push(next); else parts[parts.length - 1] += sep + next;
  }
  return parts.map((p) => bare(back(p))).filter(Boolean);
}

const ING = { scrolling: 'scroll', clicking: 'click', tapping: 'tap', pressing: 'press', hitting: 'hit', typing: 'type', checking: 'check', opening: 'open', moving: 'move', turning: 'turn', taking: 'take', telling: 'tell', reading: 'read', repeating: 'repeat', doing: 'do', 'double clicking': 'double click' };
const OPEN_END = /(?:,? (?:and )?(?:keep going|keep doing (?:it|that|this))?,?) ?(?:until i (?:say|tell you to|ask you to|said) (?:to )?(?:stop|so|enough)|until i stop you|until (?:you(?:'re| are) told to stop|stopped)|forever|continuously|non-?stop|over and over(?: again)?|again and again|repeatedly|on repeat)$/i;

// Right after the name, Whisper hears a sentence about a scorpion: "Scorpion keeps scrolling down", "Scorpion saved that". It was an order: keep, save.
const ORDERS = 'open|close|start|stop|keep|save|set|turn|play|pause|mute|unmute|lower|raise|cancel|delete|remove|remind|repeat|press|click|scroll|type|write|read|tell|show|list|find|search|lock|skip|continue|resume|wait|take|make|create|move|copy|paste|count|check|run|launch|minimize|maximize|quit|give|explain|translate|summarize|look|forget'.split('|');
const HEARD_AS = new Map(ORDERS.flatMap((v) => {
  const e = v.endsWith('e'), y = /[^aeiou]y$/.test(v), twice = /^(?:stop|skip|scroll)$/.test(v) && v !== 'scroll';
  const s = y ? `${v.slice(0, -1)}ies` : /(?:s|sh|ch)$/.test(v) ? `${v}es` : `${v}s`;
  const ed = e ? `${v}d` : y ? `${v.slice(0, -1)}ied` : twice ? `${v}${v.at(-1)}ed` : `${v}ed`;
  return [[s, v], [ed, v]];
}).concat([['kept', 'keep'], ['told', 'tell'], ['took', 'take'], ['made', 'make'], ['ran', 'run'], ['found', 'find'], ['wrote', 'write'], ['gave', 'give'], ['cancelled', 'cancel'], ['canceled', 'cancel']]));
export function asOrder(t) {
  const first = /^[a-z]+/i.exec(t)?.[0], order = first && HEARD_AS.get(first.toLowerCase());
  return order ? (/^[A-Z]/.test(first) ? order[0].toUpperCase() + order.slice(1) : order) + t.slice(first.length) : t;
}

// As Whisper writes them: "8.30pm", "8 30 pm", "9 p.m.", "9 a.m. to…" → "8:30 pm", "9 pm".
export const clocks = (s) => String(s).replace(/\b(\d{1,2})(?:[.: ]([0-5]\d))? ?([ap])\.? ?m\b\.?(?=$|[^a-z])/gi, (_, h, m, x) => `${h}${m ? `:${m}` : ''} ${x.toLowerCase()}m`);

// A time of day in "tomorrow at 9", "every evening at 8:30": without am or pm it is the one you mean (1 to 6 is the afternoon). → ms, the first one from `from` on.
const PART = '(?:morning|afternoon|evening|night)';
const LOOSE = `(?:${CLOCK}|\\d{1,2})`;
function timeOn(from, clock, part) {
  let c = String(clock || { morning: '9 am', afternoon: '2 pm', evening: '7 pm', night: '9 pm' }[part] || '9 am').trim().toLowerCase();
  const bareHour = /^(\d{1,2})(:\d{2})?(?: ?o'?clock)?$/.exec(c);
  if (bareHour && +bareHour[1] >= 1 && +bareHour[1] <= 12) c = `${bareHour[1]}${bareHour[2] || ''} ${part ? (part === 'morning' ? 'am' : 'pm') : +bareHour[1] < 7 || +bareHour[1] === 12 ? 'pm' : 'am'}`;
  return clockOf(c, from - 1);
}
const midnight = (now, days) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.getTime(); };
// "every day at 9 am …", "tomorrow at 9 …", "tonight …", in front or at the end → { t, at, daily } or null.
function dayOf(text, now, now24 = now) {
  const EACH = `(?:every ?day|each day|daily|every (${PART}))`;
  const NEXT = `(tomorrow|tonight|this (?:afternoon|evening))(?: (${PART}))?`;
  const lead = /^remind me\b/i.test(text);
  let t = text, m;
  // "remind me every day at 9 to …" → "every day at 9 remind me to …"
  const inner = new RegExp(`^remind me,? ((?:${EACH}|${NEXT})(?: at ${LOOSE})?|at ${LOOSE} (?:${EACH}|${NEXT})),? (?=to |that |about )`, 'i').exec(t);
  if (inner) t = `${inner[1]} remind me ${t.slice(inner[0].length)}`;
  const tail = (re) => { const x = re.exec(t); return x && (lead || /^remind me\b/i.test(x[1])) ? x : null; };
  if ((m = new RegExp(`^${EACH}(?: at (${LOOSE}))?[, ]+(.+)$`, 'i').exec(t))) return each(m[1], m[2], m[3]);
  if ((m = new RegExp(`^at (${LOOSE}) ${EACH}[, ]+(.+)$`, 'i').exec(t))) return each(m[2], m[1], m[3]);
  if ((m = new RegExp(`^(.+?),? ${EACH}(?: at (${LOOSE}))?$`, 'i').exec(t))) return each(m[2], m[3], m[1], true);
  if ((m = new RegExp(`^(.+?),? at (${LOOSE}) ${EACH}$`, 'i').exec(t))) return each(m[3], m[2], m[1], true);
  if ((m = new RegExp(`^${NEXT}(?: at (${LOOSE}))?[, ]+(.+)$`, 'i').exec(t))) return once(m[1], m[2], m[3], m[4]);
  if ((m = new RegExp(`^at (${LOOSE}) ${NEXT}[, ]+(.+)$`, 'i').exec(t))) return once(m[2], m[3], m[1], m[4]);
  if ((m = tail(new RegExp(`^(.+?),? ${NEXT}(?: at (${LOOSE}))?$`, 'i')))) return once(m[2], m[3], m[4], m[1]);
  if ((m = tail(new RegExp(`^(.+?),? at (${LOOSE}) ${NEXT}$`, 'i')))) return once(m[3], m[4], m[2], m[1]);
  return null;
  function each(part, clock, rest, end) {
    const p = part?.toLowerCase();
    return { t: rest, daily: true, end, at: clock || p ? timeOn(now, clock, p) : now24 + DAY };
  }
  function once(day, part, clock, rest) {
    const d = day.toLowerCase(), p = part?.toLowerCase() || (d === 'tonight' ? 'night' : d.startsWith('this ') ? d.slice(5) : undefined);
    return { t: rest, daily: false, at: timeOn(d === 'tomorrow' ? midnight(now, 1) : now, clock, p) };
  }
}

// text → { steps: [{ text, times? } | { wait } | { say }], times, every, until, at } or null.
// times: how often the whole of it is done (null: until stopped). every: ms from one start to the next. at: when it starts.
export function parseDirections(text, { quick = () => false, whole = () => false, lang = 'en', now = Date.now() } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  let t = bare(clocks(String(text || '').replace(/[\u2018\u2019]/g, "'").trim().replace(POLITE, '')));
  if (!t || t.length > 1500 || /^(?:if|when|whenever|unless|once|as soon as|while|why|how|who|where)\b/i.test(t)) return null;
  let every = null, times = 1, until = null, at = null, daily = false, m;
  const take = (re) => { m = re.exec(t); return m; };

  const day = dayOf(t, now);
  if (day?.at) {
    if (/^at\b/i.test(day.t)) return null; // a time that was not understood
    // At the end ("take a screenshot every day") it is only for a reminder or something done at once: "write a poem every day" is the model's.
    if (day.end && !/^remind me/i.test(day.t) && !quick(bare(day.t))) return null;
    ({ at, daily, t } = day);
    if (daily) { every = DAY; times = null; }
  }

  // "remind me in 10 minutes to stretch" → "in 10 minutes remind me to stretch"
  if (take(new RegExp(`^remind me ((?:in|after|every) ${DUR}|at ${CLOCK}),? (?=to |that |about )`, 'i'))) t = `${m[1]} remind me ${t.slice(m[0].length)}`;

  // ---- how long, how often ----
  let limited = false;
  if (daily) { /* until it is cancelled */ }
  else if (take(OPEN_END)) { t = t.slice(0, m.index); times = null; }
  else if (take(new RegExp(`,? (?:until|till) (${CLOCK})$`, 'i')) && clockOf(m[1], now)) { until = clockOf(m[1], now); limited = true; t = t.slice(0, m.index); times = null; }
  else if (take(new RegExp(`,? for (?:the next )?(${DUR})$`, 'i')) && !WAIT.test(t)) { until = now + durationOf(m[1]); limited = true; t = t.slice(0, m.index); times = null; }
  let count = null;
  if (daily) { /* known */ }
  else if (take(new RegExp(`^(?:every|each) (?:other )?(${DUR})[, ]+(.+)$`, 'i'))) { every = durationOf(m[1]); t = m[2]; }
  else if (take(new RegExp(`^(.+?),? (?:(?:and )?(?:repeat|do)(?: (?:it|that|this))? )?(?:every|once every|each) (${DUR})(?:,? (${TIMES}))?$`, 'i'))) { every = durationOf(m[2]); count = m[3] ? timesOf(m[3]) : null; t = m[1]; }
  if (every && !daily) {
    every = Math.max(MIN_EVERY, every);
    if (!count && take(TAIL_TIMES)) { count = timesOf(m[2]); if (count) t = m[1]; }
    times = count || null;
  } else if (!daily && take(/^keep (?:on )?(double clicking|[a-z]+ing)\b/i) && ING[m[1].toLowerCase()]) {
    t = ING[m[1].toLowerCase()] + t.slice(m[0].length);
    every = MIN_EVERY;
    times = null;
    if (!quick(t) && splitSteps(t, quick).length < 2) return null; // "keep reading about cats": the model's
  } else if (!daily && take(new RegExp(`^(?:repeat|do)(?: (?:this|these|the following|these steps|the steps))?(?: (${TIMES}))[:,]? (.+)$`, 'i')) || take(new RegExp(`^(${TIMES})[:,] (.+)$`, 'i'))) {
    if (STARTS.test(tidy(m[2]))) { times = timesOf(m[1]); t = m[2]; }
  }
  // "..., and do all of that three times"
  if (!every && take(new RegExp(`[,.;]?\\s+(?:and |then |and then )*(?:repeat|do)(?: (?:it|that|this|these|them|everything|the whole thing|all (?:of )?(?:that|this|it)|(?:these|those|the) steps))?(?: all)?(?: over)?(?: again)?(?: (${TIMES}))?$`, 'i')) && (m[1] || times === null)) {
    if (m[1]) times = timesOf(m[1]);
    t = t.slice(0, m.index);
  }
  if (times === null && !every) { // "scroll down until I say stop", "open X, scroll down, over and over"
    if (limited && !quick(bare(t))) return null; // "play music for 10 minutes", "work on it until 5 pm": the model's
    every = MIN_EVERY;
    if (!quick(bare(t)) && splitSteps(t, quick).length < 2) return null;
  }

  // ---- when ----
  if (day?.at) { /* known */ }
  else if (take(new RegExp(`^(?:in|after) (${DUR})[, ]+(.+)$`, 'i'))) { at = now + durationOf(m[1]); t = m[2]; }
  else if (take(new RegExp(`^at (${CLOCK})[, ]+(.+)$`, 'i')) && clockOf(m[1], now)) { at = clockOf(m[1], now); t = m[2]; }
  else if (take(new RegExp(`^(.+?),? in (${DUR})$`, 'i')) && (quick(bare(m[1])) || /^remind me/i.test(m[1]))) { at = now + durationOf(m[2]); t = m[1]; }
  else if (take(new RegExp(`^(.+?),? at (${CLOCK})$`, 'i')) && (quick(bare(m[1])) || /^remind me/i.test(m[1])) && clockOf(m[2], now)) { at = clockOf(m[2], now); t = m[1]; }
  if (at && at - now > 2 * DAY) return null;
  t = bare(t);
  if (at || every) t = asOrder(t); // "in 20 minutes locked the screen"

  // ---- what ----
  const steps = [];
  const remind = /^remind me (?:to |that |about )?(.+)$/i.exec(t);
  if (remind) { if (!at && !every) return null; steps.push({ say: remind[1] }); if (!at) at = now + every; }
  else {
    const parts = splitSteps(t, quick);
    if (!parts.length || parts.length > 20) return null;
    for (const [i, p] of parts.entries()) {
      if (!(i ? STARTS : FIRST).test(p) && !(i === 0 && quick(p)) && !every && !at) return null;
      steps.push(stepOf(p, quick));
    }
  }
  const plain = !every && !at && times === 1;
  if (plain && (steps.length === 1 ? !steps[0].times && !steps[0].wait : whole(t))) return null; // one request, or plain orders the orb already does in one go
  return { steps, times, every, until, at, ...(daily ? { daily } : {}) };
}

// What is said while something is running: { do: 'stop' | 'pause' | 'resume' | 'skip' | 'status' } | { do: 'more', text }. And at any time:
// { do: 'again', times }. null: something else.
export function parseTaskControl(text, { working = false } = {}) {
  const t = bare(String(text || '').replace(/[\u2018\u2019]/g, "'").trim().replace(POLITE, '')).toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const again = new RegExp(`^(?:(?:do|run) (?:that|it|this|the same(?: thing)?)(?: (?:again|over))?|repeat (?:that|it|the last (?:one|task|thing))|again|one more time|once more)(?: (${TIMES}))?$`).exec(t);
  if (again && !(/^(?:do|run) (?:that|it|this)$/.test(t))) return { do: 'again', times: again[1] ? timesOf(again[1]) : 1 };
  if (!working) return null;
  const WHAT = '(?: (?:it|that|this|everything|all|now|working|repeating|going|scrolling|clicking|the tasks?|all (?:the )?tasks|what you(?:\'re| are) doing|doing that))*';
  if (new RegExp(`^(?:stop|cancel|quit|abort|enough|that's enough|never ?mind|halt)${WHAT}$`).test(t)) return { do: 'stop' };
  if (/^(?:pause|paws|pours|hold on|wait|hold)(?: (?:it|that|this|a (?:moment|second|minute)|the tasks?|everything))?$/.test(t)) return { do: 'pause' };
  if (/^(?:continue|resume|carry on|go on|keep going|unpause)(?: (?:it|that|the tasks?|please))?$/.test(t)) return { do: 'resume' };
  if (/^skip(?: (?:it|that|this|(?:this |that |the )?(?:step|one)))?$|^next step$/.test(t)) return { do: 'skip' };
  if (/^(?:what are you (?:doing|working on)(?: now)?|what(?:'s| is) (?:left|next|running|going on)|what (?:tasks|step) (?:are (?:running|left|you on)|is (?:it|this))|(?:what|which) step are you on|how far are you|status|are you (?:done|finished)(?: yet)?)$/.test(t)) return { do: 'status' };
  const more = /^(?:and |ok |okay )?(?:then|after that|next|when you(?:'re| are) done|afterwards|also)[, ]+(.+)$/i.exec(String(text || '').trim().replace(POLITE, '').trim());
  if (more) return { do: 'more', text: more[1] };
  return null;
}

// The reminders and timers that wait: { do: 'list' } | { do: 'cancel', which: 'all' | 'one' | 'last' | number | 'words', about? } | null: something else.
const KIND = '(?:reminders?|timers?|alarms?|(?:timed|scheduled|repeating) tasks?)';
const NTH = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, last: 'last', latest: 'last', newest: 'last' };
export function parseWaiting(text) {
  const t = bare(String(text || '').replace(/[\u2018\u2019]/g, "'").trim().replace(POLITE, '')).toLowerCase().replace(/[^a-z0-9':+ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const R = (s) => new RegExp(`^${s}$`).exec(t);
  if (R(`(?:my )?(?:reminders|timers|alarms)`) || R(`(?:what|which|list|show|tell me|read|say|do i have|have i got|are there|any|how many)\\b.*\\b${KIND}(?: (?:do i have|have i got|are there|are (?:set|running|waiting|on|active)|i have|set|now|today|left|waiting))*`) && /(?:reminders|timers|alarms|tasks)\b|\b(?:my|do i have|have i got|i have)\b/.test(t)) return { do: 'list' };
  let m = R(`(?:stop|quit) reminding me(?: (?:to|about|of|that))?(?: (.+))?`) || R(`(?:do not|don't) remind me(?: (?:to|about|of|that))?(?: (.+?))?(?: any ?more)?`);
  if (m) return m[1] ? { do: 'cancel', which: 'words', about: m[1] } : { do: 'cancel', which: 'one' };
  m = R('(?:cancel|delete|remove|stop|clear|end|forget|turn off|drop|erase|get rid of) (.+)');
  if (!m) return null;
  const what = m[1], W = (s) => new RegExp(`^${s}$`).exec(what);
  if (W(`(?:all|both|every|each)(?: of)?(?: (?:my|the|your|these|those))? ${KIND}`) || W('(?:(?:my|the|these|those) )?(?:reminders|timers|alarms|(?:timed|scheduled|repeating) tasks)')) return { do: 'cancel', which: 'all' };
  if (W(`(?:that|this) ${KIND}`)) return { do: 'cancel', which: 'last' };
  if (W(`(?:(?:my|the|a) )?${KIND}`)) return { do: 'cancel', which: 'one' };
  if ((m = W(`(?:(?:my|the) )?(${Object.keys(NTH).join('|')}) ${KIND}`))) return { do: 'cancel', which: NTH[m[1]] };
  if ((m = W(`(?:(?:my|the) )?${KIND} (?:number )?(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)`))) return { do: 'cancel', which: num(m[1]) };
  if ((m = W(`(?:(?:my|the|that) )?${KIND} (?:to|for|about|of|that says|which says|at|called|on) (.+)`)) || (m = W(`(?:my|the|that) (.+?) ${KIND}`))) return { do: 'cancel', which: 'words', about: m[1] };
  return null;
}

const spell = (ms) => { const [n, u] = ms >= 3_600_000 && ms % 3_600_000 === 0 ? [ms / 3_600_000, 'hour'] : ms >= 60_000 && ms % 60_000 === 0 ? [ms / 60_000, 'minute'] : [Math.round(ms / 1000), 'second']; return n === 1 ? u : `${n} ${u}s`; };
const clockText = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// "5:00 PM", "tomorrow at 9:00 AM", "yesterday at …", "on Monday at …"
export function whenText(at, now = Date.now()) {
  const days = Math.round((midnight(at, 0) - midnight(now, 0)) / DAY);
  return `${days === 0 ? 'at' : days === 1 ? 'tomorrow at' : days === -1 ? 'yesterday at' : `on ${new Date(at).toLocaleDateString([], Math.abs(days) < 7 ? { weekday: 'long' } : { month: 'long', day: 'numeric' })} at`} ${clockText(at)}`;
}
export const stepTitle = (s) => (s.wait ? `Wait ${s.wait === 60_000 || s.wait === 1000 || s.wait === 3_600_000 ? '1 ' : ''}${spell(s.wait)}` : s.say ? `Remind you: ${s.say}` : `${s.text}${s.times > 1 ? `, ${s.times} times` : ''}`);
const toYou = (s) => s.replace(/\bmy\b/gi, 'your').replace(/\bi'm\b/gi, "you're").replace(/\bi\b/gi, 'you');
// late: when it should have been said, for one that came while Scorpion Voice was closed or the computer slept.
export const reminder = (s, late = 0, now = Date.now()) => `${late ? `You had a reminder ${whenText(late, now)}` : 'Reminder'}: ${toYou(s)}.`;
const LATE = 120_000; // later than this, something you timed is no longer simply done

const titleOf = (job) => job.title || `${job.steps[0].say ? toYou(job.steps[0].say) : stepTitle(job.steps[0])}${job.steps.length > 1 ? ` and ${job.steps.length - 1} more` : ''}`;
const whenOf = (job, now) => (job.daily ? `every day at ${clockText(job.next)}` : job.every ? `every ${spell(job.every)}, next ${whenText(job.next, now)}` : whenText(job.next, now));

// Does this step lean on the one before it (its window, its result)? Then it is not tried after a failure.
const LEANS = /^(?:type|press|hit|push|click|tap|double|right|left|scroll|page|drag|paste|select|save|enter|fill)\b|\b(?:it|them|that|this|these|those|there|result|results)\b/i;

// Keeps the tasks: one is worked on at a time, in the order they were asked; timed ones wait without holding up the others.
// step(s, { signal, before, steps, index }) → { ok, error?, stopped?, spoke? }; say(line); show(what); blocked(): the computer sleeps or is locked.
export const refersBack = (text) => /\b(?:it|its|them|that|this|these|those|there|here|result|results|above|same)\b/i.test(text) || /^(?:type|write|draft|fill|save|paste)\b/i.test(text);
// Which waiting ones are meant by "the water reminder", "the reminder to call mom", "the timer at 5 pm": [] when none.
const SMALL = new Set(['to', 'the', 'a', 'an', 'my', 'your', 'me', 'i', 'you', 'of', 'for', 'about', 'and', 'at', 'on', 'in', 'that', 'this', 'every', 'reminder', 'timer', 'drink', 'day']);
export function matchWaiting(list, about) {
  const w = (s) => String(s).toLowerCase().replace(/[^a-z0-9:]+/g, ' ').trim().split(' ').filter(Boolean);
  const all = w(about), core = all.filter((x) => !SMALL.has(x)), want = core.length ? core : all;
  const has = (x, y) => x === y || (x.length > 3 && y.length > 3 && (x.startsWith(y.slice(0, Math.max(4, y.length - 2))) || y.startsWith(x.slice(0, Math.max(4, x.length - 2)))));
  return list.filter((j) => { const words = w(`${j.title} ${j.when}`); return want.length > 0 && want.every((x) => words.some((y) => has(x, y))); });
}

// keep(list): the reminders and timers as they are now, to be written down; restore(list) starts them again after a restart.
export function createDirections({ step, say = () => {}, show = () => {}, keep = () => {}, changed = () => {}, blocked = () => false, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const jobs = new Set();
  let turn = Promise.resolve(); // whose turn it is
  let paused = false;
  let acting = null; // the job being worked on
  let skip = null;

  const isTimer = (job) => Boolean(job.at || job.every >= TIMER);
  const live = (job) => job === acting || !isTimer(job); // being done, or next; not one that waits for its time
  // The next time of a repeated one, after now: every day at the same o'clock, also when the clocks change.
  function slot(job, from) {
    if (!job.daily) return from + job.every * Math.max(1, Math.floor((now() - from) / job.every) + 1);
    const d = new Date(from);
    do d.setDate(d.getDate() + 1); while (d.getTime() <= now());
    return d.getTime();
  }
  const over = (job, count) => Boolean((job.times && count >= job.times) || (job.until && job.next >= job.until));
  const pack = (job) => ({ id: job.id, ...(job.title ? { title: job.title } : {}), steps: job.steps, times: job.times, every: job.every, until: job.until, at: job.at, daily: Boolean(job.daily), next: job.next, count: job.count + (job === acting ? 1 : 0) });
  const waits = () => [...jobs].filter((j) => isTimer(j) && j.next && !j.signal.aborted && !over(j, pack(j).count));
  const note = () => keep(waits().map(pack));
  let ids = 0;
  function launch(plan) {
    const abort = new AbortController();
    const job = { fails: 0, i: 0, count: 0, next: plan.at || 0, ...plan, id: ++ids, abort, signal: abort.signal };
    jobs.add(job);
    work(job);
    note();
    return job;
  }
  // Ends what is being done. One that comes again keeps its next time. → was it kept?
  function leave(job) {
    const again = job === acting && waits().includes(job) && Boolean(job.every) && pack(job);
    job.abort.abort();
    if (again) launch(again);
    return Boolean(again);
  }

  const ready = async (job, at = 0) => { while (!job.signal.aborted && (now() < at || paused || blocked())) await wait(Math.max(20, Math.min(500, at - now() || 250))); return !job.signal.aborted; };

  // The whole list once. Returns false when it ended early.
  async function pass(job) {
    const { steps } = job;
    let spoke = false;
    job.bad = [];
    for (let i = 0; i < steps.length; i++) {
      if (!(await ready(job))) return false;
      const s = steps[i];
      if (job.bad.at(-1)?.i === i - 1 && (s.wait || LEANS.test(s.text || ''))) { // it needed the step that failed
        const b = job.bad.at(-1);
        job.lost = steps.length === 1 ? b.error : `I stopped at step ${b.i + 1}, ${stepTitle(steps[b.i])}. ${b.error}`;
        show({ step: i - 1, state: 'bad' });
        return false;
      }
      job.i = i;
      show({ step: i, state: 'now' });
      skip = new AbortController();
      const signal = AbortSignal.any([job.signal, skip.signal]);
      let r = { ok: true };
      if (s.wait) { const to = now() + s.wait; while (!signal.aborted && (now() < to || paused || blocked())) await wait(Math.max(20, Math.min(500, to - now()))); }
      else for (let n = 0; n < (s.times || 1) && r.ok && !signal.aborted; n++) {
        if (!(await ready(job))) return false;
        // Stopped or skipped: it goes on at once, whatever the step was waiting for.
        const cut = new Promise((done) => signal.addEventListener('abort', () => done({ ok: false }), { once: true }));
        try { r = (await Promise.race([step(s, { signal, steps, index: i, late: job.late || 0 }), cut])) || { ok: true }; } catch (err) { r = { ok: false, error: String(err?.message || err) }; }
      }
      if (job.signal.aborted) return false;
      if (skip.signal.aborted) { show({ step: i, state: 'done' }); spoke = false; continue; }
      if (r.stopped) { job.lost = r.error || ''; leave(job); return false; } // you said no, or pressed the stop key
      spoke = Boolean(r.spoke);
      show({ step: i, state: r.ok ? 'done' : 'bad' });
      if (!r.ok) job.bad.push({ i, error: r.error || "That didn't work." });
    }
    job.spoke = spoke;
    return true;
  }

  async function work(job) {
    const quickRound = job.every && job.every < TIMER; // stays on the screen between rounds
    const showing = (on, extra) => { if (on !== job.shown) { job.shown = on; show(on ? { begin: job.steps.map(stepTitle) } : { end: extra || {} }); } };
    try {
      while (!job.signal.aborted) {
        if (job.next && !(await ready(job, job.next))) return;
        const due = job.next;
        job.late = isTimer(job) && due && now() - due > LATE ? due : 0;
        if (job.late) { // it came while Scorpion Voice was closed or the computer slept
          if (job.until && now() >= job.until) return;
          // A reminder is still told, unless the next one comes soon. Anything else is not done at some other time (locking the screen, closing an app).
          if (job.every && !(job.daily && job.steps[0].say)) { job.next = slot(job, due); note(); continue; }
          if (!job.every && !job.steps[0].say) { job.next = 0; job.lost = `I did not do this: ${titleOf(job)}. It was set for ${whenText(due, now()).replace(/^(?:at|on) /, '')}, and I was not running then.`; return; }
        }
        const mine = turn; // wait for the tasks asked before
        let free;
        turn = new Promise((r) => { free = r; });
        const started = { at: 0 };
        let whole = false;
        try {
          await mine;
          if (!(await ready(job))) return;
          if (job.until && now() >= job.until && job.count) break;
          started.at = now();
          acting = job;
          if (isTimer(job)) { job.next = job.every ? slot(job, due || started.at) : 0; note(); }
          changed();
          showing(true);
          show({ round: job.count + 1, rounds: job.times });
          whole = await pass(job);
        } finally {
          acting = null;
          const last = !whole || job.signal.aborted || (job.times && job.count + 1 >= job.times) || (job.until && started.at + (job.every || 0) >= job.until);
          if (last || !quickRound) showing(false, { stopped: job.signal.aborted, error: !whole || job.bad?.length > 0 });
          free();
          changed();
        }
        if (job.signal.aborted) return;
        if (!whole && !job.every) break;
        job.count += 1;
        if (!whole) { if (++job.fails >= 3) break; } else job.fails = 0; // a timed task that fails three times in a row gives up
        if (job.times && job.count >= job.times) break;
        if (job.until && now() >= job.until) break;
        if (!isTimer(job)) job.next = job.every ? started.at + job.every : 0;
      }
    } finally {
      showing(false, { stopped: true });
      jobs.delete(job);
      note();
      if (![...jobs].some(live)) paused = false;
      if (job.lost) say(job.lost);
      else if (!job.signal.aborted) {
        const bad = job.bad || [];
        if (bad.length) say(job.steps.length === 1 ? bad[0].error : `Done, except step ${bad.map((b) => b.i + 1).join(' and ')}: ${stepTitle(job.steps[bad[0].i])}. ${bad[0].error}`);
        else if (!job.spoke) say(job.count > 1 ? `Done, ${job.count} times.` : 'All done.');
      }
      changed();
    }
  }

  return {
    get working() { return [...jobs].some(live); },
    // The reminders and timers that wait for their time, the next one first.
    get waiting() { return waits().sort((a, b) => a.next - b.next).map((j) => ({ id: j.id, title: titleOf(j), when: whenOf(j, now()) })); },
    get acting() { return Boolean(acting); },
    get paused() { return paused; },
    // Starts a task; returns what to say about it now ('' when there is nothing to say: the steps show).
    add(plan) {
      const busy = acting && !plan.at;
      const job = launch(plan);
      if (job.daily) return `Okay, every day at ${clockText(job.at)}.`;
      if (job.at) return `Okay, ${whenText(job.at, now())}${job.every ? `, then every ${spell(job.every)}` : ''}.`;
      if (busy) return "Okay, after this.";
      if (job.every >= 15_000) return `Okay, every ${spell(job.every)}${job.times ? `, ${job.times} times` : job.until ? `, until ${clockText(job.until)}` : ''}. Say cancel my timers to end it.`;
      return '';
    },
    // What is being done, and what comes right after it. Reminders and timers keep waiting. → { stopped, kept: the one it was busy with comes again }
    stop() { const all = [...jobs].filter(live); let kept = false; for (const j of all) kept = leave(j) || kept; paused = false; return { stopped: all.length, kept }; },
    cancel(which) { let n = 0; for (const j of [...jobs]) if (which.includes(j.id)) { j.abort.abort(); n++; } note(); return n; },
    keep: () => note(),
    restore(list) {
      for (const p of Array.isArray(list) ? list : []) {
        const steps = (Array.isArray(p?.steps) ? p.steps : []).filter((s) => s && (s.wait > 0 || (typeof s.text === 'string' && s.text) || (typeof s.say === 'string' && s.say)));
        if (!steps.length || !(p.next > 0) || !(p.at || p.every >= TIMER)) continue;
        launch({ ...(typeof p.title === 'string' && p.title ? { title: p.title } : {}), steps, times: p.times || null, every: p.every || null, until: p.until || null, at: p.at || null, daily: Boolean(p.daily), next: p.next, count: p.count || 0 });
      }
    },
    pause() { paused = true; changed(); },
    resume() { paused = false; changed(); },
    skip() { skip?.abort(); },
    status() {
      const lines = [];
      if (acting) lines.push(acting.steps.length > 1 ? `I'm on step ${acting.i + 1} of ${acting.steps.length}: ${stepTitle(acting.steps[acting.i])}` : `I'm working on: ${stepTitle(acting.steps[0])}`);
      for (const j of jobs) if (j !== acting) lines.push(`${titleOf(j)}, ${isTimer(j) ? whenOf(j, now()) : 'after this'}`);
      return `${paused ? 'Paused. ' : ''}${lines.join('. ')}.`;
    },
  };
}
