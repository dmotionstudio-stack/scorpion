// Scorpion Voice: questions about your own files that need no model ("how many pictures do I have in my Pictures folder", "how big is my
// Downloads folder", "what is the newest file in Documents", "how much space is left"). Understood here, worked out by main/local-files.js.
// English only, and the whole sentence must fit: with anything more in it ("pictures of my dog", "from last year") the model answers.
export const KINDS = {
  pictures: 'pictures?|photos?|photographs?|images?|pics?', videos: 'videos?|movies?|films?|clips?', music: 'songs?|music|music files?|tracks?|audio files?',
  documents: 'documents?|docs?', pdfs: 'pdfs?|pdf files?', spreadsheets: 'spreadsheets?|excel files?|excel sheets?', archives: 'zip files?|zips?|archives?',
  folders: 'folders?|subfolders?', files: 'files?|things?|items?',
};
export const FOLDERS = {
  pictures: 'pictures?|photos?|images?', videos: 'videos?|movies?', music: 'music', documents: 'documents?|docs?', downloads: 'downloads?', desktop: 'desktop',
};
const COMPUTER = '(?:my|this|the) (?:whole |entire )?(?:computer|pc|mac|laptop|machine)';
const HOME_OF = { pictures: 'pictures', videos: 'videos', music: 'music', documents: 'documents' }; // where a kind lives when no folder was named
const any = (o) => Object.values(o).join('|');
const keyOf = (o, word) => Object.keys(o).find((k) => new RegExp(`^(?:${o[k]})$`).test(word)) || null;
const PLACE = `(?:(?:my |the )?(${any(FOLDERS)})(?: folder| directory)?|(${COMPUTER}))`;
const IN = `(?: (?:in|inside|on|from|under) ${PLACE})`;

const COUNT = new RegExp(`^(?:how many|count(?: up)?|counting|(?:what(?:'s| is) )?the (?:total )?number of) (?:all )?(?:of )?(?:my |the )?(${any(KINDS)})(?: files)?(?: are there| there are| do i have| have i got| i have| i got| are| is)?${IN}?(?: (?:do i have|are there|i have))?$`);
const SIZE = [
  new RegExp(`^(?:how (?:big|large) (?:is|are)|(?:what(?:'s| is) )?the size of) ${PLACE}$`),
  new RegExp(`^how much (?:disk |storage )?(?:space|room|storage) (?:does|do|is|are) ${PLACE} (?:take|taking|use|using|take up|taking up)(?: up)?$`),
];
const TOP = new RegExp(`^(?:(?:what(?:'s| is| are)|show me|find|which is|which are) )?(?:the |my )?(biggest|largest|newest|latest|most recent|last) (${any(KINDS)})${IN}$`);
const FREE = /^(?:how much (?:free |disk |storage |hard drive )*(?:space|storage|room) (?:do i have|is|have i got|is there)(?: left| free| available| remaining)*(?: on (?:my|this|the) (?:computer|pc|mac|laptop|disk|drive|hard drive))?|how full is (?:my|the) (?:disk|drive|hard drive|computer|pc|mac))$/;
const OPEN = new RegExp(`^(?:open|show me|show|go to) (?:(?:my|the) (${any(FOLDERS)})(?: folder| directory)?|(${any(FOLDERS)}) (?:folder|directory))$`);

const place = (folder, computer) => (computer ? 'computer' : folder ? keyOf(FOLDERS, folder) : null);

// text -> { what: 'count' | 'size' | 'biggest' | 'newest' | 'free' | 'open', kind, folder } or null
export function parseLocalAsk(text, { lang = 'en' } = {}) {
  if (String(lang || 'en').toLowerCase().split('-')[0] !== 'en') return null;
  const t = String(text || '').toLowerCase().replace(/\u2019/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:hey|ok|okay|scorpion|please|now|and|so) )+/, '').replace(/^(?:can|could|would|will) you (?:please )?/, '').replace(/^(?:tell me|i want to know|do you know) /, '')
    .replace(/(?: (?:please|for me|right now|in total|total|altogether|now))+$/, '');
  if (!t) return null;
  let m = COUNT.exec(t);
  if (m) {
    const kind = keyOf(KINDS, m[1]);
    const folder = place(m[2], m[3]) || HOME_OF[kind];
    return folder ? { what: 'count', kind, folder } : null; // "how many files do I have": where? the model asks
  }
  for (const re of SIZE) if ((m = re.exec(t))) return m[2] ? { what: 'free' } : { what: 'size', kind: 'files', folder: place(m[1]) };
  if ((m = TOP.exec(t))) { const kind = keyOf(KINDS, m[2]); return kind === 'folders' ? null : { what: /^(?:big|larg)/.test(m[1]) ? 'biggest' : 'newest', kind, folder: place(m[3], m[4]) }; }
  if (FREE.test(t)) return { what: 'free' };
  if ((m = OPEN.exec(t))) return { what: 'open', folder: keyOf(FOLDERS, m[1] || m[2]) };
  return null;
}
