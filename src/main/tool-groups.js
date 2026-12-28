// Build on a small working memory. All of Scorpion's tools and instructions took about 8,400 tokens, more than the 8,192 of the default
// Context size once photos, music and faces are set up, so long tasks kept pushing out what the model had just learned. With little room,
// the everyday tools are offered as always, and every other one is reached through one tool, more_tools, whose description names them all.
// It never depends on the words or the language of the message, and the list stays the same for the whole chat (the model reads it once).
export const COMPACT_MAX_CONTEXT = 16384; // with more room than this the whole tool list fits comfortably

// Offered directly: what most Build tasks use at every step.
export const CORE_TOOLS = new Set(['list_files', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'move_file', 'move_files', 'run_command',
  'run_code', 'install_package', 'start_server', 'check_preview', 'read_document', 'read_spreadsheet', 'search_documents', 'open_path', 'open_app', 'calculator',
  'update_plan', 'use_skill', 'remember', 'forget', 'search_past_chats', 'use_internet', 'web_search', 'read_webpage']);

// A few words each; a tool without one here (an MCP server's, a new one) gets the start of its own description.
const HINTS = {
  ask_agent: 'give a subtask to a specialist', date_time: 'time anywhere, days between dates', convert_units: 'units',
  processes: 'see or end programs', startup_apps: 'starts with Windows', services: 'of Windows', scheduled_tasks: 'of Windows', restore_point: 'undo system changes', clipboard: 'copied text',
  command_session: 'long or interactive commands',
  system_control: 'volume, media, brightness, dark mode, screenshot, lock, sleep, restart, shut down', system_info: 'memory, disk, battery, network',
  find_apps: 'find a program', install_app: 'by the id find_apps gave', remove_app: 'uninstall a program',
  windows_settings: 'open a settings page', list_apps: 'installed apps', list_windows: 'open windows', switch_window: 'focus, minimize', close_app: 'close a window',
  copy_path: 'copy a file or folder', recycle_path: 'to the Recycle Bin', pc_cleaner: 'clean junk files', music_player: 'play, pause, next, shuffle',
  screen_read: 'what an app or the desktop shows', screen_click: 'click a control or words', screen_type: 'type into an app', screen_keys: 'press a shortcut',
  screen_mouse: 'scroll, drag, right-click', screen_place: 'move a window', remote_run: 'on a saved computer',
  standing_intent: 'act on a topic later', save_skill: 'make or improve a skill',
  scorpion_settings: "Scorpion's settings", change_setting: 'change one', scorpion_models: 'list or switch models',
  own_code: "change Scorpion's own code (call first)", restart_scorpion: 'after changing its code',
  mod_list: 'mods of Scorpion', mod_apply: 'add a mod', mod_rollback: 'undo a mod change', mod_enable: 'mod on or off',
  server_logs: 'output of a server', stop_server: 'stop a server', open_preview: 'show a local page',
  look_at_picture: 'understand a picture', make_speech_file: 'text to audio in the user\'s voice', run_decepticon: 'run the local Decepticon red-team agent', search_library: 'find photos, videos, music', library_tags: 'about a file', tag_media: 'what a file shows or plays',
  find_faces: 'who is in photos', analyze_faces: 'age, expression', compare_faces: 'same person?', group_photos_by_person: 'by person', photos_of_person: 'of one person',
  download_file: 'download from a link', download_model: 'a chat model', add_agent: 'add from a link',
};

export function isCompact({ mode, contextSize, agent = null, orb = false, tidy = null }) {
  return mode === 'build' && !orb && !tidy && Number(contextSize) > 0 && contextSize <= COMPACT_MAX_CONTEXT
    && (!agent || Boolean(agent.tools?.includes('*'))); // a specialist's own short list is offered whole
}

const props = (fn) => fn.params?.properties || {};
function hintFor(name, fn) {
  if (HINTS[name]) return HINTS[name];
  const text = String(fn.description || '').replace(/\s+/g, ' ').trim().split(/[.:;(]\s?/)[0];
  return text.length > 70 ? `${text.slice(0, 70).replace(/\s\S*$/, '')}…` : text;
}

// One tool's full description and arguments, given when a call to it is not right yet.
export function toolHelp(name, fn) {
  const names = Object.keys(props(fn));
  return `${name}: ${fn.description}\n${names.length ? `Arguments: ${JSON.stringify(props(fn))}\nCall more_tools again with tool "${name}" and every argument in args ("" for one that does not apply).` : 'It takes no arguments.'}`;
}

// The model's grammar makes sure of a direct tool's arguments; here they are checked, so a tool never runs with a missing or wrong one.
export function checkArgs(fn, given) {
  const args = {};
  const wrong = [];
  const known = props(fn);
  for (const [key, schema] of Object.entries(known)) {
    let v = given?.[key];
    if (v === undefined) { wrong.push(`"${key}" is missing`); continue; }
    const type = Array.isArray(schema.type) ? null : schema.type; // several types allowed: the tool sorts it out
    if (['number', 'integer'].includes(type) && typeof v === 'string') v = v.trim() === '' ? 0 : Number(v);
    if (type === 'boolean' && /^(true|false)$/i.test(v)) v = /^true$/i.test(v);
    if (type === 'string' && ['number', 'boolean'].includes(typeof v)) v = String(v);
    if (type === 'array' && typeof v === 'string') { try { const list = JSON.parse(v); if (Array.isArray(list)) v = list; } catch { /* one item */ } if (typeof v === 'string') v = v ? [v] : []; }
    const ok = schema.enum ? schema.enum.includes(v)
      : type === 'array' ? Array.isArray(v) && (schema.items?.type !== 'string' || v.every((x) => typeof x === 'string'))
      : type === 'object' ? Boolean(v) && typeof v === 'object' && !Array.isArray(v)
      : type === 'integer' ? Number.isInteger(v) : type === 'number' ? Number.isFinite(v)
      : ['string', 'boolean'].includes(type) ? typeof v === type : true;
    if (ok) args[key] = v; else wrong.push(schema.enum ? `"${key}" must be one of: ${schema.enum.join(', ')}` : `"${key}" must be ${type === 'array' ? 'a list' : `a ${type}`}`);
  }
  for (const key of Object.keys(given || {})) if (!(key in known)) wrong.push(`there is no argument "${key}"`);
  return { args, wrong };
}

/**
 * Splits the tools of a turn: { direct, more }. `more` is the more_tools function (null when everything is direct). A call through it
 * runs the tool's own handler, so permission questions, folder checks and what the chat shows are the same as for a direct call.
 */
export function groupTools(functions, { note = () => '' } = {}) {
  const direct = {};
  const rest = {};
  for (const [name, fn] of Object.entries(functions)) (CORE_TOOLS.has(name) ? direct : rest)[name] = fn;
  const names = Object.keys(rest);
  if (!names.length) return { direct, more: null };
  const index = names.map((n) => `${n}(${Object.keys(props(rest[n])).join(', ')}): ${hintFor(n, rest[n])}`).join('\n');
  const more = {
    description: `Runs one more tool, by name. Whenever a task, a skill or a message needs one of these, use it through more_tools: tool is its name, args holds every argument in its brackets ("" for one that does not apply). Not sure of the values: send args {} and it explains them.\n${index}`,
    params: { type: 'object', properties: { tool: { type: 'string' }, args: { type: 'object', additionalProperties: true } } },
    async handler({ tool, args } = {}) {
      const name = String(tool || '').trim().replace(/\(.*$/s, '');
      const answer = (text) => text + note({ tool: name, args }, text);
      if (!Object.hasOwn(rest, name)) {
        if (Object.hasOwn(direct, name)) return answer(`${name} is one of your own tools: call it directly, not through more_tools.`);
        return answer(`Error: there is no tool "${name}". The ones here: ${names.join(', ')}.`);
      }
      let given = args;
      if (typeof given === 'string') { try { given = JSON.parse(given || '{}'); } catch { given = {}; } }
      const checked = checkArgs(rest[name], given);
      if (!checked.wrong.length) return rest[name].handler(checked.args);
      const asked = !given || !Object.keys(given).length;
      return answer(`${asked ? '' : `Not run: ${checked.wrong.join('; ')}.\n`}${toolHelp(name, rest[name])}`);
    },
  };
  return { direct, more };
}
