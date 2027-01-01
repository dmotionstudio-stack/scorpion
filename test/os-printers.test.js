import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePrinters, parseJobs, parseScanners, parseDeviceUris, deviceLabel, queueName, addPrinterArgs, scanArgs, SCAN_RESOLUTIONS, SCAN_FORMATS } from '../src/main/os-pages.js';
import { cleanPrefs, isPref } from '../src/main/os-prefs.js';
import { PAGES } from '../src/renderer/os-pages.js';

// Scorpion OS's native Printers & scanners page reads printers and jobs with CUPS (lpstat), adds driverless printers
// with lpadmin, and scans with SANE (scanimage) — all in os/config/packages.list. Printing and scanning can't run on
// the test box, so these cover the parsing of fake tool output and the building of the command arguments.
const LPSTAT_P = [
  'printer Office_LaserJet is idle.  enabled since Tue 01 Jan 2027 09:00:00 AM',
  '\tForm mounted:',
  '\tContent types: any',
  '\tDescription: HP LaserJet Pro',
  '\tLocation: Main office',
  '\tConnection: direct',
  'printer Photo now printing Photo-7.  enabled since Tue 01 Jan 2027 10:06:00 AM',
  '\tDescription: Canon TR8500',
  'printer Old_Inkjet disabled since Mon 31 Dec 2026 08:00:00 AM -',
  '\tReason: Paused',
].join('\n');

test('lpstat -p output becomes tidy printer records, with the default marked', () => {
  const out = parsePrinters(LPSTAT_P, 'Office_LaserJet');
  assert.equal(out.length, 3);
  const [a, b, c] = out;
  assert.deepEqual([a.name, a.label, a.state, a.default], ['Office_LaserJet', 'Office LaserJet', 'idle', true]);
  assert.deepEqual([a.info, a.location], ['HP LaserJet Pro', 'Main office']);
  assert.deepEqual([b.state, b.default, b.info], ['printing', false, 'Canon TR8500']);
  assert.equal(c.state, 'stopped', 'a disabled queue reads as stopped');
  assert.equal(parsePrinters(LPSTAT_P, null).some((p) => p.default), false, 'no default when lpstat -d names none');
});

test('lpstat -o output becomes a queue, with a cancellable job id', () => {
  const jobs = parseJobs(['Office_LaserJet-23      john            1024   Tue 01 Jan 2027 10:04:00 AM',
    'Photo-7                 jane            1258291   Tue 01 Jan 2027 10:06:00 AM', '', '  '].join('\n'));
  assert.equal(jobs.length, 2);
  assert.deepEqual([jobs[0].id, jobs[0].num, jobs[0].printer, jobs[0].printerLabel, jobs[0].user, jobs[0].size], ['Office_LaserJet-23', 23, 'Office_LaserJet', 'Office LaserJet', 'john', 1024]);
  assert.match(jobs[0].when, /10:04:00 AM/);
});

test('scanimage -L output becomes scanner records', () => {
  const list = parseScanners(["device `airscan:e0:Canon TR8500 series' is a eSCL Canon TR8500 series flatbed scanner",
    "device `escl:https://192.168.1.42:443/eSCL' is a eSCL network scanner", 'no devices found (ignored)'].join('\n'));
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'airscan:e0:Canon TR8500 series');
  assert.match(list[0].label, /Canon TR8500 series flatbed scanner/);
});

test('lpinfo -v keeps only driverless schemes and reads a name from each URI', () => {
  const found = parseDeviceUris([
    'network ipp://192.168.1.42:631/ipp/print',
    'network dnssd://Brother%20MFC-L2750DW._ipp._tcp.local/',
    'direct usb://HP/LaserJet%20Pro?serial=X123',
    'network lpd://192.168.1.9/queue',
    'network socket://192.168.1.9',
    'network beh',
    'network ipp://192.168.1.42:631/ipp/print',
  ].join('\n'));
  assert.deepEqual(found.map((d) => d.scheme), ['ipp', 'dnssd', 'usb'], 'lpd/socket/beh dropped, duplicate ipp dropped');
  assert.equal(found[0].label, '192.168.1.42', 'the host of an ipp address');
  assert.equal(found[1].label, 'Brother MFC-L2750DW', 'the dnssd service name, decoded and trimmed');
  assert.equal(found[2].label, 'HP LaserJet Pro', 'the usb make and model, decoded');
  assert.equal(deviceLabel('not a uri', 'ipp'), 'not a uri', 'a bad URI is safe');
});

test('a queue name is safe for CUPS, and the command arguments are right', () => {
  assert.equal(queueName('HP LaserJet Pro/M404'), 'HP_LaserJet_Pro_M404', 'spaces and / become _');
  assert.equal(queueName("Zoé's #1 Printer"), 'Zoe_s_1_Printer');
  assert.equal(queueName('   '), 'printer', 'an empty name falls back');
  assert.ok(queueName('a'.repeat(200)).length <= 60);
  assert.deepEqual(addPrinterArgs('Brother', 'ipp://192.168.1.42/ipp/print'), ['-p', 'Brother', '-E', '-v', 'ipp://192.168.1.42/ipp/print', '-m', 'everywhere']);
  assert.deepEqual(scanArgs({ device: 'airscan:e0', resolution: 300, format: 'pdf', outfile: '/home/me/Documents/Scans/Scan.pdf' }),
    ['-d', 'airscan:e0', '--resolution', '300', '--format', 'pdf', '-o', '/home/me/Documents/Scans/Scan.pdf']);
});

test('scan settings are checked and kept', () => {
  assert.ok(SCAN_RESOLUTIONS.includes(300) && SCAN_FORMATS.includes('pdf'));
  const ok = { resolution: 600, format: 'png' };
  assert.ok(isPref('scan', ok));
  assert.deepEqual(cleanPrefs({ scan: ok }).scan, ok);
  assert.deepEqual(cleanPrefs({ scan: { bad: 1 } }).scan, { resolution: 300, format: 'pdf' }, 'a bad value falls back to the default');
  for (const bad of [null, {}, { resolution: 200, format: 'pdf' }, { resolution: 300, format: 'tiff' }, { resolution: '300', format: 'pdf' }]) assert.equal(isPref('scan', bad), false);
});

test('the page draws printers, the queue and scanning, safely', () => {
  const page = {
    printers: parsePrinters(LPSTAT_P, 'Office_LaserJet'),
    jobs: parseJobs('Office_LaserJet-23  john  1024  Tue 01 Jan 2027 10:04:00 AM'),
    scan: { resolution: 300, format: 'pdf' },
    foundPrinters: [{ uri: 'ipp://h/ipp/print', scheme: 'ipp', label: '<img src=x onerror=alert(1)>' }],
    foundScanners: [{ id: 'airscan:e0', label: 'Canon TR8500' }],
  };
  const html = PAGES.printers(page);
  assert.ok(!html.includes('<img src=x'), 'an attacker-named printer is escaped');
  assert.ok(!/undefined|NaN|\[object/.test(html));
  assert.equal((html.match(/<div/g) || []).length, (html.match(/<\/div>/g) || []).length, 'balanced');
  for (const act of ['find', 'add', 'default', 'test', 'remove', 'cancel', 'scanFind', 'scan', 'resolution', 'format']) assert.match(html, new RegExp(`data-do="${act}"`), `${act} control drawn`);
  assert.match(html, /300 dpi/, 'a readable resolution option');
  assert.doesNotMatch(html, /data-do="default"[^>]*Office_LaserJet/, 'the default printer offers no set-as-default for itself');
});

test('empty printers and queue still draw a Find button and a quiet queue', () => {
  const html = PAGES.printers({ printers: [], jobs: [], scan: { resolution: 150, format: 'jpeg' }, foundPrinters: null, foundScanners: null });
  assert.match(html, /No printers yet/);
  assert.match(html, /Nothing is waiting to print/);
  assert.match(html, /data-do="find"/);
  assert.match(html, /data-do="scanFind"/);
  assert.ok(!/undefined|NaN|\[object/.test(html));
});
