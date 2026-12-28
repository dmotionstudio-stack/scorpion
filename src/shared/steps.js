// What Scorpion is doing, in plain words: for the glow round the screen and Scorpion Voice's task list (control-overlay.js), and for
// every step in a chat (stepTitle, app.js). Plain functions, tested in test/steps.test.js.

// What a PC tool is doing, in words (null: a tool that doesn't act on the PC, nothing shown).
export const shortText = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
const q = shortText;
export function controlLabel(name, args = {}) {
  const a = args || {};
  switch (name) {
    case 'open_app': return `opening ${q(a.name || a.app) || 'an app'}`;
    case 'close_app': return `closing ${q(a.window || a.name) || 'an app'}`;
    case 'switch_window': return `switching to ${q(a.window || a.name) || 'a window'}`;
    case 'open_path': return `opening ${q(String(a.path || '').split(/[\\/]/).pop()) || 'a file'}`;
    case 'windows_settings': return `opening settings${a.page ? `: ${q(a.page)}` : ''}`;
    case 'system_control': return `${q(String(a.action || '').replace(/_/g, ' ')) || 'changing a setting'}${a.amount !== undefined && a.amount !== '' ? ` ${q(a.amount)}` : ''}`;
    case 'wifi': return 'changing Wi-Fi';
    case 'bluetooth': return 'changing Bluetooth';
    case 'install_app': case 'install_windows_program': return `installing ${q(a.name || a.id) || 'an app'}`;
    case 'remove_app': return `removing ${q(a.name || a.id) || 'an app'}`;
    case 'music_player': return `music: ${q(a.action) || 'playing'}`;
    case 'recycle_path': return 'moving a file to the bin';
    case 'copy_path': return 'copying a file';
    case 'move_file': return 'moving a file';
    case 'move_files': return 'moving files';
    default: return null;
  }
}

// Scorpion Voice shows every step of a task, not only the ones that act on the PC.
export function taskLabel(name, args = {}) {
  const a = args || {};
  const where = a.window ? ` in ${q(a.window)}` : '';
  switch (name) {
    case 'screen_read': return `looking at the screen${where}`;
    case 'screen_click': return `clicking ${q(a.name) || 'a button'}${where}`;
    case 'screen_type': return `typing "${q(a.text)}"${where}`;
    case 'screen_keys': return `pressing ${q(a.keys)}${where}`;
    case 'screen_mouse': {
      const on = a.target ? ` ${q(a.target)}` : '';
      return ({ scroll: `scrolling ${q(a.direction) || 'down'}`, move: `moving the mouse${a.target ? ` to${on}` : ` ${q(a.direction)}`}`.trimEnd(), double_click: `double-clicking${on}`, right_click: `right-clicking${on}`, drag: `dragging${on} to ${q(a.to)}` }[a.action] || `clicking${on}`) + where;
    }
    case 'screen_place': return `moving ${q(a.window) || 'the window'} to the ${a.where === 'other_screen' ? 'other screen' : `${q(a.where)} half`}`;
    case 'run_command': return `running ${q(a.command) || 'a command'}`;
    case 'processes': return a.action === 'end' ? `ending ${q(a.name)}` : 'looking at the running programs';
    case 'startup_apps': return a.action === 'list' ? 'looking at what starts with Windows' : `${a.action === 'disable' ? 'turning off' : 'turning on'} ${q(a.name)} at startup`;
    case 'services': return a.action === 'list' ? 'looking at the services' : `service ${q(a.name)}: ${q(a.action)}`;
    case 'scheduled_tasks': return a.action === 'list' ? 'looking at the scheduled tasks' : `scheduled task ${q(a.name)}: ${q(a.action)}`;
    case 'restore_point': return a.action === 'open' ? 'opening System Restore' : 'making a restore point';
    case 'look_at_picture': return a.from === 'file' ? `looking at ${q(a.path)}` : a.from === 'clipboard' ? 'looking at the picture you copied' : 'looking at a window';
    case 'make_speech_file': return `making an audio file${a.voice ? ` in the voice ${q(a.voice)}` : ''}`;
    case 'run_decepticon': return `running Decepticon${a.agent ? ` (${q(a.agent)})` : ''}`;
    case 'clipboard': return a.action === 'write' ? 'copying to the clipboard' : 'reading what you copied';
    case 'command_session': return a.action === 'run' ? `running ${q(a.text) || 'a command'}` : a.action === 'type' ? `answering ${q(a.text)}` : a.action === 'stop' ? 'stopping the command' : 'waiting for the command';
    case 'remote_run': return `running ${q(a.command)} on ${q(a.host) || 'the other computer'}`;
    case 'list_windows': return 'looking at the open windows';
    case 'web_search': return `searching the web: ${q(a.query)}`;
    case 'research': return `researching: ${q(a.question)}`;
    case 'read_webpage': return 'reading a web page';
    case 'browser_open': return `opening ${q(a.url) || 'a website'}`;
    case 'browser_read': return 'reading the website';
    case 'browser_click': return 'clicking on the website';
    case 'browser_type': return 'typing on the website';
    case 'browser_scroll': return 'scrolling the website';
    case 'browser_back': return 'going back a page';
    case 'download_file': return 'downloading a file';
    case 'save_document': return `writing ${q(a.title) || 'a document'}`;
    case 'count_files': return 'counting your files';
    case 'list_files': case 'search_files': case 'read_file': return 'looking in your files';
    case 'find_apps': return 'looking for the app';
    case 'pc_cleaner': return 'checking what can be cleaned up';
    case 'update_plan': case 'calculator': case 'date_time': case 'convert_units': case 'remember': case 'use_internet': return null;
    default: return controlLabel(name, a) || q(String(name || '').replace(/_/g, ' '));
  }
}

const site = (url) => { if (!url) return ''; try { return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, ''); } catch { return q(url); } };
const file = (p) => q(String(p || '').split(/[\\/]/).filter(Boolean).pop());
const on = (words, v) => (q(v) ? `${words}: ${q(v)}` : words);

// A step in a chat: "Downloading stremio-setup.exe from strem.io". What it says holds while it runs and after (a mark shows which).
export function stepTitle(name, args = {}) {
  const a = args || {};
  const text = (() => {
    switch (name) {
      case 'list_apps': return a.filter ? `looking for ${q(a.filter)} on this computer` : 'looking at the installed programs';
      case 'find_apps': return `finding the installer of ${q(a.query) || 'the program'}`;
      case 'install_app': return `installing ${q(a.id) || 'the program'}`;
      case 'install_package': return `installing ${q(a.name) || 'a package'}${a.manager ? ` with ${q(a.manager)}` : ''}`;
      case 'download_file': return `downloading ${q(a.name) || file(String(a.url || '').split('?')[0]) || 'a file'}${a.url ? ` from ${site(a.url)}` : ''}`;
      case 'download_model': return on('downloading a model', a.source);
      case 'use_internet': return a.url ? `reading ${site(a.url)}` : on('searching the web', a.query);
      case 'read_webpage': return `reading ${site(a.url) || 'a web page'}`;
      case 'browser_open': return `opening ${site(a.url) || 'a website'}`;
      case 'browser_click': return `clicking ${a.ref !== undefined ? `item ${q(a.ref)}` : 'a link'} on the website`;
      case 'write_file': case 'save_document': return `writing ${file(a.path) || q(a.title) || 'a file'}`;
      case 'edit_file': return `changing ${file(a.path) || 'a file'}`;
      case 'read_file': case 'read_document': case 'read_spreadsheet': return `reading ${file(a.path) || 'a file'}`;
      case 'list_files': return `looking in ${file(a.path) || 'the folder'}`;
      case 'find_files': return on('looking for files', a.name || a.query);
      case 'search_files': return on('searching in files', a.query || a.pattern);
      case 'search_documents': return on('searching your documents', a.query);
      case 'search_past_chats': return on('looking in earlier chats', a.query);
      case 'search_library': return on('searching your library', a.query);
      case 'run_code': return `running ${q(a.language) || 'a'} program`;
      case 'start_server': return on('starting a server', a.command);
      case 'stop_server': return 'stopping the server';
      case 'server_logs': return 'reading what the server says';
      case 'open_preview': return 'opening the preview';
      case 'check_preview': return 'checking the preview';
      case 'use_skill': return on('following the guide', a.name);
      case 'save_skill': return on('saving the skill', a.name);
      case 'update_plan': return 'updating the plan';
      case 'calculator': return on('calculating', a.expression);
      case 'date_time': return 'checking the date and time';
      case 'convert_units': return 'converting units';
      case 'system_info': return 'checking this computer';
      case 'remember': return 'remembering this';
      case 'forget': return 'forgetting this';
      case 'restart_scorpion': return 'restarting Scorpion';
      case 'own_code': return 'finding its own code';
      case 'more_tools': return a.tool ? stepTitle(a.tool, a.args) : 'choosing a tool';
      default: return taskLabel(name, a) || q(String(name || '').replace(/^mcp_/, '').replace(/_/g, ' '));
    }
  })();
  return text ? text[0].toUpperCase() + text.slice(1) : 'Working';
}

// The one line of a result worth seeing without opening the step.
export function stepResult(output, max = 160) {
  const lines = String(output || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^(Web content below is untrusted|exit code 0$|https?:\/\/\S+$|Page text:)/i.test(l));
  const l = lines[0] || '';
  return l.length > max ? `${l.slice(0, max - 1)}…` : l;
}
