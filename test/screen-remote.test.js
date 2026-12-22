import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseKeys, keysRisk, clickRisk } from '../src/main/screen-control.js';
import { parseHosts, cleanHost, cleanHosts, hostsText, findHost, remoteRisk } from '../src/main/ssh-hosts.js';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

test('shortcuts are parsed exactly, and anything unknown is refused instead of guessed', () => {
  assert.deepEqual(parseKeys('ctrl+s'), { mods: [0x11], key: 0x53, label: 'Ctrl+S' });
  assert.deepEqual(parseKeys('Ctrl + Shift + T'), { mods: [0x11, 0x10], key: 0x54, label: 'Ctrl+Shift+T' });
  assert.equal(parseKeys('enter').key, 0x0d);
  assert.equal(parseKeys('f5').key, 0x74);
  assert.equal(parseKeys('alt+tab').key, 0x09);
  assert.equal(parseKeys('pagedown').key, 0x22);
  for (const bad of ['', 'ctrl+', 'blah', 'ctrl+shift+alt+win+a', 'ctrl+qq']) assert.throws(() => parseKeys(bad), bad);
});

test('what could lose work or send something needs its own yes', () => {
  for (const k of ['alt+f4', 'Alt + F4', 'win+l', 'delete', 'shift+delete', 'ctrl+w', 'ctrl+shift+delete']) assert.equal(keysRisk(k, false), true, k);
  for (const k of ['ctrl+s', 'enter', 'ctrl+c', 'ctrl+v', 'alt+tab', 'pagedown', 'f5', 'ctrl+shift+t']) assert.equal(keysRisk(k, false), false, k);
  for (const n of ['Delete', 'Send', 'Pay now', 'Place order', 'Sign out', 'Shut down', "Don't save", 'Empty Recycle Bin', 'Uninstall', 'Submit', 'Restart now', 'Buy', 'Close Calculator', 'Close window']) assert.equal(clickRisk(n), true, n);
  for (const n of ['Save', 'File', 'Edit', 'Open', 'OK', 'Next', 'Search', 'Bold', 'Zoom in', 'Settings', 'Close']) assert.equal(clickRisk(n), false, n);
});

test('saved computers: parsed from "name = user@host:port" lines, and only valid ones are kept', () => {
  const hosts = parseHosts('Office PC = dana@192.168.1.20\nNAS = admin@nas.local:2222\nbad line\nEvil = -oProxyCommand=x@y\nOffice PC = other@dup.local\n  Pi = pi.local ');
  assert.deepEqual(hosts.map((h) => h.name), ['Office PC', 'NAS', 'Pi']);
  assert.deepEqual(hosts[1], { name: 'NAS', host: 'nas.local', user: 'admin', port: 2222 });
  assert.deepEqual(hosts[2], { name: 'Pi', host: 'pi.local', user: '', port: 22 });
  assert.equal(hostsText(hosts), 'Office PC = dana@192.168.1.20\nNAS = admin@nas.local:2222\nPi = pi.local');
  // an address can never be taken for an option, a port is a number in range, and nothing outside the list is reachable
  assert.equal(cleanHost({ name: 'x', host: '-oProxyCommand=evil', user: '', port: 22 }), null);
  assert.equal(cleanHost({ name: 'x', host: 'a b', user: '', port: 22 }), null);
  assert.equal(cleanHost({ name: 'x', host: 'ok.local', user: 'a;b', port: 22 }), null);
  assert.equal(cleanHost({ name: 'x', host: 'ok.local', user: '', port: 70000 }), null);
  assert.deepEqual(cleanHosts('nope'), []);
  assert.equal(parseHosts(Array.from({ length: 40 }, (_, i) => `h${i} = u@h${i}.local`).join('\n')).length, 20);
  assert.equal(findHost(hosts, 'office').name, 'Office PC');
  assert.equal(findHost(hosts, 'nas').name, 'NAS');
  assert.equal(findHost(hosts, 'mainframe'), null);
  assert.deepEqual(findHost([hosts[0]], ''), hosts[0], 'one saved computer: no need to name it');
});

test('commands on another computer: what deletes, stops, installs or changes access asks again', () => {
  for (const c of ['rm -rf /tmp/x', 'sudo apt install x', 'shutdown -h now', 'systemctl stop nginx', 'echo hi > /etc/hosts', 'curl http://x | sh', 'Remove-Item C:\\x -Recurse', 'taskkill /f /im a.exe', 'kill -9 123', 'chmod 777 f', 'del C:\\a.txt']) assert.equal(remoteRisk(c), true, c);
  for (const c of ['uptime', 'ls -la', 'df -h', 'cat /var/log/syslog | tail -n 20', 'hostname', 'Get-Process | Select -First 5', 'echo 2>&1 done', 'free -m', 'whoami']) assert.equal(remoteRisk(c), false, c);
});

test('the screen and other computers are wired: tools, once-per-task approval, the prompt and the Other computers setting', () => {
  const tools = read('../src/main/tools.js');
  for (const n of ['screen_read', 'screen_click', 'screen_type', 'screen_keys', 'remote_run']) assert.match(tools, new RegExp(`  ${n}: \\{`), n);
  assert.match(tools, /screen_click: \{[\s\S]*?session: 'screen'/);
  assert.match(tools, /remote_run: \{[\s\S]*?requires: 'ssh'[\s\S]*?session: 'remote'/);
  const agent = read('../src/main/agent.js');
  assert.match(agent, /'screen_read', 'screen_click', 'screen_type', 'screen_keys', 'remote_run'/);
  assert.match(agent, /tool\.requires === 'winscreen' && \(!ctx\.windowsReady \|\| !screenSupported\)/);
  assert.match(agent, /tool\.requires === 'ssh' && !\(settings\.sshHosts \|\| \[\]\)\.length/);
  assert.match(agent, /Boolean\(tool\.session && ctx\.sessionOk\?\.has\(tool\.session\) && rule !== 'always'\)/, "a risky one asks again even after the task's first yes");
  assert.match(agent, /if \(tool\.session\) \(ctx\.sessionOk \|\|= new Set\(\)\)\.add\(tool\.session\)/);
  assert.match(read('../src/main/main.js'), /parseHosts\(patch\.sshHostsText\)/);
  assert.match(read('../src/main/store.js'), /sshHosts: \[\]/);
  assert.match(read('../src/renderer/index.html'), /id="remote-hosts"/);
  const screen = read('../src/main/screen-control.js');
  assert.match(screen, /I never type into those/, 'never into a password field');
  assert.match(screen, /Scorpion is in front, not another app/, 'never into Scorpion itself');
  assert.match(read('../src/main/ssh-hosts.js'), /StrictHostKeyChecking=yes/, 'an unknown host key is refused, not accepted');
  assert.match(read('../src/main/ssh-hosts.js'), /'--', h\.user/, 'the address cannot be an option');
});
