// Scorpion's AI looking at and changing Scorpion itself, when the user asks: every setting (read and change), the models (list and
// switch). Tools scorpion_settings, change_setting and scorpion_models (tools.js); main.js applies a change exactly as the Settings
// screen does (a new model loads, the theme changes, …).
//  - Secrets (API keys, tokens, passwords, the lock's PIN) are never shown and never changed here.
//  - Remote control is only for the person's own hands in Settings, with its warnings (the lock and its PIN are not settings at all).
//  - Those that change what Scorpion may do without asking (Unrestricted mode, file access, auto-approve, the internet, outside
//    services, …) ask the person in the chat every time, even with Auto-approve on.

const SECRET = /(api[_-]?key|token|secret|password|passcode|\bpin\b|salt|hash|cookie|credential)/i;
export const UI_ONLY = new Set(['remoteControl']); // remote control (Settings → Connections, with its warnings); the lock is not a setting at all
export const ASKS = new Set([
  'unrestricted', 'fileAccess', 'autoApprove', 'commandAllowlist', 'online', 'browserEnabled', 'allowedFolders', 'trustedFolders',
  'providers', 'chatSource', 'fallbackSource', 'telegram', 'mcpServers', 'systemPrompt', 'memoryEnabled', 'lockLiveness', 'workspace', 'workspaces',
]);
// Bookkeeping Scorpion keeps for itself: shown, never changed by hand.
export const INTERNAL = new Set(['settingsVersion', 'orbThread', 'heartbeatThreadId', 'welcomeDone', 'updatesAnnounced', 'appUpdateChecked', 'modelFiles', 'lastChatMode']);

const isSecretKey = (k) => SECRET.test(k);
// A copy of a value with every secret inside it replaced ("(hidden)").
export function hideSecrets(value, key = '') {
  if (isSecretKey(key)) return value === undefined || value === null || value === '' ? value : '(hidden)';
  if (Array.isArray(value)) return value.map((v) => hideSecrets(v));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, hideSecrets(v, k)]));
  return value;
}

const clip = (s, n = 160) => (s.length > n ? `${s.slice(0, n)}…` : s);
// scorpion_settings: all settings (key = value), or the ones whose name contains `find`.
export function describeSettings(settings, { find = '' } = {}) {
  const f = String(find || '').toLowerCase();
  const rows = Object.keys(settings).sort()
    .filter((k) => !f || k.toLowerCase().includes(f))
    .map((k) => {
      const v = JSON.stringify(hideSecrets(settings[k], k)) ?? 'unset';
      const tag = UI_ONLY.has(k) ? ' [only in Settings]' : INTERNAL.has(k) ? ' [internal]' : ASKS.has(k) ? ' [asks the user]' : '';
      return `${k} = ${clip(v)}${tag}`;
    });
  if (!rows.length) return `No setting's name contains "${find}".`;
  return `${rows.join('\n')}\n\nChange one with change_setting (key, value). Settings marked [asks the user] show the person a yes/no first.`;
}

// The value as the setting wants it: JSON when it parses ("true", "3", "[\"a\"]", "{…}"), else the text itself; numbers and
// true/false follow the type the setting has now.
export function parseValue(raw, current) {
  if (typeof raw !== 'string') return raw;
  const t = raw.trim();
  if (typeof current === 'boolean') {
    if (/^(true|on|yes|1)$/i.test(t)) return true;
    if (/^(false|off|no|0)$/i.test(t)) return false;
  }
  if (typeof current === 'number' && t !== '' && Number.isFinite(Number(t))) return Number(t);
  try { return JSON.parse(t); } catch { return raw; }
}

// Checks a change before it is made: the patch to apply, or an Error that says why not.
export function settingPatch(settings, key, raw) {
  const k = String(key || '').trim();
  if (!k) return new Error('Say which setting (key) to change; scorpion_settings lists them.');
  if (isSecretKey(k)) return new Error(`"${k}" is a secret: Scorpion's AI never sees or changes those. The user can change it in Settings.`);
  if (UI_ONLY.has(k)) return new Error(`"${k}" can only be changed by the user in Settings (it has its own warnings there).`);
  if (INTERNAL.has(k)) return new Error(`"${k}" is Scorpion's own bookkeeping, not a setting to change.`);
  if (!(k in settings)) {
    const near = Object.keys(settings).filter((s) => s.toLowerCase().includes(k.toLowerCase().slice(0, 5))).slice(0, 6);
    return new Error(`There is no setting "${k}".${near.length ? ` Did you mean: ${near.join(', ')}?` : ' scorpion_settings lists them.'}`);
  }
  const current = settings[k];
  const value = parseValue(raw, current);
  if (current !== null && current !== undefined && typeof current !== typeof value && !(typeof current === 'string' && value === null)) {
    return new Error(`"${k}" is a ${Array.isArray(current) ? 'list' : typeof current} (now ${clip(JSON.stringify(hideSecrets(current, k)), 80)}); ${JSON.stringify(value)} is a ${Array.isArray(value) ? 'list' : typeof value}.`);
  }
  if (value && typeof value === 'object' && JSON.stringify(value).match(/"[^"]*(api[_-]?key|token|secret|password)[^"]*"\s*:\s*"(?!\(hidden\))[^"]+"/i)) {
    return new Error('That value has a secret in it (a key, token or password): the user puts those in themselves, in Settings.');
  }
  // A secret shown as "(hidden)" stays as it was: what was read back is written without losing it.
  const restore = (v, before) => {
    if (v === '(hidden)') return before;
    if (Array.isArray(v)) return v.map((x, i) => restore(x, Array.isArray(before) ? before[i] : undefined));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, restore(x, before?.[kk])]));
    return v;
  };
  return { [k]: restore(value, current) };
}

// ---------- models ----------
const norm = (s) => String(s || '').toLowerCase().replace(/\.gguf$/, '').replace(/[^a-z0-9.]+/g, ' ').trim();
// The model the person meant ("qwen 9b", "the Llama one", a file name), from the list: { model } or { error }.
export function findModel(models, wanted) {
  const w = norm(wanted);
  if (!w) return { error: 'Say which model.' };
  const named = (m) => norm(`${m.name} ${String(m.path || '').split(/[\\/]/).pop()}`);
  const exact = models.filter((m) => norm(m.name) === w);
  if (exact.length === 1) return { model: exact[0] };
  const words = w.split(' ').filter(Boolean);
  const hits = models.filter((m) => words.every((x) => named(m).includes(x)));
  if (hits.length === 1) return { model: hits[0] };
  if (hits.length > 1) return { error: `More than one model matches "${wanted}": ${hits.map((m) => m.name).join('; ')}. Which one?` };
  return { error: `No model on this computer matches "${wanted}". The models here: ${models.map((m) => m.name).join('; ') || 'none'}.` };
}

const gb = (b) => (b ? `${(b / 1024 ** 3).toFixed(1)} GB` : '');
// scorpion_models' list: the chat models here, which one is in use, loading or chosen, and the engine's state.
export function describeModels({ models, chosen, loaded, loading = null, contextSize = null, auto = false, source = null }) {
  const lines = models.map((m) => `- ${m.name}${m.bytes ? ` (${gb(m.bytes)})` : ''}${m.path === chosen ? ` ← chosen${auto ? ' (automatic)' : ''}` : ''}${m.path === loaded ? ' · loaded now' : ''}`);
  const state = loading ? `Loading ${loading} now.` : loaded ? `In use: ${models.find((m) => m.path === loaded)?.name || String(loaded).split(/[\\/]/).pop()}${contextSize ? `, working memory ${contextSize} tokens` : ''}.` : 'No model is loaded right now (one loads with the next message).';
  return `${source ? `Chats use ${source} (another model source, not a model on this computer). ` : ''}${state}\nChat models on this computer:\n${lines.join('\n') || '(none)'}\n\nSwitch with scorpion_models (action "switch", model). The next answer uses the new model once it has loaded.`;
}
