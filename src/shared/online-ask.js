// Scorpion Voice with the Online switch off: does this request itself ask for the internet ("research why honey never spoils", "what's the
// weather", "open youtube.com")? Then that is the permission, for this task: it searches at once, without asking "may I use the internet?".
// Anything else still asks when the model wants the web. Downloads, typing into websites and buying keep their own questions either way.
const NO = /\b(?:offline|(?:without|no|not|don'?t|do not|never) (?:\w+ ){0,3}(?:online|internet|web|google|search(?:ing)?|look(?:ing)? (?:it |that )?up)|sans (?:l')?internet|hors ligne|sin internet|sem internet|ohne internet|senza internet|san ent[eè]n[eè]t)\b/i;
// Said outright.
const OUTRIGHT = [
  /\b(?:on|from|in|over|through|using|use|via|search|browse|check) the (?:internet|web|net)\b/i,
  /\b(?:online|web ?search|internet search|web ?sites?|web ?pages?|wikipedia|duckduckgo)\b/i,
  /\bgoogle (?!chrome|drive|docs|sheets|calendar|earth)\w+/i, /\bbrowse (?:to|for)\b/i,
  /\b(?:https?:\/\/|www\.)\S+/i, /\b[a-z0-9-]+(?:\.| dot )(?:com|org|net|io|gov|edu|co|tv|info)\b/i,
  /\b(?:sur|dans) (?:internet|le web)\b|\ben ligne\b/i, /\ben (?:internet|la web|l[ií]nea)\b/i, /\bna (?:internet|web)\b/i, /\bim (?:internet|netz|web)\b/i, /\bsu internet\b/i, /\bsou ent[eè]n[eè]t\b|\ban liy\b/i,
];
// What only the internet has, or a word for looking something up.
const NEEDS = [
  /\bresearch(?:es|ing)?\b/i, /\blook (?:\w+ ){0,6}up\b/i, /^(?:(?:hey|ok|okay|please|scorpion|can you|could you|go|and) )*search\b/i, /\bsearch (?:for|about)\b/i,
  /\b(?:weather|forecast|news|headlines|exchange rate|stock price|share price|flights?|showtimes)\b/i,
  /\b(?:price|cost) of\b/i, /\b(?:latest|current|today'?s|live) (?:\w+ ){0,3}(?:price|score|scores|results|version|release|rate|standings)\b/i,
  /\b(?:recherches?|cherche[rz]?|m[ée]t[ée]o|actualit[ée]s)\b/i, /\b(?:investiga[r]?|busca[r]?|noticias|pron[oó]stico|el tiempo en)\b/i, /\b(?:pesquisa[r]?|procura[r]?|not[ií]cias|previs[aã]o)\b/i,
  /\b(?:recherchier\w*|suche|wetter|nachrichten)\b/i, /\b(?:ricerca|cerca|notizie|meteo)\b/i, /\b(?:rech[eè]ch|ch[eè]che|meteyo|nouv[eè]l)\b/i,
  /研究|调查|搜索|查一下|天气|新闻|調べ|検索|天気|ニュース|검색|날씨|뉴스|조사|погод|новост|найди|поищи|исследуй|ابحث|بحث|الطقس|أخبار|मौसम|खोज|समाचार/,
];
// About this computer: looking in your own files is not the internet.
const LOCAL = /\b(?:my|this|the|mes?|mon|ma|mis?|meus?|minhas?|meine?[mnrs]?|mie[i]?) (?:\w+ ){0,2}(?:files?|folders?|documents?|downloads?|desktop|pictures?|photos?|videos?|music|computer|pc|mac|laptop|notes?|fichiers?|dossiers?|archivos?|carpetas?|arquivos?|pastas?|dateien|ordner)\b/i;

export function asksOnline(text) {
  const t = String(text || '').replace(/\u2019/g, "'").replace(/\s+/g, ' ').trim();
  if (!t || NO.test(t)) return false;
  if (OUTRIGHT.some((re) => re.test(t))) return true;
  return !LOCAL.test(t) && NEEDS.some((re) => re.test(t));
}
