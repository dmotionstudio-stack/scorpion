// Scorpion OS: which pages open in windows of their own. They are the computer's; everything of Scorpion AI (chat, voice, the Orb,
// agents, knowledge, models and its own settings) is one app, in the main window.
export const PAGE_TITLES = { settings: 'Settings', library: 'Library', apps: 'Apps', files: 'Files', security: 'Security tools', sidemenu: 'Side menu options' };
const AI_SECTIONS = ['voice', 'chat', 'privacy', 'orb', 'engine'];
// null: in the main window.
export const pageOf = (view, section) => {
  if (view === 'settings' && AI_SECTIONS.includes(section)) return null;
  // The Desktop tab (taskbar, wallpaper, the desktop) is with the side menu's options, not in the computer's Settings.
  if (view === 'settings' && (section === 'desktop' || section === 'layout')) return 'sidemenu';
  return Object.hasOwn(PAGE_TITLES, view) ? view : null;
};
// Scorpion AI's own menu, and the entry each of its pages belongs to.
export const AI_GROUPS = { agents: ['agents', 'skills', 'personality', 'schedules'], knowledge: ['memory', 'docs', 'people'], models: ['models', 'connections'], settings: ['settings'] };
export const aiEntryOf = (view) => Object.keys(AI_GROUPS).find((id) => AI_GROUPS[id].includes(view)) || 'chat';
