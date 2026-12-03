// Small talk: a greeting, thanks, a yes or no, "how are you". Scorpion answers it at once: the model does not think first (on a slow
// computer thinking is most of the wait, and there is nothing to think about here), and the microphone does not wait long after it.
// Used by the main process (agent.js: how long to think) and the microphone (voice.js: how long a pause ends a turn).
const SMALL = new RegExp('^(?:'
  + '(?:hi|hello|hey|hiya|yo|howdy|greetings|good (?:morning|afternoon|evening|night|day)|morning|evening)(?: there| scorpion| friend)?'
  + "|thanks?(?: a lot| so much| scorpion)?|thank you(?: (?:so|very) much)?(?: scorpion)?"
  + '|ok(?:ay)?|cool|nice|great|awesome|perfect|yes|yeah|yep|no|nope|sure|alright|all right|got it'
  + '|bye|goodbye|good bye|see you(?: later| soon)?|talk (?:to you )?later|good night'
  + "|how are you(?: doing| today| doing today)?|how(?:'s| is) it going|how are things|how do you do|what'?s up|sup|wassup"
  + "|who are you|what(?:'s| is) your name|nice to meet you|lol|haha"
  + '|bonjou|bonswa|sak pase|kijan ou ye|mèsi|bonjour|bonsoir|salut|merci|ça va|comment ça va|hola|gracias|qué tal|buenos días|buenas noches'
  + ')$');
// The words that begin another piece of small talk, so "hi, how are you" is a greeting then a question, both small talk.
const NEXT = /\s(?=(?:hi|hello|hey|how|what|who|thanks|thank|good|bye|ok|okay|nice|see|ça|comment|qué|sak|kijan|salut|merci|gracias|hola)(?:\s|'|$))/u;

export function isSmallTalk(text) {
  const t = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.split(' ').length > 9) return false;
  return t.split(NEXT).every((part) => SMALL.test(part.trim()));
}
