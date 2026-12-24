// Writes electron-builder.lite.json: the build settings of Scorpion Voice (the lite build), made from the normal ones in package.json.
//   node scripts/make-lite-config.mjs && npx electron-builder --win --config electron-builder.lite.json --publish never
// It is the same app with: its own name and app id (so it installs beside Scorpion and keeps its own data), no camera/hand library
// (@mediapipe), no spreadsheet library (exceljs), and "scorpionFlavor": "lite" in its package.json (src/main/flavor.js turns the voice assistant on).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LITE_NAME = 'Scorpion Voice';
// Its own logo (a gold orb with voice bars), not Scorpion's yellow kunai: made by scripts/make-voice-icon.mjs.
export const VOICE_ICON = 'resources/icon-voice.png';
// Everything that is not the app: electron-builder packs the whole project folder unless told not to.
export const LITE_EXCLUDES = ['!release/**', '!release-lite/**', '!docs/**', '!test/**', '!website/**', '!os/**', '!spaces/**', '!scripts/**', '!marketing/**', '!graphify-out/**', '!README.md', '!testers-*.csv', '!electron-builder.lite.json', '!node_modules/@mediapipe/**', '!node_modules/exceljs/**', '!src/vendor/mediapipe/**'];
// The Vulkan graphics-card build of the engine stays in: Qwen3.5 4B, the model Voice talks with, generates about 4 times faster and reads
// its prompt about 10 times faster on a graphics card than on the processor alone (7 against 32 tokens a second on a laptop RTX 3050 Ti).
const WIN_ONLY_EXCLUDES = [];

// notarize: the Mac app is sent to Apple's check (the Voice release, when it is signed with a Developer ID: docs/signing-mac.md).
export function liteConfig(pkg, { notarize = false } = {}) {
  const base = JSON.parse(JSON.stringify(pkg.build));
  const c = { ...base };
  c.appId = 'app.scorpion.voice';
  c.productName = LITE_NAME;
  c.directories = { ...(base.directories || {}), output: 'release-lite' };
  delete c.publish; // a lite copy has no updater yet: it is downloaded
  c.files = [...base.files, ...LITE_EXCLUDES];
  c.extraMetadata = { name: 'scorpion-voice', productName: LITE_NAME, scorpionFlavor: 'lite', main: 'src/boot.js' }; // boot.js: it updates inside itself
  // The platform's own file list is the one electron-builder uses for that platform, so the exclusions go there too.
  c.win = { ...base.win, icon: VOICE_ICON, files: [...(base.win?.files || []), ...LITE_EXCLUDES, ...WIN_ONLY_EXCLUDES], artifactName: 'Scorpion-Voice-Setup-${version}.${ext}' };
  c.nsis = { ...base.nsis, shortcutName: LITE_NAME, uninstallDisplayName: LITE_NAME };
  c.mac = {
    ...base.mac,
    icon: VOICE_ICON,
    files: [...(base.mac?.files || []), ...LITE_EXCLUDES],
    artifactName: 'Scorpion-Voice-${version}-${arch}.${ext}',
    extendInfo: { ...(base.mac?.extendInfo || {}), NSCameraUsageDescription: 'Scorpion Voice does not use the camera.' },
    ...(notarize ? { notarize: true } : {}),
  };
  delete c.linux; // Windows and macOS only for now
  return c;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(root, 'electron-builder.lite.json'), `${JSON.stringify(liteConfig(pkg, { notarize: process.env.VOICE_NOTARIZE === 'true' }), null, 2)}\n`);
  console.log('Wrote electron-builder.lite.json');
}
