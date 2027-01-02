// Scorpion OS's Settings: how Accounts, Power and sleep, Default apps, Language and keyboard, and Storage look. What they do is in
// src/main/os-pages.js. Each page draws its whole state; a control says its action and value in data-do and data-value (JSON).
import { batteryLine, bars } from './quick-core.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const sizeText = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : n > 0 ? 'less than 1 MB' : '0 MB');
export const waitText = (s) => (!s ? 'Never' : s < 3600 ? `${s / 60} minute${s === 60 ? '' : 's'}` : `${s / 3600} hour${s === 3600 ? '' : 's'}`);

const card = (...rows) => { const inside = rows.filter(Boolean).join(''); return inside ? `<div class="os-card">${inside}</div>` : ''; };
const row = (label, sub, control = '') => `<div class="os-row"><span><b>${label}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</span>${control}</div>`;
const data = (act, value) => `data-do="${act}" data-value="${esc(JSON.stringify(value ?? {}))}"`;
const button = (label, act, value, kind = '') => `<button type="button" class="btn small ${kind}" ${data(act, value)}>${label}</button>`;
const toggle = (label, on, act, value) => `<button type="button" class="os-switch" role="switch" aria-checked="${on === true}" aria-label="${label}" ${data(act, { ...value, on: on !== true })}></button>`;
// A list: what was picked goes into the value under `as`.
const select = (label, options, now, act, as, value) => `<select class="text-input os-select" aria-label="${label}" data-as="${as}" ${data(act, value)}>${options.map(([v, l]) => `<option value="${esc(JSON.stringify(v))}"${v === now ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const group = (...x) => `<span class="row wrap">${x.join('')}</span>`;
const field = (label, name, type = 'text', more = '') => `<label>${label}<input class="text-input" name="${name}" type="${type}" ${more}></label>`;
const form = (act, fields, ok) => `<form class="os-form" data-form="${act}">${fields}<span class="row"><button class="btn small primary">${ok}</button><button type="button" class="btn small" data-show="">Cancel</button></span></form>`;
const NEW_PASSWORD = 'autocomplete="new-password" minlength="4" required';

const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
const WAITS = [60, 300, 600, 900, 1800, 3600, 7200, 0].map((s) => [s, waitText(s)]);

export const PAGES = {
  // The native Network page: Wi-Fi (join/scan kept, plus hidden networks), the active
  // connection, manual IPv4/IPv6 with the try/keep/undo safety, saved networks, VPNs,
  // a hotspot and a system proxy. Everything a control does goes to NETWORK_ACTIONS.
  network({ wifi, active, ip, saved, vpn, hotspot, proxy, trying }, ui) {
    const bar = (sig) => `<span style="display:inline-flex;gap:2px;align-items:flex-end;height:12px;vertical-align:middle;margin-right:8px">${[1, 2, 3, 4].map((i) => `<i style="width:3px;height:${i * 3}px;background:var(${i <= bars(sig) ? '--accent' : '--border'})"></i>`).join('')}</span>`;
    const ask = typeof trying === 'number'
      ? card(row('Keep these network settings?', `They go back by themselves in <span data-left>${Math.ceil(trying / 1000)}</span> seconds`, group(button('Keep', 'keep', {}, 'primary'), button('Go back', 'undo'))))
      : '';

    const nets = wifi.networks || [];
    const netRow = (n) => {
      const sub = `${n.secure ? 'secured' : 'open'}${n.connected ? ' \u00b7 connected' : ''}`;
      const ctrl = n.connected ? button('Disconnect', 'wifiDisconnect')
        : (!n.secure || wifi.known.includes(n.ssid)) ? button('Join', 'wifiConnect', { ssid: n.ssid })
          : `<button type="button" class="btn small" data-show="join:${esc(n.ssid)}">Join</button>`;
      return row(`${bar(n.signal)}${esc(n.ssid)}`, sub, ctrl)
        + (ui.form === `join:${n.ssid}` ? form('wifiConnect', `<input type="hidden" name="ssid" value="${esc(n.ssid)}">${field('Password', 'password', 'password', 'autocomplete="off" required')}`, 'Join') : '');
    };
    const wifiCard = wifi.adapter ? card(
      `<div class="os-row"><span><b>Wi-Fi</b><span class="muted small">${wifi.on ? (wifi.connected ? `Connected to ${esc(wifi.connected)}` : 'On') : 'Off'}</span></span>${toggle('Wi-Fi', wifi.on, 'wifi', {})}</div>`,
      wifi.on && (wifi.networks === null ? row('Looking for networks\u2026', '') : nets.length ? nets.map(netRow).join('') : row('No networks in range', '')),
      wifi.on && row('Join a hidden network', "For a network that doesn't show its name", '<button type="button" class="btn small" data-show="hidden">Join\u2026</button>'),
      wifi.on && ui.form === 'hidden' && form('hiddenJoin', `${field('Network name', 'ssid', 'text', 'required')}${field('Password', 'password', 'password', 'autocomplete="off"')}`, 'Join'),
      wifi.on && row('Search for networks again', '', button('Search again', 'rescan')),
    ) : '<p class="muted small">This computer has no Wi-Fi.</p>';

    const activeCard = active ? card(
      row('This connection', '', `<span class="muted small">${esc(active.name)} \u00b7 ${active.kind === 'wired' ? 'Cable' : 'Wi-Fi'}</span>`),
      active.ip && row('IP address', '', `<span class="muted small">${esc(active.ip)}</span>`),
      active.gateway && row('Gateway', '', `<span class="muted small">${esc(active.gateway)}</span>`),
      active.dns && row('DNS', '', `<span class="muted small">${esc(active.dns)}</span>`),
    ) : '';

    const ipFamily = (label, fam, m, address, prefix, gateway, dns) => {
      const act = fam === 6 ? 'ip6' : 'ip4';
      const manual = m === 'manual';
      const disabled = m === 'disabled';
      const text = disabled ? 'Off' : manual ? esc(`${address}/${prefix}`) : 'Automatic';
      const controls = group(
        manual || disabled ? button('Use automatic', act, { uuid: active.uuid, method: 'auto' }) : '',
        disabled ? '' : `<button type="button" class="btn small" data-show="${act}">${manual ? 'Edit' : 'Set a fixed address'}</button>`,
        fam === 6 && !disabled ? button('Turn off', act, { uuid: active.uuid, method: 'disabled' }) : '',
        fam === 6 && disabled ? button('Turn on', act, { uuid: active.uuid, method: 'auto' }) : '');
      const fields = `<input type="hidden" name="uuid" value="${esc(active.uuid)}"><input type="hidden" name="method" value="manual">`
        + field('IP address', 'address', 'text', `value="${esc(address)}" placeholder="192.168.1.34" required`)
        + field('Prefix length', 'prefix', 'text', `value="${esc(prefix)}" placeholder="24" inputmode="numeric" required`)
        + field('Gateway (optional)', 'gateway', 'text', `value="${esc(gateway)}" placeholder="192.168.1.1"`)
        + field('DNS servers (optional)', 'dns', 'text', `value="${esc(dns)}" placeholder="1.1.1.1, 8.8.8.8"`);
      return row(label, text, controls) + (ui.form === act ? form(act, fields, 'Save') : '');
    };
    const ipCard = active && ip ? card(
      ipFamily('IPv4', 4, ip.method4, ip.address4, ip.prefix4, ip.gateway4, ip.dns4),
      ipFamily('IPv6', 6, ip.method6, ip.address6, ip.prefix6, ip.gateway6, ip.dns6),
    ) : '';

    const savedCard = saved.length ? card(
      '<div class="os-row"><span><b>Saved networks</b><span class="muted small">Connect automatically when in range</span></span></div>',
      ...saved.map((c) => row(esc(c.name), c.kind === 'wired' ? 'Cable' : 'Wi-Fi',
        group(toggle(`Connect to ${esc(c.name)} automatically`, c.autoconnect, 'autoconnect', { uuid: c.uuid }), button('Forget', 'forget', { uuid: c.uuid })))),
    ) : '';

    const vpnCard = card(
      `<div class="os-row"><span><b>VPN</b><span class="muted small">Connect through a private network</span></span>${button('Import a VPN\u2026', 'vpnImport')}</div>`,
      ...vpn.map((v) => row(esc(v.name), `${esc(v.vtype)}${v.active ? ' \u00b7 connected' : ''}`, v.active ? button('Disconnect', 'vpnDisconnect', { uuid: v.uuid }) : button('Connect', 'vpnConnect', { uuid: v.uuid }))),
      vpn.length ? '' : '<p class="muted small" style="padding:8px 0;margin:0">No VPN yet. Import an OpenVPN (.ovpn) or WireGuard (.conf) file.</p>',
    );

    const hotspotCard = wifi.adapter ? card(
      `<div class="os-row"><span><b>Hotspot</b><span class="muted small">${hotspot.on ? `On \u00b7 ${esc(hotspot.ssid)}` : "Share this computer's connection over Wi-Fi"}</span></span>${hotspot.on ? toggle('Hotspot', true, 'hotspot', { on: false }) : '<button type="button" class="btn small" data-show="hotspot">Set up\u2026</button>'}</div>`,
      !hotspot.on && ui.form === 'hotspot' && form('hotspot', `${field('Network name', 'ssid', 'text', `value="${esc(hotspot.ssid)}" required`)}${field('Password (at least 8 characters)', 'password', 'password', 'minlength="8" autocomplete="off" required')}`, 'Turn on'),
    ) : '';

    const manualProxy = proxy.mode === 'manual';
    const proxyCard = card(
      row('Proxy', manualProxy ? esc(`${proxy.host}:${proxy.port}`) : 'For all apps on this computer',
        group(manualProxy ? button('Turn off', 'proxy', { mode: 'none' }) : '', `<button type="button" class="btn small" data-show="proxy">${manualProxy ? 'Edit' : 'Set a proxy'}</button>`)),
      ui.form === 'proxy' && form('proxy', '<input type="hidden" name="mode" value="manual">'
        + field('Proxy address', 'host', 'text', `value="${esc(proxy.host)}" placeholder="proxy.example.com" required`)
        + field('Port', 'port', 'text', `value="${esc(proxy.port || '')}" placeholder="8080" inputmode="numeric"`)
        + field('Ignore these hosts (optional)', 'ignore', 'text', `value="${esc(proxy.ignore)}" placeholder="localhost, 127.0.0.1"`), 'Save'),
    );

    return ask + wifiCard + activeCard + ipCard + savedCard + vpnCard + hotspotCard + proxyCard;
  },

  accounts({ me, others, guest, autologin, lockAfterSleep, encrypted, live }, ui) {
    const fixed = live ? '' : null; // running from the stick: nothing here would be kept
    return (live ? '<p class="muted">Scorpion OS is running from the USB stick. Install it to have accounts of your own.</p>' : '')
      + card(`<div class="os-row"><span class="os-me"><span class="os-face">${me.picture ? `<img src="${esc(me.picture)}" alt="">` : PERSON}</span><span><b>${esc(me.full)}</b><span class="muted small">${me.admin ? 'Administrator' : 'Standard account'} · kept on this computer only</span></span></span>${group(button('Change picture', 'picture'), fixed ?? '<button type="button" class="btn small" data-show="name">Change name</button>')}</div>`,
        ui.form === 'name' && form('name', field('Your name', 'full', 'text', `value="${esc(me.full)}" maxlength="60" required`), 'Save'))
      + card(row('Password', 'Asked at the lock screen and for changes to the computer', fixed ?? '<button type="button" class="btn small" data-show="password">Change</button>'),
        ui.form === 'password' && form('password', `${field('Current password', 'current', 'password', 'autocomplete="current-password" required')}${field('New password', 'next', 'password', NEW_PASSWORD)}${field('New password again', 'again', 'password', NEW_PASSWORD)}${encrypted ? '<p class="muted small">The password that unlocks the disk when the computer starts stays as it is.</p>' : ''}`, 'Change password'),
        row('Sign in automatically', 'No password when the computer starts', fixed ?? toggle('Sign in automatically', autologin, 'autologin')),
        row('Ask for the password after sleep', '', toggle('Ask for the password after sleep', lockAfterSleep, 'lockAfterSleep')))
      + card(row('Other people', 'Each has their own files, apps and desktop', fixed ?? '<button type="button" class="btn small primary" data-show="add">Add a person</button>'),
        ui.form === 'add' && form('add', `${field('Their name', 'full', 'text', 'maxlength="60" required')}${field('Password', 'password', 'password', NEW_PASSWORD)}${field('Password again', 'again', 'password', NEW_PASSWORD)}<label class="check"><input type="checkbox" name="isAdmin"> Administrator: may install apps and change this computer</label>`, 'Add'),
        ...others.map((p) => row(esc(p.full), p.admin ? 'Administrator' : 'Standard account', fixed ?? `<button type="button" class="btn small" ${data('remove', { name: p.name })} data-confirm="${esc(`Remove ${p.full} from this computer? They can't sign in any more. Their files are kept, for administrators only.`)}">Remove</button>`)),
        row('Guest', 'No password. Everything is erased when they sign out', fixed ?? toggle('Guest', guest, 'guest')));
  },

  power({ battery, lid, prefs: p }) {
    const line = batteryLine(battery);
    const pref = (label, key, options, sub = '') => row(label, sub, select(label, options, p[key], 'pref', 'value', { key }));
    const waits = (key) => (WAITS.some(([s]) => s === p[key]) ? WAITS : [[p[key], waitText(p[key])], ...WAITS]);
    return card(line && row('Battery', esc(`${line.pct} · ${line.detail}`)),
      battery?.profile && row('Power mode', '', group(...[['power-saver', 'Saver'], ['balanced', 'Balanced'], ['performance', 'Fast']].map(([v, l]) => `<button type="button" class="btn small${battery.profile === v ? ' primary' : ''}" data-profile="${v}" aria-pressed="${battery.profile === v}">${l}</button>`))),
      line && battery?.profile && row('Saver below 20%', 'Back to your own mode when plugged in', `<button type="button" class="os-switch" role="switch" aria-checked="${p.saverLow}" aria-label="Saver below 20%" ${data('pref', { key: 'saverLow', value: !p.saverLow })}></button>`))
      + card(pref('Lock the screen after', 'lock', waits('lock')), pref('Turn the screen off after', 'screen', waits('screen')),
        line && pref('Sleep on battery after', 'sleepBattery', waits('sleepBattery')), pref(line ? 'Sleep when plugged in after' : 'Sleep after', 'sleepAc', waits('sleepAc'), 'Try sleep once from the power menu first: some computers do not wake well'))
      + card(lid && pref('When I close the lid', 'lid', [['sleep', 'Sleep'], ['lock', 'Lock only'], ['shutdown', 'Shut down'], ['nothing', 'Do nothing']]),
        pref('When I press the power button', 'powerKey', [['ask', 'Ask me'], ['sleep', 'Sleep'], ['shutdown', 'Shut down'], ['nothing', 'Do nothing']], p.powerKey === 'ask' ? 'While the screen is locked, it shuts down without asking' : p.powerKey === 'sleep' ? 'Works while the screen is unlocked' : ''));
  },

  defaults({ kinds, found }) {
    const pick = (label, r, act, value) => (r.apps.length ? select(label, [...(r.now ? [] : [[null, 'Choose an app']]), ...r.apps.map((a) => [a.id, a.name])], r.now, act, 'app', value) : '<span class="muted small">No app for this yet</span>');
    return card(...kinds.map((k) => row(esc(k.label), '', pick(esc(k.label), k, 'kind', { kind: k.id }))))
      + card(row('By file type', 'For one ending, such as .png or .mp4', '<form class="row" data-form="ending"><input class="text-input os-short" name="ending" placeholder=".png" aria-label="File ending" maxlength="20" required><button class="btn small">Choose</button></form>'),
        found && row(esc(found.ending), esc(found.type), pick(esc(found.ending), found, 'endingApp', { ending: found.ending })),
        row('Back to the originals', 'The apps each kind of file opened with at first', `<button type="button" class="btn small" ${data('reset')} data-confirm="Open every kind of file with its original app again?">Reset</button>`));
  },

  language({ languages, language, region, regions, example, keyboards, all, repeat, numlock }) {
    const name = (id) => all.find(([k]) => k === id)?.[1] || id;
    return card(row('Language', "For your apps. Scorpion's own menus are in English for now", select('Language', languages, language, 'language', 'locale')),
      row('Region', 'Dates, times, numbers and money', select('Region', regions, region, 'region', 'locale')), row('Example', esc(example)))
      + card(row('Keyboards', keyboards.length > 1 ? 'Win + Space changes between them' : 'With two or more, Win + Space changes between them', keyboards.length < 4 ? select('Add a keyboard', [[null, 'Add a keyboard'], ...all.filter(([k]) => !keyboards.includes(k))], null, 'keyboards', 'add', { list: keyboards }) : ''),
        ...keyboards.map((k, i) => row(esc(name(k)), i ? '' : 'Used first', keyboards.length < 2 ? '' : group(i ? button('Use first', 'keyboards', { list: [k, ...keyboards.filter((x) => x !== k)] }) : '', button('Remove', 'keyboards', { list: keyboards.filter((x) => x !== k) })))))
      + card(row('Key repeat speed', 'While a key is held down', `<input type="range" min="10" max="60" value="${Number(repeat)}" aria-label="Key repeat speed" data-as="level" ${data('repeat')}>`),
        row('Num Lock on at start', '', toggle('Num Lock on at start', numlock, 'numlock')),
        row('Try it here', '', '<input class="text-input" placeholder="Type something" aria-label="Try the keyboard" data-keep>'));
  },

  display({ brightness, outputs, canScreens, trying, nightlight, main: mainName }) {
    const ask = trying === null || trying === undefined ? '' : card(row('Keep this screen setting?', `It goes back by itself in <span data-left>${Math.ceil(trying / 1000)}</span> seconds`, group(button('Keep', 'keep', {}, 'primary'), button('Go back', 'undo'))));
    const SC = [[1, '100%'], [1.25, '125%'], [1.5, '150%'], [1.75, '175%'], [2, '200%'], [2.5, '250%']];
    const TR = [['normal', 'Landscape'], ['90', 'Portrait (turned left)'], ['270', 'Portrait (turned right)'], ['180', 'Upside down']];
    const bright = (brightness?.level === null || brightness?.level === undefined) ? '' :
      card(row('Brightness', `${brightness.level}%`, `<input type="range" min="0" max="100" value="${Number(brightness.level)}" aria-label="Brightness" data-as="level" ${data('brightness')}>`));
    const screens = (outputs || []).map((o) => {
      const modes = o.modes.map((m) => [`${m.w}x${m.h}@${m.refresh}`, `${m.w} \u00d7 ${m.h} \u00b7 ${Math.round(m.refresh)} Hz`]);
      const head = `<div class="os-row"><span><b>${esc(o.label)}</b><span class="muted small">${esc(o.name)}${o.on ? '' : ' \u00b7 off'}</span></span>${outputs.length > 1 ? toggle('Use this screen', o.on, 'screen', { name: o.name }) : ''}</div>`;
      const body = o.on ? row('Resolution', '', select('Resolution', modes, `${o.w}x${o.h}@${o.refresh}`, 'mode', 'res', { name: o.name }))
        + row('Size', 'Make everything on this screen bigger or smaller', select('Size', SC, Number(o.scale), 'scale', 'scale', { name: o.name }))
        + row('Orientation', '', select('Orientation', TR, o.transform, 'rotate', 'transform', { name: o.name })) : '';
      return card(head + body);
    }).join('');
    const n = nightlight || {};
    const times = (list) => list.map((h) => [h, `${Number(h.slice(0, 2)) % 12 || 12}:${h.slice(3)} ${Number(h.slice(0, 2)) < 12 ? 'AM' : 'PM'}`]);
    const nightBody = n.on ? row('Warmth', '', `<span style="display:flex;align-items:center;gap:8px;flex:1;max-width:340px"><span class="muted small">Cooler</span><input type="range" min="0" max="100" value="${Number(n.warmth) || 0}" aria-label="Warmth" data-as="warmth" ${data('nightlight')}><span class="muted small">Warmer</span></span>`)
      + row('Schedule', '', select('Schedule', [['always', 'Always on'], ['custom', 'In the evening']], n.schedule, 'nightlight', 'schedule', {}))
      + (n.schedule === 'custom' ? row('From', 'Evening, then morning', group(select('From', times(['17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00']), n.from, 'nightlight', 'from', {}), select('Until', times(['05:00', '06:00', '07:00', '08:00', '09:00', '10:00']), n.to, 'nightlight', 'to', {}))) : '') : '';
    const night = card(`<div class="os-row"><span><b>Night light</b><span class="muted small">Warms the screen's colours after dark to help you sleep</span></span>${toggle('Night light', n.on, 'nightlight', {})}</div>${nightBody}`);
    const onScreens = (outputs || []).filter((o) => o.on);
    let arrange = '';
    if (canScreens && onScreens.length >= 2) {
      const upright = (s) => /90|270/.test(s.transform); // turned: its width and height change places
      const lw = (s) => Math.floor((upright(s) ? s.h : s.w) / (s.scale || 1)), lh = (s) => Math.floor((upright(s) ? s.w : s.h) / (s.scale || 1));
      const main = onScreens.find((o) => o.name === mainName) || onScreens.find((o) => o.x === 0 && o.y === 0) || onScreens[0];
      const minX = Math.min(...onScreens.map((o) => o.x)), minY = Math.min(...onScreens.map((o) => o.y));
      const spanX = Math.max(...onScreens.map((o) => o.x + lw(o))) - minX || 1, spanY = Math.max(...onScreens.map((o) => o.y + lh(o))) - minY || 1;
      const k = Math.min(300 / spanX, 130 / spanY);
      const boxes = onScreens.map((o) => `<div style="position:absolute;left:${Math.round((o.x - minX) * k)}px;top:${Math.round((o.y - minY) * k)}px;width:${Math.max(28, Math.round(lw(o) * k))}px;height:${Math.max(20, Math.round(lh(o) * k))}px;border:${o.name === main.name ? 2 : 1}px solid var(${o.name === main.name ? '--accent' : '--border'});border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--muted);background:var(--panel-2);overflow:hidden">${esc(o.name)}</div>`).join('');
      const placeOf = (o) => (o.y + lh(o) <= main.y + 1 ? 'above' : o.y >= main.y + lh(main) - 1 ? 'below' : o.x + lw(o) <= main.x + 1 ? 'left' : 'right');
      const pickers = onScreens.filter((o) => o.name !== main.name).map((o) => row(`Position of ${esc(o.label)}`, '', select('Position', [['left', `Left of ${esc(main.label)}`], ['right', `Right of ${esc(main.label)}`], ['above', `Above ${esc(main.label)}`], ['below', `Below ${esc(main.label)}`]], placeOf(o), 'arrange', 'place', { name: o.name }))).join('');
      arrange = card(`<div class="os-row"><span><b>Arrangement</b><span class="muted small">Where each screen sits, so the pointer crosses between them in the right place</span></span></div><div style="position:relative;margin:10px 0;height:${Math.round(spanY * k) + 4}px;background:var(--panel);border:1px solid var(--border);border-radius:10px">${boxes}</div>${pickers}`);
    }
    return ask + bright + night + (canScreens ? screens : '<p class="muted small">Screen settings work on Scorpion OS itself.</p>') + arrange;
  },

  sound(s, ui = {}) {
    const { sink, source, outputs = [], inputs = [], apps = [], cards = [] } = s || {};
    if (!sink && !source && !outputs.length && !inputs.length && !apps.length && !cards.length) return '<p class="muted">No sound device was found.</p>';
    const vol = (level, label, act, value) => `<input type="range" min="0" max="100" value="${Math.min(100, Number(level) || 0)}" aria-label="${label}" data-as="level" ${data(act, value)}>`;
    const devices = (list, act) => list.map((o) => row(esc(o.name), o.active ? 'In use' : '', o.active ? '' : button('Use this', act, { id: o.id }))).join('');
    const output = card(sink ? row('Volume', `${sink.level}%`, vol(sink.level, 'Volume', 'volume')) : '',
      sink ? row('Sound', sink.muted ? 'Muted' : 'On', toggle('Sound', !sink.muted, 'mute', {})) : '',
      devices(outputs, 'output')) || card('<p class="muted small">No sound output was found.</p>');
    const input = (source || inputs.length) ? card(source ? row('Microphone volume', `${source.level}%`, vol(source.level, 'Microphone volume', 'inputVolume')) : '',
      source ? row('Microphone', source.muted ? 'Muted' : 'On', toggle('Microphone', !source.muted, 'inputMute', {})) : '',
      devices(inputs, 'input')) : '';
    const test = (source || inputs.length) ? card(
      `<div class="os-row"><span><b>Test your microphone</b><span class="muted small">Speak — the bar should move</span></span><button type="button" class="os-switch" role="switch" aria-checked="${ui.micTest === true}" aria-label="Test your microphone" data-mictest></button></div>`,
      ui.micTest ? row('Input level', '', '<span style="display:inline-flex;flex:1;max-width:320px;height:10px;border-radius:999px;background:var(--panel-2);overflow:hidden"><i data-mic-bar style="display:block;height:100%;width:0%;background:var(--accent);border-radius:999px;transition:width .08s linear"></i></span>') : '') : '';
    const appRow = (a) => `<div class="os-row"><span><b>${esc(a.name)}</b>${a.muted ? '<span class="muted small">Muted</span>' : ''}</span>${group(vol(a.level, `${esc(a.name)} volume`, 'appVolume', { index: a.index }), toggle(`Mute ${esc(a.name)}`, !a.muted, 'appMute', { index: a.index }))}</div>`;
    const appCard = card(`<div class="os-row"><span><b>Apps</b><span class="muted small">Set the volume of each app on its own</span></span></div>`,
      apps.length ? apps.map(appRow).join('') : '<p class="muted small">Nothing is playing right now.</p>');
    const profiles = cards.length ? card('<p class="muted small">A profile decides which inputs and outputs a sound device offers.</p>',
      ...cards.map((c) => row(esc(c.label), '', select(`Profile for ${esc(c.label)}`, c.profiles.map((p) => [p.id, p.name]), c.active, 'profile', 'profile', { card: c.card })))) : '';
    return output + input + test + appCard + profiles;
  },

  devices({ adapter, on, discoverable, devices, nearby, scanning, pairing, receive }) {
    if (!adapter) return '<p class="muted">No Bluetooth was found on this computer.</p>';
    const key = (v) => `<p style="font-family:var(--font-mono);font-size:26px;letter-spacing:3px;margin:6px 0;color:var(--accent)">${esc(v)}</p>`;
    const top = card(`<div class="os-row"><span><b>Bluetooth</b><span class="muted small">${esc(adapter)}</span></span>${toggle('Bluetooth', on, 'power', {})}</div>`,
      on && row('Let other devices find this computer', 'Needed to pair a phone or receive files', toggle('Let other devices find this computer', discoverable, 'discoverable', {})));
    if (!on) return top;
    let pairCard = '';
    if (pairing) {
      const title = `Pairing with ${esc(pairing.name || pairing.mac)}`;
      const p = pairing.prompt;
      if (p && p.kind === 'confirm') {
        pairCard = card(`<div class="os-row"><span><b>${title}</b><span class="muted small">${p.value ? 'Check this code matches the one on the other device' : 'Allow this device to pair?'}</span></span></div>${p.value ? key(p.value) : ''}${group(button(p.value ? 'Codes match' : 'Allow', 'pairRespond', { ok: true }, 'primary'), button('Cancel', 'pairRespond', { ok: false }))}`);
      } else if (p && (p.kind === 'pin' || p.kind === 'passkey')) {
        pairCard = card(`<div class="os-row"><span><b>${title}</b><span class="muted small">Enter the ${p.kind === 'pin' ? 'PIN' : 'passkey'} shown on the device</span></span></div><form class="os-form row" data-form="pairRespond"><input class="text-input" name="code" inputmode="numeric" autocomplete="off" placeholder="${p.kind === 'pin' ? 'PIN' : 'Passkey'}" aria-label="Code" required><button class="btn small primary">Confirm</button><button type="button" class="btn small" ${data('pairRespond', { ok: false })}>Cancel</button></form>`);
      } else if (p && p.kind === 'display') {
        pairCard = card(`<div class="os-row"><span><b>${title}</b><span class="muted small">Type this code on the other device</span></span></div>${key(p.value)}${group(button('Cancel', 'pairRespond', { ok: false }))}`);
      } else {
        pairCard = card(`<div class="os-row"><span><b>${title}</b><span class="muted small">Working…</span></span>${group(button('Cancel', 'pairCancel'))}</div>`);
      }
    }
    const dev = (d) => {
      const sub = d.connected ? `Connected${d.battery != null ? ` \u00b7 ${d.battery}%` : ''}` : (d.type || 'Paired');
      return row(esc(d.name || d.mac), esc(sub), group(
        d.connected ? button('Send a file', 'send', { mac: d.mac, name: d.name || d.mac }) : '',
        d.connected ? button('Disconnect', 'disconnect', { mac: d.mac }) : button('Connect', 'connect', { mac: d.mac }),
        `<button type="button" class="btn small" ${data('remove', { mac: d.mac })} data-confirm="${esc(`Forget ${d.name || d.mac}? You'll have to pair it again to use it.`)}">Remove</button>`));
    };
    const mine = card(row('My devices', (devices || []).length ? '' : 'No paired devices yet', ''), ...(devices || []).map(dev));
    const near = card(`<div class="os-row"><span><b>Nearby devices</b><span class="muted small">${scanning ? 'Searching…' : 'Turn on searching to find devices to pair'}</span></span>${toggle('Search for devices', scanning, 'scan', {})}</div>`,
      ...(nearby || []).map((d) => row(esc(d.name || d.mac), esc(d.type || 'Device'), button('Pair', 'pair', { mac: d.mac, name: d.name || d.mac }, 'primary'))));
    const recv = card(row('Receive files over Bluetooth', 'Files others send are saved to your Downloads folder while this is on', toggle('Receive files over Bluetooth', receive, 'receive', {})));
    return top + pairCard + mine + near + recv;
  },

  printers({ printers, jobs, scan, foundPrinters, foundScanners }) {
    const STATE = { idle: 'Ready', printing: 'Printing', stopped: 'Stopped' };
    const made = (p) => {
      const sub = [p.default ? 'Default' : '', esc(p.info), esc(p.location), STATE[p.state] || ''].filter(Boolean).join(' \u00b7 ');
      return row(esc(p.label), sub, group(p.default ? '' : button('Set as default', 'default', { name: p.name }), button('Print test page', 'test', { name: p.name }),
        `<button type="button" class="btn small" ${data('remove', { name: p.name })} data-confirm="${esc(`Remove ${p.label}?`)}">Remove</button>`));
    };
    const found = (foundPrinters || []).map((d) => row(esc(d.label), `${esc(d.scheme)} \u00b7 driverless`, button('Add', 'add', { uri: d.uri, label: d.label }, 'primary')));
    const printerCard = card(...(printers.length ? printers.map(made) : [row('No printers yet', 'Add one below', '')]),
      row('Add a printer', 'Find printers on your network and USB', button('Find printers', 'find', {}, 'primary')), ...found,
      foundPrinters && !foundPrinters.length ? '<p class="muted small">No printers found. Make sure the printer is on and on the same network.</p>' : '');
    const queueCard = card(row('Print queue', jobs.length ? '' : 'Nothing is waiting to print', ''),
      ...jobs.map((j) => row(`${esc(j.printerLabel)} \u00b7 job ${j.num}`, esc([j.user, sizeText(j.size), j.when].filter(Boolean).join(' \u00b7 ')), button('Cancel', 'cancel', { id: j.id }))));
    const RES = [[150, '150 dpi'], [300, '300 dpi'], [600, '600 dpi']];
    const FMT = [['pdf', 'PDF'], ['png', 'PNG image'], ['jpeg', 'JPEG image']];
    const scanners = (foundScanners || []).map((s) => row(esc(s.label), esc(s.id), button('Scan now', 'scan', { device: s.id }, 'primary')));
    const scanCard = card(row('Scan to file', 'Scans are saved into Documents / Scans', button('Find scanners', 'scanFind', {}, 'primary')),
      ...scanners, foundScanners && !foundScanners.length ? '<p class="muted small">No scanners found. Make sure the scanner is on and connected.</p>' : '',
      row('Resolution', '', select('Resolution', RES, Number(scan.resolution), 'resolution', 'value', {})),
      row('Save as', '', select('Save as', FMT, scan.format, 'format', 'value', {})));
    return printerCard + queueCard + scanCard;
  },

  backup({ has, drives, live }) {
    if (live) return '<p class="muted">Scorpion OS is running from the USB stick. Install it first, then you can back up your files.</p>';
    if (!has) return '<p class="muted">Backing up your files works on Scorpion OS itself.</p>';
    const note = '<p class="muted small">Your home folder — Documents, Pictures, Downloads and the rest — is copied to a “Scorpion Backup” folder on the disk. Files of Windows programs are included. Temporary caches are skipped, and the system and other people\'s files are not included. To roll the system back instead, use Undo a change in Settings → System.</p>';
    if (!drives.length) return card(row('Back up your files', 'Plug in an external disk — a USB stick or a hard drive — and it shows up here', '')) + note;
    return card(...drives.map((d) => {
      const when = d.last ? `Last backup ${esc(new Date(d.last.date).toLocaleString())} · ${d.last.files} file${d.last.files === 1 ? '' : 's'}${d.last.missed ? `, ${d.last.missed} could not be copied` : ''}` : 'No backup yet';
      const back = (who, value) => `<button type="button" class="btn small" ${data('restore', value)} data-confirm="${esc(`Copy ${who} back from ${d.name}? Files that are newer on this computer stay as they are.`)}">Restore</button>`;
      return row(esc(d.name), `${when} · ${sizeText(d.free)} free of ${sizeText(d.size)}`,
        group(button('Back up now', 'run', { id: d.id }, 'primary'),
          d.last ? back('your files', { id: d.id }) : ''))
        + (d.others || []).map((b) => row(`Backup of \u201c${esc(b.who)}\u201d`, `Made under another account name \u00b7 ${esc(new Date(b.date).toLocaleString())}`, back(`the files of \u201c${b.who}\u201d`, { id: d.id, who: b.who }))).join('');
    })) + note;
  },

  storage({ total, used, apps, models, bin, files, system, free, drives, binDays }, ui) {
    const parts = [['Apps', apps, 'apps'], ['AI models', models, 'models'], ['Your files', files, 'files'], ['System', system, 'system'], ['Recycle Bin', bin, 'bin']];
    const extra = [['bin', 'Recycle Bin', 'Deleted for good', free.bin], ['cache', 'Small preview pictures', 'Made again when needed', free.cache], ['packages', 'Old update files', "Asks for an administrator's password", free.packages]];
    return card(`<div class="os-disk"><span class="row between"><b>This disk</b><span class="muted small">${sizeText(used)} used of ${sizeText(total)}</span></span>
        <span class="os-bar" role="img" aria-label="${parts.map(([l, n]) => `${l} ${sizeText(n)}`).join(', ')}">${parts.map(([, n, c]) => `<i class="part-${c}" style="width:${total ? Math.min(100, (n / total) * 100).toFixed(2) : 0}%"></i>`).join('')}</span></div>`,
    ...parts.map(([l, n, c]) => row(`<i class="os-dot part-${c}"></i>${l}`, '', `<span class="muted small">${sizeText(n)}</span>`)))
      + card(row('Free up space', `${sizeText(extra.reduce((a, x) => a + x[3], 0))} can go`, '<button type="button" class="btn small primary" data-show="clean">Look first</button>'),
        ui.form === 'clean' && form('clean', extra.map(([id, l, sub, n]) => `<label class="check"><input type="checkbox" name="what" value="${id}"${id !== 'bin' && n ? ' checked' : ''}> ${l}: ${sizeText(n)} <span class="muted small">${sub}</span></label>`).join(''), 'Free up'),
        row('Empty the Recycle Bin by itself', 'Only what was put in more than 30 days ago', toggle('Empty the Recycle Bin by itself', binDays === 30, 'binDays')))
      + card(...drives.map((d) => row(esc(d.name), `${sizeText(d.free)} free of ${sizeText(d.size)}`, group(`<button type="button" class="btn small" data-folder="${esc(d.mount)}">Open</button>`, button('Eject', 'eject', { id: d.id })))),
        row('Format and partitions', 'Use the Disks tab above to format or partition a removable drive', ''));
  },

  disks({ disks, filesystems }, ui = {}) {
    const fsOptions = (now) => (filesystems || []).map(([id, label]) => `<option value="${esc(id)}"${id === now ? ' selected' : ''}>${esc(label)}</option>`).join('');
    const warn = (text) => `<p class="os-erase small">${esc(text)}</p>`;
    const fmtForm = (p) => form('format', `<input type="hidden" name="dev" value="${esc(p.dev)}">${warn(`Everything on “${p.label || p.name}”${p.size ? ` — all ${sizeText(p.size)}` : ''} is erased. This cannot be undone.`)}<label>Filesystem<select class="text-input os-select" name="fs" aria-label="Filesystem">${fsOptions('exfat')}</select></label>${field('Label (optional)', 'label', 'text', `value="${esc(p.label)}" maxlength="32"`)}<label class="check"><input type="checkbox" name="ack"> I understand this erases the partition</label>`, 'Erase and format');
    const newForm = (d) => form('partition', `<input type="hidden" name="dev" value="${esc(d.dev)}">${warn('A new partition is made in the free space of this drive and formatted. The drive\'s other partitions are left alone.')}<label>Filesystem<select class="text-input os-select" name="fs" aria-label="Filesystem">${fsOptions('exfat')}</select></label><label class="check"><input type="checkbox" name="ack"> I understand this changes the drive</label>`, 'Make partition');
    if (!(disks || []).length) return '<p class="muted small">No drives were found.</p>';
    return disks.map((d) => {
      const open = d.removable && !d.system;
      const kind = d.system ? 'system disk' : d.removable ? 'removable' : 'internal';
      const head = `<div class="os-row"><span><b>${esc(d.name)}${d.size ? ` \u00b7 ${sizeText(d.size)}` : ''}</b><span class="muted small">${esc(d.dev)} \u00b7 ${kind}</span></span>${open ? group(`<button type="button" class="btn small" data-show="newpart:${esc(d.dev)}">New partition</button>`, button('Eject', 'eject', { dev: d.dev })) : '<span class="muted small">Protected</span>'}</div>`;
      const parts = (d.partitions || []).map((p) => {
        const sub = `${p.fstype || 'Not formatted'}${p.mount ? ` \u00b7 mounted at ${p.mount}${p.free ? ` \u00b7 ${sizeText(p.free)} free` : ''}` : ' \u00b7 not mounted'}`;
        const controls = open ? group(
          p.mount ? button('Unmount', 'unmount', { dev: p.dev }) : (p.dev && p.fstype ? button('Mount', 'mount', { dev: p.dev }) : ''),
          p.dev ? `<button type="button" class="btn small" data-show="format:${esc(p.dev)}">Format\u2026</button>` : '',
          p.dev ? `<button type="button" class="btn small danger" ${data('deletePartition', { dev: p.dev })} data-confirm="${esc(`Delete “${p.label || p.name}” on ${d.name}? Everything on it is erased for good. This cannot be undone.`)}">Delete\u2026</button>` : '',
        ) : '';
        return row(esc(p.label || p.name), esc(sub), controls)
          + (open && ui.form === `format:${p.dev}` ? fmtForm(p) : '');
      }).join('') || (open ? '' : '<div class="os-row"><span class="muted small">No partitions</span></div>');
      return card(head + parts + (open && ui.form === `newpart:${d.dev}` ? newForm(d) : ''));
    }).join('');
  },
};

// What a form sends, or the reason it can't.
export function formValue(act, fields) {
  const v = Object.fromEntries(fields.filter(([k]) => k !== 'what'));
  if ('again' in v && v.again !== (act === 'add' ? v.password : v.next)) return { problem: 'The two passwords are not the same.' };
  delete v.again;
  if (act === 'add') v.isAdmin = v.isAdmin === 'on';
  if (act === 'clean') { v.what = fields.filter(([k]) => k === 'what').map(([, x]) => x); if (!v.what.length) return { problem: 'Tick what should go.' }; }
  if (act === 'format' || act === 'partition') { if (v.ack !== 'on') return { problem: 'Tick the box to confirm this erases the drive.' }; delete v.ack; }
  return { value: v };
}
