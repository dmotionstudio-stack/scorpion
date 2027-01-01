// The search box at the bottom centre of Scorpion OS's desktop (search.html): a click opens the start menu above it, ready to type.
// It gives way to the installer, and to a tail lying along the bottom (the start menu has the same search).
import { installerOpen, tailOptions } from './tail-core.js';

const api = window.scorpion;
let installing = false;
let covered = false;
const place = () => api.host?.({ type: 'search', visible: !installing && !covered });
document.querySelector('#search').addEventListener('click', () => api.host?.({ type: 'panel', name: 'start', corner: 'bottom-center', offset: 96 }));

function use(s) {
  if (!s) return;
  if (s.theme) document.documentElement.dataset.theme = s.theme;
  const tail = tailOptions(s.taskbar?.tail);
  covered = tail.shape === 'straight' && tail.corner.startsWith('bottom');
  place();
}
async function watchInstaller() {
  const list = await api.shellWindows().catch(() => null);
  if (!list || installerOpen(list) === installing) return;
  installing = !installing;
  place();
}
api.onSettingsChanged?.(use);
api.state?.().then((st) => use(st?.settings)).catch(place);
watchInstaller();
setInterval(watchInstaller, 3000);
