// Scorpion's start menu (start.html): the parts with no page.
export const PINNED_SHOWN = 12;
export const RECENT_SHOWN = 4;

// Apps matching what was typed: names that start with it first, then a word
// that does, then anywhere in the name.
export function searchApps(apps, query) {
  const q = String(query || '').trim().toLocaleLowerCase();
  if (!q) return apps;
  const rank = (a) => {
    const n = String(a.name).toLocaleLowerCase();
    if (n.startsWith(q)) return 0;
    if (n.split(/[\s\-_.]+/).some((w) => w.startsWith(q))) return 1;
    return n.includes(q) ? 2 : 3;
  };
  return apps.map((a) => [rank(a), a]).filter(([r]) => r < 3).sort((a, b) => a[0] - b[0]).map(([, a]) => a);
}

// The ids last launched, newest first.
export function addRecent(list, id, max = 8) {
  return [String(id), ...(Array.isArray(list) ? list : []).filter((x) => x !== String(id))].slice(0, max);
}
