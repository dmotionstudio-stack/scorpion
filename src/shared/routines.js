// Scorpion Voice: routines. A few steps kept under a name you say: "When I say start work, open Chrome, open my email and set the volume to 30."
// Then "start work" does them, also inside other requests ("every day at 9 am start work"). This file understands the words; the steps are read by
// directions.js when the routine is used, and the orb (renderer/orb-system.js) does them. English only, like directions.js.
import { VERB, POLITE, bare } from './directions.js';

const plain = (s) => String(s || '').replace(/[\u2018\u2019]/g, "'").trim();
const words = (s) => plain(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
// How a name is compared: "Good night!" and "goodnight" are the same.
export const nameKey = (s) => words(s).replace(/[' ]/g, '');
const nameOf = (s) => words(String(s || '').replace(/["\u201c\u201d]/g, '')).replace(/^(?:a|my|the) (?=.)/, '').replace(/ routine$/, '');
const LEAD = /^(?:(?:then|and|please|just|you|that|to|which|will|should|can|must|have to|need to|i want you to|i need you to|i'd like you to|go ahead and)[, ]+)+/i;
const bodyOf = (s) => bare(String(s || '').trim().replace(/^[\s,:;.\-]+/, '').replace(LEAD, ''));
const DOES = new RegExp(`^(?:${VERB}|every|each|in|at|after|repeat|what|how)\\b`, 'i');
// Said without a pause: "start work open Chrome". Only words that hardly ever belong to a name.
const INSIDE = /^(\S+(?: \S+){0,5}?) ((?:please |then |you )?(?:open|launch|close|turn|set|play|mute|unmute|search|tell|lock|take)\s\S.*)$/i;

function nameAndBody(rest) {
  const t = plain(rest);
  const q = /^["\u201c]([^"\u201d]{1,60})["\u201d][\s,:;.]*(.+)$/s.exec(t);
  let name, body;
  if (q) [, name, body] = q;
  else {
    const m = /^([^,:;.]{1,60}?)\s*[,:;.]\s*(.+)$/s.exec(t);
    const i = INSIDE.exec(m ? m[1] : t);
    if (i) { name = i[1]; body = t.slice(i[1].length); }
    else if (m) [, name, body] = m;
    else return null;
  }
  name = nameOf(name); body = bodyOf(body);
  return name && name.split(' ').length <= 6 && DOES.test(body) && body.length <= 1200 ? { name, text: body } : null;
}

// text → { do: 'save', name, text } | { do: 'saveLast', name } | { do: 'list' } | { do: 'tell', name } | { do: 'delete', name } | null
export function parseRoutine(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = plain(text).replace(POLITE, '');
  let m = /^(?:when(?:ever)?|if|every ?time|each time|any ?time) i (?:say|said|tell you)(?: the words?)?[,:]? (.+)$/is.exec(t);
  if (m) { const r = nameAndBody(m[1]); return r && { do: 'save', ...r }; }
  m = /^(?:create|make|add|save|set up|start|build)(?: me)?(?: a| my| the)?(?: new)? routine(?: called| named| for)?[,:]? (.+)$/is.exec(t);
  if (m) { const r = nameAndBody(m[1]); return r && { do: 'save', ...r }; }
  m = /^(?:create|make|add|save|set up|build)(?: me)?(?: an?| my| the)?(?: new)? ([^,:;.]{1,60}?) routine[\s,:;.]+(.+)$/is.exec(t);
  if (m) { const r = nameAndBody(`"${m[1]}" ${m[2]}`); if (r) return { do: 'save', ...r }; }
  const w = words(t);
  m = /^(?:save|keep|remember|store) (?:that|this|it|the last (?:one|task|thing)) as (?:(?:a|my|the) )?(?:new )?(?:routine(?: called| named)? (.+)|(.+) routine)$/.exec(w);
  if (m) return { do: 'saveLast', name: nameOf(m[1] || m[2]) };
  if (/^(?:(?:what|which)(?: are)?|list|show(?: me)?|tell me|read(?: me)?|do i have(?: any)?|my)\b.*\broutines(?: (?:do i have|have i (?:got|saved|made)|are there|i have|do you know))?$|^(?:my )?routines$/.test(w)) return { do: 'list' };
  m = /^what (?:does|will|happens (?:when|if) i say) (?:my |the )?(.+?)(?: routine)?(?: do)?$|^(?:what is|what's) in (?:my |the )?(.+?) routine$/.exec(w);
  if (m) return { do: 'tell', name: nameOf(m[1] || m[2]) };
  m = /^(?:delete|remove|forget|cancel|erase|get rid of) (?:(?:my|the) )?(?:routine(?: called| named)? (.+)|(.+) routine)$/.exec(w);
  if (m) return { do: 'delete', name: nameOf(m[1] || m[2]) };
  return null;
}

// "start work", "run my start work routine", "Scorpion, good night please" → the routine, or null.
export function findRoutine(list, text) {
  if (!list?.length) return null;
  const w = words(bare(plain(text).replace(POLITE, '')));
  if (!w || w.length > 90) return null;
  const tries = [w, w.replace(/^(?:run|do|start|play|launch|begin|use) /, ''), w.replace(/ routine$/, ''), w.replace(/^(?:run|do|start|play|launch|begin|use) /, '').replace(/^(?:my|the) /, '').replace(/^routine /, '').replace(/ routine$/, '')];
  for (const x of tries) { const r = list.find((y) => nameKey(y.name) === nameKey(x)); if (r) return r; }
  return null;
}

// Words that already steer the orb: as a name they would leave you unable to stop it or to answer it.
const TAKEN = new Set(['yes', 'no', 'yeah', 'okay', 'ok', 'sure', 'stop', 'cancel', 'pause', 'continue', 'resume', 'skip', 'again', 'wait', 'help', 'scorpion', 'heyscorpion', 'goodbye', 'bye', 'endconversation', 'nevermind', 'confirm', 'doit', 'goahead']);
export const nameTaken = (name) => TAKEN.has(nameKey(name));

// The routine with this name replaced, or added. The newest is last.
export const withRoutine = (list, r) => [...(list || []).filter((x) => nameKey(x.name) !== nameKey(r.name)), { name: r.name, text: r.text }];
