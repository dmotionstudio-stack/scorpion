// Scorpion Voice starts here (scripts/make-lite-config.mjs): the newest code it updated itself to (main/code-update.js), or the installed one.
// Keep this file small: it is the part an in-app update never replaces.
import { app } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chooseCode, failedCode } from './main/code-update.js';

const data = process.env.SCORPION_DATA_DIR ? path.resolve(process.env.SCORPION_DATA_DIR) : app.getPath('userData');
const installed = app.getVersion();
let code = null;
if (app.isPackaged) try { code = chooseCode({ data, installed, resources: process.resourcesPath }); } catch { /* the installed one */ }
globalThis.scorpionInstalled = installed;
if (!code) await import('./main/main.js');
else {
  try {
    app.setVersion(code.version);
    await import(pathToFileURL(path.join(code.asar, 'src', 'main', 'main.js')).href);
  } catch (err) {
    console.error(err);
    failedCode(data);
    app.relaunch();
    app.exit(1);
  }
}
