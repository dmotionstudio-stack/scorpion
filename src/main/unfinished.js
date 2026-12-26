// A model that says what it will do next and then stops ("I see the Downloads page. Let me navigate there to find the installer link.")
// has not finished: its reply ended before the step. Without this, the person had to write "continue" after every such reply. The turn
// (engine.js, and remote.js for other model sources) asks here when a reply ends, and gives the model one more go instead.
// Plain functions, tested in test/unfinished.test.js.

// "Let me…", "I'll…", "Now I will…", in the languages Scorpion speaks (English, French, Spanish, Haitian Creole).
const ANNOUNCES = new RegExp([
  "\\blet me\\b", "\\blet['’]s\\b", "\\bi['’]ll\\b", '\\bi will\\b', "\\bi(?:['’]m| am) (?:now )?(?:going to|about to)\\b", '\\bi (?:now )?(?:need|have) to\\b', '\\bi should\\b',
  "\\b(?:now|next),? (?:i|let)\\b", '\\bproceeding (?:to|with)\\b', '\\bone moment\\b', '\\b(?:please )?wait while\\b',
  '\\bje vais\\b', '\\blaisse(?:z)?[- ]moi\\b', '\\bje dois\\b', '\\bvoy a\\b', '\\bd[ée]jame\\b', '\\bperm[íi]teme\\b', '\\bnecesito\\b',
  '\\bmwen pral\\b', '\\bm(?:wen)? ?ap\\b', '\\bm pral\\b', '\\bkite m\\b',
].join('|'), 'i');

// Offers and goodbyes that use the same words but wait for the person.
const FOR_THE_PERSON = /\blet me know\b|\bi(?:['’]ll| will) (?:be (?:here|happy|glad|ready)|wait|remember|keep (?:that|this|it) in mind|need you|stop)\b|\b(?:if|once|when|whenever|after|as soon as|unless) you\b|\b(?:would|do|can|could|should) (?:you|i)\b[^.!]*\?|\bsi (?:vous|tu|quieres|usted)\b|\bsi (?:ou|w) (?:vle|bezwen)\b/i;

// What a step looks like, for a reply before any tool was used: "I'll tell you a story" is an answer, "I'll check what's installed" is a step.
const STEP = /\b(?:check|look|search|find|open|download|install|uninstall|remove|run|start|try|read|scroll|click|navigate|go to|visit|get|fetch|launch|create|make|write|save|close|move|copy|delete|list|scan|set|turn|use|begin|proceed|continue|v[ée]rifi\w*|cherch\w*|t[ée]l[ée]charg\w*|install\w*|ouvr\w*|lanc\w*|busc\w*|descarg\w*|instal\w*|abr\w*|ejecut\w*|cr[ée]\w*|chache|telechaje|enstale|louvri|gade|kreye|verifye)\b/i;

// The words after the last thing the model did, without code.
export function closingText(response = []) {
  let from = -1;
  response.forEach((p, i) => { if (p && typeof p === 'object' && p.type === 'functionCall') from = i; });
  return { acted: from >= 0, text: response.slice(from + 1).filter((p) => typeof p === 'string').join('').replace(/```[\s\S]*?(?:```|$)/g, ' ').trim() };
}

/**
 * Why a reply that ended is not the end of the task: 'announced' (it said the next step and did not do it), 'silent' (it used a tool and
 * said nothing after), or null (it is finished, or waits for the person). acted: a tool was used at some point in this turn.
 */
export function unfinished(response, { acted = false } = {}) {
  const end = closingText(response);
  const did = acted || end.acted;
  if (!end.text) return end.acted ? 'silent' : null;
  if (/[?？]["')\]*_\s]*$/.test(end.text)) return null; // it asks the person something
  // The last two sentences: that is where a reply says what comes next.
  const last = end.text.split(/(?<=[.!…:])\s+|\n+/).map((s) => s.trim()).filter(Boolean).slice(-2).join(' ');
  if (FOR_THE_PERSON.test(last)) return null;
  if (!ANNOUNCES.test(last)) return did && /:$/.test(last) ? 'announced' : null; // "…directly from the publisher:" and nothing after it
  return did || STEP.test(last) ? 'announced' : null;
}

export const GO_ON = {
  announced: '(Scorpion: the task is not finished. You said what comes next but did not do it. Do it now by calling the tool, without announcing it first, and keep going until what the user asked for is done. If it is already done, say so in a sentence. If it cannot be done, or you need something from the user, say that plainly.)',
  silent: '(Scorpion: you stopped without saying anything. If what the user asked for is not done yet, call the next tool now. If it is done, tell the user the result in a sentence or two.)',
};
// How often in a row a reply without a single tool call is pushed on, and how often in one turn at most.
export const MAX_IDLE_PUSHES = 2;
export const MAX_PUSHES = 12;

// Keeps count for one turn: next(response, calls) gives the message that sends the model on, or null when the turn is over.
export function createPusher() {
  let idle = 0;
  let total = 0;
  let acted = false;
  return {
    next(response, calls = 0) {
      if (calls) { acted = true; idle = 0; }
      const why = unfinished(response, { acted });
      if (!why || idle >= MAX_IDLE_PUSHES || total >= MAX_PUSHES) return null;
      idle++;
      total++;
      return GO_ON[why];
    },
  };
}
