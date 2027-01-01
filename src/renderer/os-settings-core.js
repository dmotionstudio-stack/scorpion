// Scorpion OS's Settings runs along a tail: these are its segments, which of
// General's tabs each one holds, and where they sit on the curve.

export const SPINE = [
  { id: 'network', label: 'Network and Wi-Fi', sections: ['network'] },
  { id: 'sound', label: 'Sound', sections: ['sound'] },
  { id: 'display', label: 'Display', sections: ['display'] },
  { id: 'devices', label: 'Devices and Bluetooth', sections: ['devices'] },
  { id: 'look', label: 'Personalization', sections: ['look', 'desktop'] },
  { id: 'scorpion', label: 'Scorpion AI', sections: ['voice', 'orb', 'chat', 'privacy', 'engine'] },
  { id: 'system', label: 'System', sections: ['system', 'security'] },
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
  network: 'M2 9a15 15 0 0 1 20 0M5.5 13a10 10 0 0 1 13 0M9 17a5 5 0 0 1 6 0M12 20.5h.01',
  sound: 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  display: 'M3 5h18v11H3zM9 20h6M12 16v4',
  devices: 'M7 8l10 8-5 4V4l5 4-10 8',
  look: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  scorpion: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z',
  system: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1',
};
