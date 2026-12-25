// "Sort the files in this folder": a job for a few file tools. Scorpion's whole tool list and instructions fill most of a small working
// memory (about 7,000 of 8,192 tokens), which leaves a small model no room for the file list, let alone for remembering what it has
// moved. So a message that is clearly about tidying files gets only the file tools and the steps of the organize-folder skill.
// Anything less clear, or that asks for more than tidying, keeps every tool.
import { getSkill, listSkills } from './skills.js';

export const TIDY_TOOLS = new Set(['list_files', 'find_files', 'read_file', 'read_document', 'move_file', 'move_files', 'open_path']);
export const TIDY_MAX_CONTEXT = 16384; // with more room than this the whole tool list fits comfortably

// English, French, Spanish and Haitian Creole, like the other word lists in agent.js.
const VERB = /\b(sort|organi[sz]e|tidy|arrange|declutter|clean up|trier?|trie[rz]?|range[rz]?|classe[rz]?|ordena[r]?|organiza[r]?|clasifica[r]?|ranje|òganize|klase)(?![\p{L}])/iu;
const FILES = /(?<![\p{L}])(files?|folders?|downloads|desktop|fichiers?|dossiers?|téléchargements|bureau|archivos?|carpetas?|descargas|escritorio|fichye|dosye|katab)(?![\p{L}])/iu;
const MORE = /\b(code|function|class(es)?|component|refactor|script|program|app|website|web|page|html|css|js|json|python|project|repo|git|spreadsheet|rows?|columns?|csv|lines?|alphabetical|write|report|summar\w*|email|zip|compress|convert|download (it|them|a|the)|delete|remove|duplicates?|faces?|person|people|who is|every (day|week|month)|then|also|computer|pc)\b/i;

export function isTidyRequest(text) {
  const t = String(text || '').trim();
  return t.length > 0 && t.length <= 300 && VERB.test(t) && FILES.test(t) && !MORE.test(t);
}

// The steps to follow, or null when this chat should keep every tool: another mode, a specialist agent, a skill the person switched
// off or wrote themselves (theirs may use any tool), or a model with plenty of room.
export function tidyGuide({ text, mode, agent, contextSize }) {
  if (mode !== 'build' || (contextSize || 0) > TIDY_MAX_CONTEXT || !isTidyRequest(text)) return null;
  if (agent && !agent.tools?.includes('*')) return null;
  const skill = listSkills().find((s) => s.name === 'organize-folder');
  return skill?.enabled && skill.source === 'bundled' ? getSkill('organize-folder').body : null;
}
