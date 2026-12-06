import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hideSecrets, describeSettings, settingPatch, parseValue, findModel, describeModels, ASKS } from '../src/main/self-settings.js';
import { TOOLS } from '../src/main/tools.js';
import { ORB_TOOLS } from '../src/main/agent.js';

// 0.1.98: Scorpion's AI reads and changes Scorpion itself when asked (settings, models), never secrets or remote control.
const S = {
  theme: 'dark', zoom: 1, showControl: true, unrestricted: false, remoteControl: { enabled: false, pin: '1234' },
  providers: [{ id: 'p1', name: 'Groq', apiKey: 'sk-live-abc', model: 'llama' }], telegram: { token: 'tg-secret', enabled: false },
  settingsVersion: 7, chatModel: 'C:/m/qwen-9b.gguf', allowedFolders: [],
};

test('secrets are never shown', () => {
  const shown = describeSettings(S);
  assert.doesNotMatch(shown, /sk-live-abc|tg-secret|1234/);
  assert.match(shown, /"apiKey":"\(hidden\)"/);
  assert.match(shown, /theme = "dark"/);
  assert.match(shown, /unrestricted = false \[asks the user\]/);
  assert.match(shown, /remoteControl = .* \[only in Settings\]/);
  assert.match(shown, /settingsVersion = 7 \[internal\]/);
  assert.equal(describeSettings(S, { find: 'zoo' }).split('\n')[0], 'zoom = 1');
  assert.deepEqual(hideSecrets({ a: { password: 'x' } }), { a: { password: '(hidden)' } });
});

test('a change is checked: type, secrets, remote control, bookkeeping', () => {
  assert.deepEqual(settingPatch(S, 'theme', 'light'), { theme: 'light' });
  assert.deepEqual(settingPatch(S, 'zoom', '1.25'), { zoom: 1.25 });
  assert.deepEqual(settingPatch(S, 'showControl', 'off'), { showControl: false });
  assert.match(settingPatch(S, 'zoom', 'big').message, /is a number/);
  assert.match(settingPatch(S, 'remoteControl', '{}').message, /only be changed by the user in Settings/);
  assert.match(settingPatch(S, 'apiKey', 'x').message, /is a secret/);
  assert.match(settingPatch(S, 'settingsVersion', '8').message, /bookkeeping/);
  assert.match(settingPatch(S, 'themes', 'x').message, /no setting "themes"[\s\S]*theme/);
  assert.match(settingPatch(S, 'providers', '[{"id":"p1","apiKey":"sk-new"}]').message, /has a secret in it/);
  const kept = settingPatch(S, 'providers', '[{"id":"p1","name":"Groq","apiKey":"(hidden)","model":"llama-70b"}]');
  assert.equal(kept.providers[0].apiKey, 'sk-live-abc', 'a hidden secret written back stays as it was');
  assert.equal(kept.providers[0].model, 'llama-70b');
  assert.equal(parseValue('["a"]', []).length, 1);
});

test('the ones that widen what Scorpion may do ask every time', () => {
  for (const k of ['unrestricted', 'fileAccess', 'autoApprove', 'online', 'providers', 'chatSource']) assert.ok(ASKS.has(k), k);
  assert.equal(TOOLS.change_setting.approve({ key: 'unrestricted' }), 'always');
  assert.equal(TOOLS.change_setting.approve({ key: 'theme' }), null);
  for (const n of ['scorpion_settings', 'change_setting', 'scorpion_models']) { assert.equal(TOOLS[n].access, 'system'); assert.ok(ORB_TOOLS.has(n), n); }
  assert.ok(TOOLS.change_setting.changes);
});

test('models: found from what the person says, and listed', () => {
  const models = [{ name: 'Qwen3.5 9B', path: 'C:/m/qwen-9b.gguf', bytes: 5.6 * 1024 ** 3 }, { name: 'Llama 3.2 3B', path: 'C:/m/llama-3b.gguf' }, { name: 'Qwen3 4B', path: 'C:/m/qwen-4b.gguf' }];
  assert.equal(findModel(models, 'llama').model.name, 'Llama 3.2 3B');
  assert.equal(findModel(models, 'qwen 9b').model.name, 'Qwen3.5 9B');
  assert.match(findModel(models, 'qwen').error, /More than one/);
  assert.match(findModel(models, 'gemma').error, /No model[\s\S]*Llama 3\.2 3B/);
  const list = describeModels({ models, chosen: 'C:/m/qwen-9b.gguf', loaded: 'C:/m/qwen-9b.gguf', contextSize: 8192 });
  assert.match(list, /In use: Qwen3\.5 9B, working memory 8192 tokens/);
  assert.match(list, /- Qwen3\.5 9B \(5\.6 GB\) ← chosen · loaded now/);
});

test('main.js applies an AI change like the Settings screen, and swaps the model only after the answer', () => {
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /h\('settings:update', \(patch\) => applySettings\(patch\)\);/);
  assert.match(main, /if \(deferModel && modelChange && running\.size\) \{/);
  assert.match(main, /if \(reloadAfterTurn && !running\.size\) \{ reloadAfterTurn = false; engine\.unloadChatModel\(\)/);
  assert.match(main, /const next = await applySettings\(\{ chatModel: m\.path, chatSource: 'local' \}, \{ deferModel: true \}\);/);
});
