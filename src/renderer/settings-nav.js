// Settings has many pages. The tab bar shows a few groups; a group with more
// than one page shows its pages in a second row. Every page keeps its own view
// id, so everything that opens "settings", "skills", "schedules"... still works.

export const SETTINGS_GROUPS = [
  { id: 'general', label: 'General', views: [['settings', 'General']] },
  { id: 'models', label: 'Models', views: [['models', 'Models'], ['connections', 'Connections']] },
  { id: 'agents', label: 'Agents', views: [['agents', 'Agents'], ['skills', 'Skills'], ['personality', 'Personality'], ['schedules', 'Schedules']] },
  { id: 'knowledge', label: 'Knowledge', views: [['memory', 'Memory'], ['docs', 'Documents'], ['people', 'People']] },
];

export const groupOf = (view) => SETTINGS_GROUPS.find((g) => g.views.some(([v]) => v === view)) || null;

// General has many fields, so it has tabs of its own in the second row (like the
// groups above). Each field in the page says which tab it belongs to (data-sec).
export const GENERAL_SECTIONS = [['look', 'Look'], ['desktop', 'Desktop'], ['orb', 'Orb'], ['privacy', 'Privacy'], ['chat', 'Chat'], ['voice', 'Voice and hands'], ['system', 'System'], ['security', 'Security tools']];

// Scorpion OS adds the computer's own settings (os-settings.js), shown before these.
export const OS_SECTIONS = [['network', 'Network'], ['sound', 'Sound'], ['display', 'Display'], ['devices', 'Devices'], ['printers', 'Printers & scanners'],
  ['accounts', 'Accounts'], ['power', 'Power'], ['defaults', 'Default apps'], ['language', 'Language'], ['storage', 'Storage'], ['disks', 'Disks'], ['backup', 'Backup']];
// And how the model runs is Scorpion AI's there, not the computer's: these fields leave System for a tab of their own.
export const ENGINE_FIELDS = ['gpu-layers', 'ctx-size', 'parallel-chats', 'idle-unload', 'mods-field'];

// Scorpion Voice (the lite build) only talks and runs commands: its Settings are the orb, the voice, privacy, the system and the
// model, with no agents, skills, schedules, memory, documents, people, connections, desktop, look or chat pages.
export const LITE_VIEWS = new Set(['settings', 'models']); // Scorpion Voice picks a fast model itself (Automatic), and the Models page lets you choose another
export const LITE_SECTIONS = new Set(['voice', 'system']);
export const groupsFor = (lite) => (lite
  ? SETTINGS_GROUPS.map((g) => ({ ...g, views: g.views.filter(([v]) => LITE_VIEWS.has(v)) })).filter((g) => g.views.length)
  : SETTINGS_GROUPS);
// The Security tools section (Decepticon) ships only in a local build (see
// src/main/sectools.js); released builds have no backend for it, so it is dropped.
export const sectionsFor = (lite, sectools, os = false) => [...(os ? OS_SECTIONS : []), ...(lite
  ? GENERAL_SECTIONS.filter(([id]) => LITE_SECTIONS.has(id)).map(([id, label]) => [id, id === 'voice' ? 'Voice' : label])
  : GENERAL_SECTIONS.filter(([id]) => id !== 'security' || sectools === true)), ...(os && !lite ? [['engine', 'Engine']] : [])];
