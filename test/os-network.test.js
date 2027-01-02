import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConnections, connKind, wifiConnections, vpnConnections, parseIpConfig, parseActiveIp,
  validIp4, validIp6, ipArgs, parseProxyEnv, proxyEnvText } from '../src/main/linux-control.js';
import { PAGES } from '../src/renderer/os-pages.js';

// Scorpion OS's native Network page reads and sets the network with nmcli (the old hand-off to
// nm-connection-editor is gone). These cover the parsers and argument builders; the live paths
// (a real VPN or hotspot) need hardware and are noted in the PR.

test('nmcli connection list becomes tidy records, sorted by kind', () => {
  const out = [
    'Hphones:1111:802-11-wireless:wlan0:yes:yes',
    'Caf\\:e:2222:802-11-wireless::no:no', // an escaped colon in the name
    'Wired connection 1:3333:802-3-ethernet:eth0:yes:yes',
    'Work VPN:4444:vpn::no:no',
    'wg0:5555:wireguard::no:yes',
    'lo:6666:loopback:lo:yes:yes',
    ':::::', // no uuid: dropped
  ].join('\n');
  const conns = parseConnections(out);
  assert.equal(conns.length, 6);
  assert.deepEqual([conns[1].name, conns[1].active, conns[1].autoconnect], ['Caf:e', false, false], 'the escaped colon is kept, yes/no read');
  assert.equal(conns[0].device, 'wlan0');
  assert.equal(conns[3].device, null, 'an inactive VPN has no device');
  assert.deepEqual([connKind('802-11-wireless'), connKind('802-3-ethernet'), connKind('vpn'), connKind('wireguard'), connKind('loopback')], ['wifi', 'wired', 'vpn', 'vpn', 'other']);
  assert.deepEqual(wifiConnections(conns).map((c) => c.name), ['Hphones', 'Caf:e']);
  assert.deepEqual(vpnConnections(conns).map((c) => [c.name, c.vtype]), [['Work VPN', 'VPN'], ['wg0', 'WireGuard']]);
});

test('the saved IP setup and the address in use are read', () => {
  const cfg = parseIpConfig([
    'ipv4.method:manual', 'ipv4.addresses:192.168.1.5/24', 'ipv4.gateway:192.168.1.1', 'ipv4.dns:1.1.1.1,8.8.8.8',
    'ipv6.method:auto', 'ipv6.addresses:', 'ipv6.gateway:--', 'ipv6.dns:',
  ].join('\n'));
  assert.deepEqual([cfg.method4, cfg.address4, cfg.prefix4, cfg.gateway4, cfg.dns4], ['manual', '192.168.1.5', '24', '192.168.1.1', '1.1.1.1, 8.8.8.8']);
  assert.deepEqual([cfg.method6, cfg.address6, cfg.gateway6], ['auto', '', ''], 'the -- gateway becomes empty');
  const run = parseActiveIp(['IP4.ADDRESS[1]:192.168.1.5/24', 'IP4.GATEWAY:192.168.1.1', 'IP4.DNS[1]:1.1.1.1', 'IP4.DNS[2]:8.8.8.8'].join('\n'));
  assert.deepEqual([run.ip, run.gateway, run.dns], ['192.168.1.5', '192.168.1.1', '1.1.1.1, 8.8.8.8']);
  assert.deepEqual(parseActiveIp(''), { ip: '', gateway: '', dns: '' });
});

test('IP addresses are checked, and the modify arguments are built', () => {
  assert.ok(validIp4('192.168.1.5') && !validIp4('192.168.1.299') && !validIp4('1.2.3') && !validIp4('x'));
  assert.ok(validIp6('fe80::1') && validIp6('2001:db8::dead') && !validIp6('192.168.1.5') && !validIp6('fe80:::1'));
  assert.deepEqual(ipArgs(4, { method: 'auto' }), ['ipv4.method', 'auto', 'ipv4.addresses', '', 'ipv4.gateway', '', 'ipv4.dns', '']);
  assert.deepEqual(ipArgs(6, { method: 'disabled' }), ['ipv6.method', 'disabled', 'ipv6.addresses', '', 'ipv6.gateway', '', 'ipv6.dns', '']);
  assert.deepEqual(ipArgs(4, { method: 'manual', address: '192.168.1.5', prefix: 24, gateway: '192.168.1.1', dns: '1.1.1.1, 8.8.8.8' }),
    ['ipv4.method', 'manual', 'ipv4.addresses', '192.168.1.5/24', 'ipv4.gateway', '192.168.1.1', 'ipv4.dns', '1.1.1.1 8.8.8.8']);
  // Nothing invalid reaches nmcli.
  assert.throws(() => ipArgs(4, { method: 'manual', address: 'nope', prefix: 24 }), /valid IP/);
  assert.throws(() => ipArgs(4, { method: 'manual', address: '192.168.1.5', prefix: 40 }), /prefix/);
  assert.throws(() => ipArgs(4, { method: 'manual', address: '192.168.1.5', prefix: 24, dns: '1.1.1.1, bad' }), /DNS/);
});

test('the proxy is written to and read from the environment file', () => {
  const text = proxyEnvText({ mode: 'manual', host: 'proxy.example.com', port: 8080, ignore: 'localhost, 127.0.0.1' });
  assert.match(text, /^http_proxy=http:\/\/proxy\.example\.com:8080$/m);
  assert.match(text, /^https_proxy=http:\/\/proxy\.example\.com:8080$/m);
  assert.match(text, /^no_proxy=localhost, 127\.0\.0\.1$/m);
  assert.deepEqual(parseProxyEnv(text), { mode: 'manual', host: 'proxy.example.com', port: 8080, ignore: 'localhost, 127.0.0.1' });
  assert.equal(proxyEnvText({ mode: 'none' }), '', 'none clears the file');
  assert.equal(proxyEnvText({ mode: 'manual', host: '' }), '', 'a manual proxy with no host writes nothing');
  assert.equal(proxyEnvText({ mode: 'manual', host: 'bad host' }), '', 'a host with a space is refused');
  assert.equal(parseProxyEnv('').mode, 'none');
});

const STATE = (over = {}) => ({
  wifi: { adapter: true, on: true, networks: [
    { ssid: 'Hphones', signal: 80, secure: true, connected: true },
    { ssid: 'Café Libre', signal: 40, secure: true, connected: false },
    { ssid: 'Open Net', signal: 55, secure: false, connected: false }], connected: 'Hphones', known: ['Hphones'] },
  active: { uuid: 'u1', name: 'Hphones', kind: 'wifi', ip: '192.168.1.34', gateway: '192.168.1.1', dns: '1.1.1.1' },
  ip: { method4: 'auto', address4: '', prefix4: '', gateway4: '', dns4: '', method6: 'auto', address6: '', prefix6: '', gateway6: '', dns6: '' },
  saved: [{ uuid: 'u1', name: 'Hphones', kind: 'wifi', autoconnect: true, active: true }, { uuid: 'u2', name: 'Café Libre', kind: 'wifi', autoconnect: false, active: false }],
  vpn: [{ uuid: 'v1', name: 'Work VPN', vtype: 'VPN', active: false }],
  hotspot: { on: false, ssid: 'scorpion' }, proxy: { mode: 'none', host: '', port: 0, ignore: '' }, trying: null,
  ...over,
});

test('the Network page draws every card, with every name made safe', () => {
  const bad = '<img src=x onerror=alert(1)>';
  const html = PAGES.network(STATE({
    wifi: { adapter: true, on: true, networks: [{ ssid: bad, signal: 60, secure: true, connected: false }], connected: null, known: [] },
    saved: [{ uuid: 'u1', name: bad, kind: 'wired', autoconnect: true, active: true }],
    vpn: [{ uuid: 'v1', name: bad, vtype: bad, active: true }],
    hotspot: { on: true, ssid: bad }, proxy: { mode: 'manual', host: bad, port: 3128, ignore: '' },
  }), { form: '' });
  assert.ok(!html.includes('<img src=x'), 'every name escaped');
  assert.ok(!/undefined|NaN|\[object/.test(html));
  assert.equal((html.match(/<div/g) || []).length, (html.match(/<\/div>/g) || []).length, 'balanced');
  for (const act of ['wifi', 'rescan', 'forget', 'autoconnect', 'vpnImport', 'vpnDisconnect', 'ip6', 'hotspot', 'proxy']) assert.match(html, new RegExp(`data-do="${act}"`), act);
  assert.match(html, /data-show="ip4"/, 'automatic IPv4 offers a fixed-address form');
  assert.match(html, /Disconnect/, 'an active VPN can be disconnected');
  assert.match(html, /data-do="hotspot"/, 'a running hotspot has an off switch');
});

test('Wi-Fi: known and open networks join directly, a secured one asks for a password', () => {
  const html = PAGES.network(STATE(), { form: '' });
  assert.match(html, /data-do="wifiDisconnect"/, 'the connected network can be disconnected');
  assert.match(html, /data-do="wifiConnect"[^>]*Open Net|Open Net[\s\S]*?data-do="wifiConnect"/);
  // The secured, unknown network reveals a password form instead of joining at once.
  assert.match(html, /data-show="join:Café Libre"/);
  assert.doesNotMatch(html, /name="password"/, 'no form is open yet');
  const open = PAGES.network(STATE(), { form: 'join:Café Libre' });
  assert.match(open, /data-form="wifiConnect"[\s\S]*name="ssid" value="Café Libre"[\s\S]*type="password"/);
});

test('manual IP is a form, and a change being tried shows keep or go back', () => {
  const auto = PAGES.network(STATE(), { form: '' });
  assert.match(auto, />Automatic</);
  assert.doesNotMatch(auto, /name="address"/, 'automatic shows no address form');
  assert.match(auto, /data-show="ip4"[^>]*>Set a fixed address</);
  const editing = PAGES.network(STATE({ ip: { method4: 'manual', address4: '10.0.0.2', prefix4: '24', gateway4: '10.0.0.1', dns4: '1.1.1.1', method6: 'disabled', address6: '', prefix6: '', gateway6: '', dns6: '' } }), { form: 'ip4' });
  assert.match(editing, /data-form="ip4"[\s\S]*value="10.0.0.2"[\s\S]*value="24"/);
  assert.match(editing, />10.0.0.2\/24</, 'the fixed address is shown');
  assert.match(editing, /data-do="ip4"[^>]*method&quot;:&quot;auto/, 'manual offers a way back to automatic');
  assert.match(editing, /data-do="ip6"[^>]*method&quot;:&quot;auto[\s\S]*Turn on|Turn on[\s\S]*data-do="ip6"/, 'a disabled IPv6 can be turned on');
  const trying = PAGES.network(STATE({ trying: 14200 }), { form: '' });
  assert.match(trying, /Keep these network settings\?[\s\S]*data-left>15<[\s\S]*data-do="keep"[\s\S]*data-do="undo"/);
  assert.doesNotMatch(auto, /data-do="keep"/, 'no keep/undo when nothing is being tried');
});

test('no Wi-Fi adapter, and a hidden network form', () => {
  const none = PAGES.network(STATE({ wifi: { adapter: false, on: false, networks: null, connected: null, known: [] } }), { form: '' });
  assert.match(none, /no Wi-Fi/);
  assert.doesNotMatch(none, /data-do="wifi"/, 'no on/off switch without an adapter');
  const hidden = PAGES.network(STATE(), { form: 'hidden' });
  assert.match(hidden, /data-form="hiddenJoin"[\s\S]*name="ssid"/);
});
