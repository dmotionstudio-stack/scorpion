// Scorpion OS's Settings runs along a tail: these are its segments, which of
// General's tabs each one holds, and where they sit on the curve.

export const SPINE = [
  { id: 'network', label: 'Network and Wi-Fi', sections: ['network'] },
  { id: 'sound', label: 'Sound', sections: ['sound'] },
  { id: 'devices', label: 'Devices and Bluetooth', sections: ['devices'] },
  { id: 'printers', label: 'Printers & scanners', sections: ['printers'] },
  { id: 'look', label: 'Personalization', sections: ['look', 'desktop'] },
  { id: 'accounts', label: 'Accounts', sections: ['accounts'] },
  { id: 'power', label: 'Power and sleep', sections: ['power'] },
  { id: 'defaults', label: 'Default apps', sections: ['defaults'] },
  { id: 'language', label: 'Language and keyboard', sections: ['language'] },
  { id: 'storage', label: 'Storage', sections: ['storage', 'disks'] },
  { id: 'scorpion', label: 'Scorpion AI', sections: ['voice', 'orb', 'chat', 'privacy', 'engine'] },
  { id: 'system', label: 'System', sections: ['display', 'system', 'backup', 'security'] },
];

// The segment a page belongs to: General's tabs by name, every other settings page is Scorpion's.
export const spineOf = (view, section) => (view === 'settings' && SPINE.find((s) => s.sections.includes(section))?.id) || 'scorpion';

// The segments of the tail, top to bottom: each a circle on the curve, smaller towards the stinger.
export function spineLayout(count, height = 52) {
  const nodes = Array.from({ length: count }, (_, i) => {
    const t = count > 1 ? i / (count - 1) : 0;
    return { x: Math.round(58 - 38 * Math.sin(Math.PI * t * 0.85)), y: Math.round(26 + i * height), r: Math.round(19 - 7 * t) };
  });
  const last = nodes.at(-1) || { x: 58, y: 26 };
  const sting = { x: last.x + 30, y: last.y + 34 };
  const path = [...nodes, sting].map((n, i) => `${i ? 'L' : 'M'}${n.x} ${n.y}`).join(' ');
  return { nodes, sting, path, width: 170, height: sting.y + 24 };
}

export const SPINE_ICONS = {
  accounts: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0',
  power: 'M3 8h15v8H3zM21 11v2M6 11v2M9 11v2',
  defaults: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6',
  language: 'M3 7h18v11H3zM7 11h.01M11 11h.01M15 11h.01M8 15h8',
  storage: 'M4 6c0-4 16-4 16 0s-16 4-16 0zM4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
  backup: 'M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4M12 4v11M8 8l4-4 4 4',
  network: 'M2 9a15 15 0 0 1 20 0M5.5 13a10 10 0 0 1 13 0M9 17a5 5 0 0 1 6 0M12 20.5h.01',
  sound: 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  display: 'M3 5h18v11H3zM9 20h6M12 16v4',
  devices: 'M7 8l10 8-5 4V4l5 4-10 8',
  printers: 'M6 9V3h12v6M6 17H4v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5h-2M6 14h12v7H6z',
  look: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  scorpion: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z',
  system: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
};
