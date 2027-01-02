// A folder window (folder.html): the parts with no page.

// Where each step of the path leads: Home › Documents › Work, or / › media › stick outside the home folder.
export function crumbsOf(dir, places = {}) {
  const { home = '', trash = '' } = places;
  if (dir && dir === trash) return [{ name: 'Recycle Bin', path: trash }];
  const inHome = home && (dir === home || dir.startsWith(`${home}/`));
  const root = inHome ? { name: 'Home', path: home } : { name: '/', path: '/' };
  let at = inHome ? home : '';
  const rest = dir.slice(inHome ? home.length : 0).split('/').filter(Boolean);
  return [root, ...rest.map((name) => ({ name, path: (at = `${at}/${name}`) }))];
}

export const titleOf = (dir, places) => crumbsOf(dir, places).at(-1)?.name || 'Files';
export const parentOf = (dir) => (dir === '/' || !dir ? '' : dir.slice(0, dir.lastIndexOf('/')) || '/');

// Folders first, then by name, date or size; hidden items only when asked; a search narrows the names.
export function shownItems(items, { sort = 'name', hidden = false, query = '' } = {}) {
  const q = String(query).trim().toLocaleLowerCase();
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  const order = { name: byName, date: (a, b) => (b.modified || 0) - (a.modified || 0) || byName(a, b), size: (a, b) => (b.size || 0) - (a.size || 0) || byName(a, b) };
  return items.filter((i) => (hidden || !i.hidden) && (!q || i.name.toLocaleLowerCase().includes(q)))
    .sort((a, b) => (Boolean(b.dir) - Boolean(a.dir)) || (order[sort] || byName)(a, b));
}

// What a click selects, as in Explorer: alone; Ctrl adds or takes away; Shift takes everything from the last one clicked.
export function clickSelect(paths, selected, anchor, path, { ctrl = false, shift = false } = {}) {
  if (shift && anchor && paths.includes(anchor)) {
    const [a, b] = [paths.indexOf(anchor), paths.indexOf(path)].sort((x, y) => x - y);
    return { selected: new Set([...(ctrl ? selected : []), ...paths.slice(a, b + 1)]), anchor };
  }
  if (ctrl) { const next = new Set(selected); if (!next.delete(path)) next.add(path); return { selected: next, anchor: path }; }
  return { selected: new Set([path]), anchor: path };
}

// Nothing is moved or copied into itself.
export const canDrop = (items, dir) => items.length > 0 && items.every((p) => p !== dir && !`${dir}/`.startsWith(`${p}/`) && parentOf(p) !== dir);
