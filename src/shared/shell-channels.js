// What Scorpion's shell pages (the edge rail,
// notifications, the on-screen display) may use: each method of their
// window.scorpion with its IPC channel, and the events they receive. The
// Electron preload (preload.cjs) and the native shell host's bridge
// (shell-bridge.js, over shell-api.js) both expose exactly these, so the same
// pages run in either.
export const SHELL_CALLS = {
  state: 'app:state',
  shellPinned: 'shell:pinned',
  shellWindows: 'shell:windows',
  shellWindow: 'shell:window',
  shellTray: 'shell:tray',
  shellDrives: 'shell:drives',
  shellLaunch: 'shell:launch',
  shellVolume: 'shell:volume',
  shellMenu: 'shell:menu',
  shellGlance: 'shell:glance',
  shellPalette: 'shell:palette',
  shellQuick: 'shell:quick',
  shellInstall: 'shell:install',
  notifications: 'shell:notifications',
  notificationAct: 'shell:notificationAct',
  listSchedules: 'schedules:list', // what's coming, on the Today panel
  shellShow: 'shell:show',
  desktopItems: 'desktop:items',
  filesOpen: 'files:open',
  filesRename: 'files:rename',
  desktopBackground: 'desktop:background',
  shellRailSize: 'shell:railSize',
  // The tail's start menu.
  shellApps: 'shell:apps',
  shellAppIcons: 'shell:appIcons',
  shellRecent: 'shell:recent',
  shellDashboard: 'shell:dashboard',
  filesFind: 'files:find',
  intentRun: 'intent:run',
  shellPin: 'shell:pin',
  shellPower: 'shell:power',
  shellAsk: 'shell:ask', // the Scorpion AI bar (search.html): a quick question answered by the local model
  shellSetRecent: 'shell:setRecent', // the start menu: show or hide the Recent apps section
};
export const SHELL_EVENTS = {
  onSettingsChanged: 'settings:changed',
  onPerfChanged: 'perf:changed',
  onNotify: 'shell:notify',
  onNotificationsChanged: 'shell:notifications',
  onOsd: 'shell:osd',
  onRail: 'shell:rail',
  onFilesChanged: 'files:changed',
  onDrivesChanged: 'shell:drives',
  onVoiceState: 'shell:voice',
  onShellStart: 'shell:start',
  onShellBehind: 'shell:behind',
};
// Only these may come in from outside Electron (the shell host).
export const SHELL_CHANNELS = new Set([...Object.values(SHELL_CALLS), 'shell:menuPick', 'shell:hostReady', 'shell:notifyIn', 'shell:notifyClosed']);
export const SHELL_EVENT_CHANNELS = new Set(Object.values(SHELL_EVENTS));
