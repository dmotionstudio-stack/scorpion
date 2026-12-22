// Scorpion Voice runs a command on another computer you saved (Settings → Voice → Other computers), over SSH with your own keys.
// Nothing is stored but the name, address, user and port: no passwords (the keys and ssh-agent you already use do the signing in), and a computer
// that is not in the list is never reached. A host key it has not seen is refused (connect once yourself to trust it), never silently accepted.
import { spawn } from 'node:child_process';

const NAME = /^[\w][\w .-]{0,39}$/;
const HOST = /^(?!-)[A-Za-z0-9._:-]{1,253}$|^\[[0-9A-Fa-f:.]{2,45}\]$/;
const USER = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/;

// "Office PC = dana@192.168.1.20" or "nas = admin@nas.local:2222", one per line -> hosts. Lines that are not valid are skipped.
export function parseHosts(text) {
  const hosts = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = /^\s*(.+?)\s*=\s*(?:([^@\s]+)@)?(\[[^\]]+\]|[^:\s]+)(?::(\d{1,5}))?\s*$/.exec(raw);
    if (!m) continue;
    const h = cleanHost({ name: m[1], user: m[2] || '', host: m[3], port: m[4] ? Number(m[4]) : 22 });
    if (h && !hosts.some((x) => x.name.toLowerCase() === h.name.toLowerCase())) hosts.push(h);
  }
  return hosts.slice(0, 20);
}
export function cleanHost(h) {
  const name = String(h?.name || '').trim();
  const host = String(h?.host || '').trim();
  const user = String(h?.user || '').trim();
  const port = Number(h?.port || 22);
  if (!NAME.test(name) || !HOST.test(host) || (user && !USER.test(user)) || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { name, host, user, port };
}
export const cleanHosts = (list) => (Array.isArray(list) ? list.map(cleanHost).filter(Boolean).slice(0, 20) : []);
export const hostsText = (hosts) => cleanHosts(hosts).map((h) => `${h.name} = ${h.user ? `${h.user}@` : ''}${h.host}${h.port !== 22 ? `:${h.port}` : ''}`).join('\n');

// The saved computer a spoken name means: exact, then starts with, then contains.
export function findHost(hosts, query) {
  const list = cleanHosts(hosts);
  const t = String(query || '').trim().toLowerCase();
  if (!t) return list.length === 1 ? list[0] : null;
  return list.find((h) => h.name.toLowerCase() === t) || list.find((h) => h.name.toLowerCase().startsWith(t)) || list.find((h) => h.name.toLowerCase().includes(t)) || null;
}

// What could lose data, change who can get in, or switch the computer off: it needs its own clear yes.
const RISKY = /(^|[\s;&|(])(rm|rmdir|rd|del|erase|format|mkfs\S*|dd|shred|truncate|mv|kill|killall|pkill|taskkill|shutdown|reboot|poweroff|halt|init|systemctl|service|sudo|su|passwd|chmod|chown|userdel|usermod|useradd|net|reg|diskpart|bcdedit|sc|crontab|iptables|ufw|curl|wget|Remove-Item|Stop-Computer|Restart-Computer|Stop-Process|Set-ExecutionPolicy|Format-Volume|Clear-Disk)\b|>\s*[^\s&|]|\|\s*(ba|z)?sh\b/i;
export const remoteRisk = (command) => RISKY.test(String(command || ''));

// ssh itself (no shell): the address can never be taken for an option, and a computer that is not saved is refused.
export function runRemote(host, command, { timeout = 60000, signal } = {}) {
  const h = cleanHost(host);
  if (!h) return Promise.reject(new Error('That saved computer has an invalid address.'));
  const cmd = String(command || '').trim();
  if (!cmd || cmd.length > 4000) return Promise.reject(new Error('Give one command (4000 characters at most).'));
  const args = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=10', '-o', 'StrictHostKeyChecking=yes', '-p', String(h.port), '--', h.user ? `${h.user}@${h.host}` : h.host, cmd];
  return new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    const p = spawn('ssh', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], signal });
    const timer = setTimeout(() => { p.kill(); reject(new Error(`${h.name} did not finish within ${Math.round(timeout / 1000)} seconds.`)); }, timeout);
    p.stdout.on('data', (d) => { if (out.length < 40000) out += d; });
    p.stderr.on('data', (d) => { if (err.length < 8000) err += d; });
    p.on('error', (e) => { clearTimeout(timer); reject(new Error(e.code === 'ENOENT' ? 'The ssh program is not installed on this computer (Windows: Settings → Optional features → OpenSSH Client).' : e.message)); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 255 || (code !== 0 && /Host key verification failed|Permission denied|Could not resolve|Connection (refused|timed out)|No route to host/i.test(err))) {
        const why = /Host key verification failed/i.test(err) ? `${h.name} is not trusted yet: connect once yourself ("ssh ${h.user ? `${h.user}@` : ''}${h.host}") and accept its key.`
          : /Permission denied/i.test(err) ? `${h.name} refused the login: it needs your SSH key (no passwords are used).`
          : /Could not resolve/i.test(err) ? `I could not find ${h.name} (${h.host}) on the network.`
          : `I could not reach ${h.name}.`;
        reject(new Error(why));
        return;
      }
      const text = `${out.trim()}${err.trim() ? `\n[errors]\n${err.trim()}` : ''}`.trim();
      resolve({ code, output: text.length > 12000 ? `${text.slice(0, 12000)}\n…[cut]` : text });
    });
  });
}
