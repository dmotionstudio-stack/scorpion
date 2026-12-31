// Scorpion OS: which pages open in windows of their own. Home and the chat stay
// in the main window.
export const PAGE_TITLES = { settings: 'Settings', library: 'Library', apps: 'Apps', files: 'Files', security: 'Security tools', orb: 'Orb settings', sidemenu: 'Side menu options' };
const SETTINGS_VIEWS = ['models', 'docs', 'memory', 'agents', 'skills', 'personality', 'schedules', 'people', 'connections', 'settings'];
// The Orb's settings are a menu of their own, apart from the computer's Settings.
// ('orb' as a view is the Orb itself, in the main window.)
export const pageOf = (view, section) => {
  if (view === 'settings' && section === 'orb') return 'orb';
  if (SETTINGS_VIEWS.includes(view)) return 'settings';
  return view !== 'orb' && Object.hasOwn(PAGE_TITLES, view) ? view : null;
};
