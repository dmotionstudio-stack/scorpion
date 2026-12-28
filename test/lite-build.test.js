import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFlavor, LITE_DEFAULTS } from '../src/main/flavor.js';
import { liteConfig, LITE_EXCLUDES, VOICE_ICON } from '../scripts/make-lite-config.mjs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

test('Scorpion Voice installs programs with the tools made for it, not a command it makes up', async () => {
  const { LITE_TOOLS } = await import('../src/main/agent.js');
  assert.ok(LITE_TOOLS.has('find_apps') && LITE_TOOLS.has('install_app'));
  assert.match(fs.readFileSync(new URL('../src/main/agent.js', import.meta.url), 'utf8'), /call find_apps with its name, then install_app with the id it gives; it needs no download link/);
});

test('a normal copy is the full app; a lite copy says so in its package.json, and SCORPION_LITE overrides', () => {
  assert.equal(readFlavor({ env: {}, pkgPath: new URL('../package.json', import.meta.url) }), 'full');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lite-'));
  const file = path.join(dir, 'package.json');
  fs.writeFileSync(file, JSON.stringify({ scorpionFlavor: 'lite' }));
  assert.equal(readFlavor({ env: {}, pkgPath: file }), 'lite');
  assert.equal(readFlavor({ env: { SCORPION_LITE: '0' }, pkgPath: file }), 'full');
  assert.equal(readFlavor({ env: { SCORPION_LITE: '1' }, pkgPath: '/nowhere/package.json' }), 'lite');
  assert.equal(readFlavor({ env: {}, pkgPath: '/nowhere/package.json' }), 'full');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the lite build settings: own name and id, no camera or spreadsheet libraries, no updater, no Linux', () => {
  const c = liteConfig(pkg);
  assert.equal(c.productName, 'Scorpion Voice');
  assert.equal(c.appId, 'app.scorpion.voice');
  assert.notEqual(c.appId, pkg.build.appId);
  assert.equal(c.extraMetadata.scorpionFlavor, 'lite');
  assert.equal(c.directories.output, 'release-lite');
  assert.equal(c.publish, undefined);
  assert.equal(c.linux, undefined);
  for (const x of LITE_EXCLUDES) assert.ok(c.files.includes(x), x);
  assert.ok(c.files.includes('src/**/*'), 'the app itself is still packed');
  assert.ok(!c.win.files.some((x) => /vulkan/.test(x)), 'the graphics-card engine stays in: Voice talks with a 4B model, about 4 times faster on a graphics card');
  for (const x of LITE_EXCLUDES) { assert.ok(c.win.files.includes(x), 'win ' + x); assert.ok(c.mac.files.includes(x), 'mac ' + x); }
  assert.match(c.win.artifactName, /Scorpion-Voice-Setup/);
  assert.match(c.mac.artifactName, /Scorpion-Voice/);
  assert.equal(pkg.build.productName, 'Scorpion', 'the normal build is untouched');
});

test('a lite copy starts as the voice assistant, with the camera features off', () => {
  assert.equal(LITE_DEFAULTS.assistantMode, true);
  assert.equal(LITE_DEFAULTS.wakeWord, true);
  assert.equal(LITE_DEFAULTS.handsAlwaysOn, false);
  const main = read('../src/main/main.js');
  assert.match(main, /if \(LITE && !store\.getSettings\(\)\.liteInit\) store\.updateSettings\(LITE_DEFAULTS\)/);
  assert.match(main, /if \(LITE && !asDesktop\) showView\('orb'/);
  assert.match(main, /voice: LITE,/); // the updater runs for the lite build too, from its own releases
  assert.match(read('../src/renderer/app.js'), /classList\.toggle\('lite', S\.lite === true\)/);
  assert.match(read('../src/renderer/styles.css'), /body\.lite #open-library/);
});

test('the lite workflow builds Windows and both Macs and publishes nothing', () => {
  const y = read('../.github/workflows/lite.yml');
  assert.match(y, /dist:lite:win/);
  assert.match(y, /macos-15-intel/);
  assert.match(y, /upload-artifact/);
  assert.doesNotMatch(y, /gh release|aws s3|tags:/);
  assert.match(pkg.scripts['dist:lite:win'], /--publish never/);
  assert.match(pkg.scripts['dist:lite:mac'], /--publish never/);
});

test('the small orb sits at the bottom right of the free screen, Settings opens it in the middle, and it never leaves the screen', async () => {
  const { compactBounds, expandedBounds, keepInside, COMPACT } = await import('../src/shared/lite-window.js');
  const area = { x: 0, y: 0, width: 1440, height: 852 }; // the screen without the taskbar
  assert.deepEqual(compactBounds(area), { x: 1440 - 220 - 16, y: 852 - 250 - 16, width: 220, height: 250 });
  assert.deepEqual(compactBounds({ x: 100, y: 50, width: 300, height: 200 }), { x: 100 + 300 - 220 - 16, y: 50 + 200 - 200 - 16, width: 220, height: 200 });
  assert.deepEqual(expandedBounds(area), { x: 220, y: 66, width: 1000, height: 720 });
  assert.deepEqual(keepInside({ x: 1400, y: 800, width: 220, height: 250 }, area), { x: 1220, y: 602, width: 220, height: 250 });
  assert.deepEqual(keepInside({ x: -50, y: -20, width: 220, height: 250 }, area), { x: 0, y: 0, width: 220, height: 250 });
  assert.equal(COMPACT.width, 220);
});

test('Scorpion Voice is a small see-through always-on-top window with a bar to drag it, ⚙ for Settings and × to hide it', async () => {
  const { LITE_DEFAULTS, LITE_PLACES } = await import('../src/main/flavor.js');
  const { PLACE_IDS } = await import('../src/renderer/orb-bubbles.js');
  assert.deepEqual(LITE_PLACES, PLACE_IDS, 'every place of the orb is switched off in the small orb');
  assert.ok(LITE_DEFAULTS.orbBubbles.places.every((p) => p.on === false) && LITE_DEFAULTS.orbBubbles.windows === false);
  const main = read('../src/main/main.js');
  assert.match(main, /\.\.\.\(LITE \? \{ \.\.\.compactBounds\(screen\.getPrimaryDisplay\(\)\.workArea, sizeFor\(store\.getSettings\(\)\.orbSize\)\)/);
  assert.match(main, /frame: false, transparent: true, resizable: false, alwaysOnTop: true/);
  assert.match(main, /h\('lite:window'/);
  assert.match(main, /h\('lite:hide'/);
  assert.match(main, /if \(LITE && !quitting && !leaving\) \{ e\.preventDefault\(\);[^}]*win\.hide\(\)/);
  assert.match(main, /if \(!LITE && !startHidden && store\.getSettings\(\)\.fullModeAtStart/, 'no full screen at start');
  assert.match(main, /else if \(!LITE && process\.platform === 'win32' && store\.getSettings\(\)\.taskbarAlwaysOn/, 'no taskbar rail');
  assert.match(main, /if \(LITE && !asDesktop\) showView\('orb', \{ signin: true \}\)/);
  assert.match(read('../src/preload.cjs'), /liteWindow: invoke\('lite:window'\)/);
  assert.match(read('../src/preload.cjs'), /liteHide: invoke\('lite:hide'\)/);
  const html = read('../src/renderer/index.html');
  for (const id of ['lite-bar', 'lite-settings', 'lite-back', 'lite-hide']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(read('../src/renderer/app.js'), /if \(IX\.open\) closeInteract\(\); setView\('settings'\)/);
  assert.match(read('../src/renderer/styles.css'), /body\.lite \.lite-bar \{[^}]*-webkit-app-region: drag/);
});

test('Scorpion Voice only talks and runs commands: no library, music, building, agents or schedules', async () => {
  const { LITE_TOOLS, ORB_TOOLS } = await import('../src/main/agent.js');
  for (const t of ['open_app', 'close_app', 'switch_window', 'system_control', 'windows_settings', 'list_files', 'open_path', 'move_file', 'copy_path', 'recycle_path', 'run_command', 'date_time', 'calculator', 'web_search', 'remember']) assert.ok(LITE_TOOLS.has(t), t);
  for (const t of ['search_library', 'music_player', 'write_file', 'edit_file', 'start_server', 'open_preview', 'add_agent', 'mod_apply', 'own_code', 'download_model', 'find_faces', 'run_code']) assert.ok(!LITE_TOOLS.has(t), t);
  assert.ok(ORB_TOOLS.has('run_command'), 'the normal orb has commands too: each one asks');
  const agent = read('../src/main/agent.js');
  assert.match(agent, /\(LITE \? LITE_TOOLS : ORB_TOOLS\)\.has\(name\)/);
  assert.match(agent, /const liteDoes = LITE && ctx\.orb && settings\.fileAccess === 'full'/);
  const main = read('../src/main/main.js');
  assert.match(main, /if \(!LITE\) loadMainMods\(\)/);
  assert.match(main, /if \(!LITE\) scheduler\.startScheduler\(runScheduled\)/);
  assert.match(main, /if \(!LITE\) setTimeout\(\(\) => \{ if \(library\.libraryStatus/);
});

test('the lite Settings are a Voice tab, a System tab and the Models page (Automatic by default)', async () => {
  const { groupsFor, sectionsFor, SETTINGS_GROUPS, GENERAL_SECTIONS } = await import('../src/renderer/settings-nav.js');
  assert.deepEqual(groupsFor(false), SETTINGS_GROUPS);
  assert.deepEqual(sectionsFor(false, true), GENERAL_SECTIONS); // a local (sectools) build shows the Security tools tab
  assert.deepEqual(sectionsFor(false), GENERAL_SECTIONS.filter(([id]) => id !== 'security')); // a released build drops it (no backend)
  assert.ok(!sectionsFor(false).some(([id]) => id === 'security'));
  assert.deepEqual(groupsFor(true).map((g) => [g.id, g.views.map(([v]) => v)]), [['general', ['settings']], ['models', ['models']]]);
  assert.deepEqual(sectionsFor(true), [['voice', 'Voice'], ['system', 'System']]);
  assert.match(read('../src/renderer/styles.css'), /body\.lite \.sidebar, body\.lite \.sidebar-toggle \{ display: none !important; \}/);
});

test('Scorpion Voice never goes full screen, so opening Settings keeps its window size', () => {
  const main = read('../src/main/main.js');
  assert.match(main, /if \(!win \|\| win\.isDestroyed\(\) \|\| LITE\) return false; \/\/ Scorpion Voice is a small orb/);
  assert.match(main, /!fullMode && !LITE\) win\.setFullScreen\(Boolean\(on\)\)/);
});

test('Scorpion Voice is only the orb: no typing box, tiles, taskbar or app shortcuts', () => {
  const css = read('../src/renderer/styles.css');
  assert.match(css, /body\.lite \.ix-ask, body\.lite \.ix-send, body\.lite \.ix-tiles, body\.lite \.ix-taskbar/);
  assert.match(css, /body\.lite \.field:has\(#predict-text\)/);
});

test('the small orb floats: transparent, moved by the orb, resized by the wheel, inside the screen', async () => {
  const { resizedBounds, SMALLEST } = await import('../src/shared/lite-window.js');
  const area = { x: 0, y: 0, width: 1440, height: 852 };
  const b = { x: 1204, y: 586, width: 220, height: 250 };
  const small = resizedBounds(b, 0.1, area);
  assert.equal(small.width, SMALLEST.width);
  const big = resizedBounds(b, 10, area);
  assert.ok(big.height <= area.height && big.x >= 0 && big.y >= 0 && big.x + big.width <= area.width);
  const mid = resizedBounds(b, 0.5, area);
  assert.ok(Math.abs(mid.x + mid.width / 2 - (b.x + b.width / 2)) <= 1, 'around its middle');
  assert.ok(Math.abs(mid.height / mid.width - 250 / 220) < 0.02, 'same shape');
  assert.match(read('../src/renderer/orb.js'), /alpha: transparent/);
  assert.match(read('../src/renderer/app.js'), /transparent: S\.lite === true/);
  assert.match(read('../src/main/main.js'), /h\('lite:resize'/);
  assert.match(read('../src/main/main.js'), /h\('lite:move'/);
  assert.match(read('../src/renderer/styles.css'), /body\.lite-compact #interact \{ background: transparent !important/);
});

test('Scorpion Voice installs its own voice, has no buttons on the orb, and no glass or shadow behind it', () => {
  const app = read('../src/renderer/app.js');
  assert.match(app, /S\.lite === true && S\.voice && !S\.voice\.installed && !V\.download && !V\.autoInstall/);
  assert.match(app, /drag\.moved <= 4 && !drag\.held && S\.voice\?\.installed\) \$\('#ix-talk'\)\.click\(\)/);
  assert.match(read('../src/renderer/styles.css'), /body\.lite-compact \.ix-bottom \.ix-row \{ display: none !important; \}/);
  const main = read('../src/main/main.js');
  assert.match(main, /hasShadow: false/);
  assert.match(main, /if \(LITE\) \{ win\.setBackgroundMaterial\?\.\('none'\); win\.setBackgroundColor\('#00000000'\); return; \}/);
  assert.match(main, /if \(LITE \|\| pref === 'off'\) return 'off'/);
  assert.match(read('../src/main/flavor.js'), /welcomeDone: false/); // its own first start (welcome.js LITE_STEPS) is shown once
  const welcome = read('../src/renderer/welcome.js');
  assert.match(welcome, /STEPS = S\.lite === true \? LITE_STEPS : FULL_STEPS;/);
  assert.match(welcome, /Hi, I\\'m Scorpion Voice/);
  assert.match(read('../src/renderer/app.js'), /liteWindow: async \(expanded\)/);
});

test('Scorpion Voice never snaps or tiles apps, and has no taskbar', () => {
  const main = read('../src/main/main.js');
  assert.match(main, /process\.platform !== 'win32' \|\| LITE\) return null; \/\/ Scorpion Voice never puts apps into tiles/);
  assert.match(main, /process\.platform === 'win32' && !LITE \? appFrame\.mouse\(cmd\)/);
  assert.match(main, /if \(LITE \|\| pulling \|\| !fullMode \|\| appFrame\.hasPanel\(\)\) return;/);
  assert.match(main, /else if \(!LITE && process\.platform === 'win32' && store\.getSettings\(\)\.taskbarAlwaysOn !== false\)/);
  assert.match(read('../src/main/flavor.js'), /orbPet: false, railAway: false, taskbarAlwaysOn: false/);
});

test('the lite Settings hide hands, typing, clock and mods, but keep model choice', () => {
  assert.match(read('../src/renderer/styles.css'), /body\.lite \.dictation-help, body\.lite #clock-field, body\.lite #mods-field/);
  assert.match(read('../src/main/flavor.js'), /modelAuto: true, voiceModel: 'auto'/);
});

test('the lite Settings have no Home or Back button', () => {
  assert.match(read('../src/renderer/styles.css'), /body\.lite #settings-home, body\.lite #back-to-chat \{ display: none !important; \}/);
});

test('the small orb is small and round: a fade mask keeps it inside its window, with no bloom haze', () => {
  const orb = read('../src/renderer/orb.js');
  assert.match(orb, /uAspect/);
  assert.match(orb, /k \*= 1\.0 - smoothstep\(rr \* 0\.72, rr \* 0\.98/);
  assert.match(orb, /transparent \? 0\.6 : 1\.6/);
});

test('clicking the small orb to talk never closes it: no model to pick, the first one downloads by itself', () => {
  const app = read('../src/renderer/app.js');
  assert.match(app, /if \(S\.lite === true && !S\.settings\.chatModel\) \{[\s\S]*?Still getting the model ready[\s\S]*?\} else if \(!S\.settings\.chatModel\) \{\s*closeInteract\(\);/);
  assert.match(app, /api\.downloadModel\(voiceTalkModelId\(S\.hardware, S\.settings\.voiceLanguage\)\)/); // Scorpion Voice's own model for talking, by what runs it
  assert.match(app, /Getting the model ready…/);
});

test('Scorpion Voice has an orb colour and an orb size in Settings, kept between starts', async () => {
  const { sizeFor } = await import('../src/shared/lite-window.js');
  assert.deepEqual(sizeFor(300), { width: 300, height: Math.round(300 * 250 / 220), margin: 16 });
  assert.equal(sizeFor(5).width, 90);
  assert.equal(sizeFor(9999).width, 520);
  assert.equal(sizeFor(undefined).width, 220);
  const app = read('../src/renderer/app.js');
  assert.match(app, /document\.documentElement\.style\.setProperty\('--accent', c\)/);
  assert.match(app, /updateSettings\(\{ orbColor: b\.dataset\.color \}\)/);
  assert.match(app, /updateSettings\(\{ orbSize: Number\(e\.target\.value\) \}\)/);
  assert.match(read('../src/renderer/index.html'), /id="orb-colors"/);
  assert.match(read('../src/main/main.js'), /store\.updateSettings\(\{ orbSize: nb\.width \}\)/);
  assert.match(read('../src/main/store.js'), /orbColor: ''/);
});

test('the small orb has no scrollbars and no words under it, except while it is downloading', () => {
  const css = read('../src/renderer/styles.css');
  assert.match(css, /html:has\(body\.lite-compact\), body\.lite-compact \{ overflow: hidden !important; \}/);
  assert.match(css, /body\.lite-compact \.ix-status \{ display: none !important; \}/);
  assert.match(css, /body\.lite-compact\.lite-busy \.ix-status \{ display: flex !important;/);
  assert.match(read('../src/renderer/app.js'), /classList\.toggle\('lite-busy', Boolean\(d \|\| V\.langDownload \|\| V\.modelDl\)\)/);
});

test('the small orb shows a listening effect: rings ripple out and the orb breathes while it listens', () => {
  const css = read('../src/renderer/styles.css');
  assert.match(css, /body\.lite-compact #interact\[data-state="listening"\] \.ix-stage::before/);
  assert.match(css, /@keyframes ixListen/);
  assert.match(css, /@keyframes ixBreathe/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ body\.lite-compact #interact\[data-state="listening"\]/);
});

test('Scorpion Voice never floats a Windows taskbar rail when it is minimized or hidden, and has no taskbar button', () => {
  const main = read('../src/main/main.js');
  assert.match(main, /const away = \(on\) => \{ if \(!LITE\) desktop\.setAway\(on && !leaving\); \};/);
  assert.match(main, /alwaysOnTop: true, skipTaskbar: true, hasShadow: false/);
  assert.match(read('../src/main/flavor.js'), /railAway: false/);
});

test('Scorpion Voice has its own GitHub release workflow that can never touch Scorpion\'s releases or updates', () => {
  const wf = read('../.github/workflows/voice-release.yml');
  const tag = wf.match(/tags: \['([^']+)'\]/)[1];
  assert.equal(tag, 'scorpion-voice-v*');
  // Scorpion's Release workflow runs for tags v*: Voice's tag must not match it.
  const scorpionTag = read('../.github/workflows/release.yml').match(/tags: \['([^']+)'\]/)[1];
  assert.equal(scorpionTag, 'v*');
  assert.equal(tag.startsWith('v'), false);
  assert.match(wf, /--latest=false/, 'Scorpion\'s updater reads the latest release');
  assert.match(wf, /release-lite\/latest\.yml/, 'the Windows copies update from this release\'s latest.yml');
  assert.match(wf, /scorpion-voice-v\$\{version\}/);
  assert.match(wf, /Scorpion-Voice-Setup-\$\{version\}\.exe/);
  assert.match(wf, /-arm64\.dmg/);
  assert.match(wf, /-x64\.dmg/);
  assert.match(wf, /&& \(startsWith\(github\.ref, 'refs\/tags\/'\) \|\| inputs\.publish\) && needs\.build\.result == 'success' && needs\.start-apple-chip\.result != 'failure'/);
  assert.match(wf, /contents: write/);
});

test('Scorpion Voice answers quickly: a 1 s pause ends your turn (kept if you chose another), shorter pauses in Settings, a warm model', () => {
  const flavor = read('../src/main/flavor.js');
  assert.match(flavor, /liteFastTalk: true, talkPauseSec: 1,/);
  const main = read('../src/main/main.js');
  assert.match(main, /if \(LITE && !store\.getSettings\(\)\.liteFastTalk\) store\.updateSettings\(\{ liteFastTalk: true, \.\.\.\(store\.getSettings\(\)\.talkPauseSec === 2\.5 \? \{ talkPauseSec: 1 \} : \{\}\) \}\);/);
  const html = read('../src/renderer/index.html');
  assert.match(html, /<option value="0\.7">0\.7 seconds \(fastest\)<\/option><option value="1">1 second \(fast\)<\/option>/);
  const app = read('../src/renderer/app.js');
  assert.match(app, /if \(S\.settings\.chatModel \|\| S\.lite === true\) api\.warmOrb/);
  assert.match(app, /renderInteract\(\); api\.warmOrb\?\.\(\)\.catch/, 'the model that just downloaded is warmed up');
});

test('the small orb shows no subtitles, and has a soft dark glow so it never fades into a light desktop', () => {
  const css = read('../src/renderer/styles.css');
  assert.match(css, /body\.lite-compact \.ix-captions \{ display: none !important; \}/);
  assert.match(css, /body\.lite-compact \.ix-stage \{ background: radial-gradient\(circle closest-side[^;]*rgba\(12, 9, 5, 0\) 100%\); \}/);
});

test('Scorpion Voice stays hidden until it is the orb, so the whole Scorpion screen never shows at launch', () => {
  const main = read('../src/main/main.js');
  assert.match(main, /h\('lite:ready', \(\) => \{ liteShow\(\); return true; \}\)/);
  assert.match(main, /if \(LITE && !startHidden && !process\.env\.SCORPION_SCREENSHOT\) \{[\s\S]*?w\.once\('ready-to-show', \(\) => setTimeout\(liteShow, 4000\)\)/);
  assert.match(read('../src/preload.cjs'), /liteReady: invoke\('lite:ready'\)/);
  assert.match(read('../src/renderer/app.js'), /api\.liteReady\?\.\(\)/);
});

test('Scorpion Voice starts with the model for its language (shared/voice-model.js)', () => {
  const app = read('../src/renderer/app.js');
  assert.match(app, /import \{ voiceTalkModelId \} from '\/shared\/voice-model\.js'/);
  assert.match(app, /The model runs on \$\{on\}/);
});

test("Scorpion Voice has its own model lineup: its Models page, its automatic pick and the language", () => {
  const main = read('../src/main/main.js');
  assert.match(main, /const pick = LITE \? await voiceLineupPick\(\) : \(await speedTable\(\)\)\.pick;/);
  assert.match(main, /catalog: models\.CATALOG\.filter\(\(c\) => \(LITE \? models\.VOICE_LINEUP\.some/);
  assert.match(main, /LITE && patch\.voiceLanguage && patch\.voiceLanguage !== before\.voiceLanguage/);
});

test('holding the orb for 3 seconds stops it listening (the conversation, the wake word, the clap); a tap still talks', () => {
  const app = read('../src/renderer/app.js');
  assert.match(app, /d\.hold = setTimeout\(\(\) => \{[^}]*orbSys\?\.toggleMute\(\); syncSoundWake\(\); \}, 3000\)/);
  assert.match(app, /drag\.moved <= 4 && !drag\.held && S\.voice\?\.installed\) \$\('#ix-talk'\)\.click\(\)/, 'the release after a hold is not also a tap');
  assert.match(app, /if \(drag\.moved > 4\) \{ holdStop\(drag\);/, 'dragging the orb is not a hold');
  assert.match(app, /const want = IX\.open && !resting && !orbSys\?\.muted && S\.settings\.wakeSounds/);
  const orb = read('../src/renderer/orb-system.js');
  assert.match(orb, /const wakeOn = \(\) => Boolean\(IX\.open && !O\.muted && !O\.resting &&/);
  assert.match(orb, /function toggleMute\(\{ auto = false \} = \{\}\) \{[\s\S]*?stopWakeListening\(\);/);
  assert.match(read('../src/renderer/styles.css'), /body\.orb-muted \.ix-stage canvas \{ filter: grayscale\(1\)/);
});

test('Scorpion Voice has its own logo, different from the full app\'s, in the installer, the window and the tray', () => {
  const cfg = liteConfig(pkg);
  assert.equal(cfg.win.icon, VOICE_ICON);
  assert.equal(cfg.mac.icon, VOICE_ICON);
  assert.notEqual(VOICE_ICON, pkg.build.win.icon);
  const voice = fs.readFileSync(new URL('../' + VOICE_ICON, import.meta.url));
  const full = fs.readFileSync(new URL('../resources/icon.png', import.meta.url));
  assert.equal(voice.readUInt32BE(16), 1024); // a 1024 px PNG, as the Windows and Mac icon builders need
  assert.ok(!voice.equals(full));
  const main = read('../src/main/main.js');
  assert.equal((main.match(/LITE \? 'icon-voice\.png' : 'icon\.png'/g) || []).length, 2); // window and tray
});

test('the welcome does not take its own voice for an answer', async () => {
  const { isEcho, spokenChoice } = await import('../src/renderer/welcome.js');
  assert.equal(isEcho('Shall we start?', "Let's set things up. Shall we start?"), true);
  assert.equal(isEcho('start', 'Shall we start?'), false); // one word is the person answering
  assert.equal(isEcho('yes please', 'Shall we start?'), false);
  assert.equal(spokenChoice('Shall we begin?'), null); // Voice's own question holds no answer word
});

test('the small orb keeps its shape at every size: drawn at one height and scaled down, with rings in proportion', () => {
  const orb = read('../src/renderer/orb.js');
  assert.match(orb, /const SHAPE_HEIGHT = \d+;/);
  assert.match(orb, /small = need > MAX_RATIO;\s+if \(small\) setRatio\(need\);/);
  assert.match(orb, /if \(small\) return; \/\/ few pixels already/, 'a busy graphics chip does not change the shape');
  const css = read('../src/renderer/styles.css').split('\n').filter((l) => /^body\.lite-compact.*(listening|thinking|acting)"\] \.ix-stage::(before|after)/.test(l)).join('\n');
  assert.doesNotMatch(css, /border: \dpx|100% - \dpx/, 'ring widths follow the orb');
});

test('a Voice release does not wait for GitHub\'s Apple-chip machines, and a trial branch publishes nothing', () => {
  const wf = read('../.github/workflows/voice-release.yml');
  assert.doesNotMatch(wf, /- os: macos-latest/);
  assert.match(wf, /npm ci --ignore-scripts --os=darwin --cpu=\$\{\{ matrix\.cpu \}\}/);
  assert.match(wf, /node scripts\/check-mac-app\.mjs \$\{\{ matrix\.chip \}\}/);
  assert.match(wf, /branches: \['voice-trial\/\*\*'\]/);
  assert.match(wf, /&& \(startsWith\(github\.ref, 'refs\/tags\/'\) \|\| inputs\.publish\) && needs\.build\.result == 'success' && needs\.start-apple-chip\.result != 'failure'/);
});

test('the Mac check finds a library that is for the wrong chip', async () => {
  const { chipsOf, problems } = await import('../scripts/check-mac-app.mjs');
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'macapp-'));
  const mach = (cpu) => { const b = Buffer.alloc(32); b.writeUInt32LE(0xfeedfacf, 0); b.writeUInt32LE(cpu, 4); return b; };
  const ARM = 0x0100000c, INTEL = 0x01000007;
  const put = (p, b) => { const f = path.join(app, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); return f; };
  const lib = 'Contents/Resources/app.asar.unpacked/node_modules';
  put('Contents/MacOS/Scorpion Voice', mach(ARM));
  put('Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework', mach(ARM));
  put(`${lib}/@node-llama-cpp/mac-arm64-metal/bins/mac-arm64-metal/llama-addon.node`, mach(ARM));
  put(`${lib}/onnxruntime-node/bin/napi-v3/darwin/arm64/onnxruntime_binding.node`, mach(ARM));
  put(`${lib}/onnxruntime-node/bin/napi-v3/darwin/x64/onnxruntime_binding.node`, mach(INTEL));
  const sharp = put(`${lib}/@img/sharp-darwin-x64/lib/sharp-darwin-x64.node`, mach(INTEL));
  assert.deepEqual(problems(app, 'arm64'), ['the pictures library is not there for arm64']);
  fs.writeFileSync(sharp, mach(ARM));
  assert.deepEqual(problems(app, 'arm64'), []);
  assert.equal(problems(app, 'x64').length, 4);
  assert.deepEqual(chipsOf(put('a.txt', 'just some text')), []);
  const fat = Buffer.alloc(48); fat.writeUInt32BE(0xcafebabe, 0); fat.writeUInt32BE(2, 4); fat.writeUInt32BE(INTEL, 8); fat.writeUInt32BE(ARM, 28);
  assert.deepEqual(chipsOf(put('fat', fat)), ['x64', 'arm64']);
  fs.rmSync(app, { recursive: true, force: true });
});

test('Scorpion Voice is signed for the Mac with the same secrets as Scorpion, checked, started, and carries a Mac update file', async () => {
  const wf = read('../.github/workflows/voice-release.yml').replace(/\r\n/g, '\n');
  const guide = read('../docs/signing-mac.md');
  const step = (name) => { const at = wf.indexOf(`- name: ${name}\n`); assert.ok(at > 0, name); return wf.slice(at, wf.indexOf('\n      - ', at + 5)); };
  const signed = step('Build Scorpion Voice, signed and notarized');
  for (const name of ['MAC_CSC_LINK', 'MAC_CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID']) {
    assert.ok(guide.includes(name));
    assert.ok(signed.includes(`${name}: \${{ secrets.${name} }}`), name);
    assert.equal(wf.split(`${name}: \${{ secrets.`).length, 2, `${name} is given to the signing step only`);
  }
  assert.match(signed, /if: \$\{\{ runner\.os == 'macOS' && env\.MAC_SIGNING == 'true' \}\}/, 'never on Windows');
  assert.match(step('Build Scorpion Voice'), /runner\.os != 'macOS' \|\| env\.MAC_SIGNING != 'true'/, 'still builds without an account');
  const check = step('Check the Mac signature');
  for (const re of [/codesign --verify --deep --strict/, /stapler validate/, /spctl -a -t exec/]) assert.match(check, re);
  // the update file of installed signed copies: only from a signed build
  assert.match(step('The Mac update file'), /if \[ "\$MAC_SIGNING" = "true" \]; then mv release-lite\/latest-mac\.yml/);
  assert.match(wf, /merge-mac-yml\.mjs dist\/latest-mac-arm64\.yml dist\/latest-mac-x64\.yml dist\/latest-mac\.yml/);
  assert.match(wf.slice(wf.indexOf('\n  start-apple-chip:'), wf.indexOf('\n  publish:')), /runs-on: macos-latest[\s\S]*smoke-test\.mjs release-lite/);
  // the build settings: notarized only when asked for
  const { liteConfig } = await import('../scripts/make-lite-config.mjs');
  const pkg = JSON.parse(read('../package.json'));
  assert.equal(liteConfig(pkg).mac.notarize, undefined);
  assert.equal(liteConfig(pkg, { notarize: true }).mac.notarize, true);
  // a test start of the packaged app downloads nothing
  const main = read('../src/main/main.js');
  assert.match(main, /h\('voice:install', async \(\) => \{\s+mayDownload\(\);/);
  assert.match(main, /h\('model:download', async \(id\) => \{\s+mayDownload\(\);/);
  assert.match(read('../scripts/smoke-test.mjs'), /SCORPION_NO_DOWNLOADS: '1'/);
});
