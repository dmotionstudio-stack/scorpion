// A small model just for talking (voice and Interact), kept beside the chat model so a big chat model never makes a spoken reply wait.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pickTalkingModel, TALK_MAX_BYTES, TALK_RECOMMENDED, VOICE_TALK_RECOMMENDED, CATALOG } from '../src/main/models.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));
const GB = 1024 ** 3;
const m = (name, gb, extra = {}) => ({ kind: 'chat', name, path: `/models/${name}.gguf`, bytes: gb * GB, ...extra });

test('the talking model is a small one: up to 3 GB, quick on this computer, never the chat model itself', () => {
  const big = m('Qwen3.5-9B-big', 6.7);
  const lfm = m('LFM3-1.7B-Q4_K_M', 1.1);
  const q4 = m('Qwen3.5-4B-Q4_K_M', 2.7);
  const fitFast = () => 'fast';
  assert.equal(pickTalkingModel([big, q4, lfm], { exclude: big.path, fit: fitFast }).name, 'LFM3-1.7B-Q4_K_M', 'the catalog order: LFM3 first');
  assert.equal(pickTalkingModel([big, q4], { exclude: big.path, fit: fitFast }).name, 'Qwen3.5-4B-Q4_K_M');
  assert.equal(pickTalkingModel([big], { exclude: big.path, fit: fitFast }), null, 'no small model: none (the chat model answers)');
  assert.equal(pickTalkingModel([big, m('Other-5GB', 5)], { exclude: big.path, fit: fitFast }), null, 'over 3 GB is not "small"');
  assert.equal(pickTalkingModel([lfm], { exclude: lfm.path, fit: fitFast }), null, 'never the chat model itself');
  assert.equal(pickTalkingModel([m('x', 1, { kind: 'embedding' })], { fit: fitFast }), null, 'only chat models');
});

test('a model that would be slow here is not picked; a quick one beats a merely usable one', () => {
  const lfm = m('LFM3-1.7B-Q4_K_M', 1.1);
  const q4 = m('Qwen3.5-4B-Q4_K_M', 2.7);
  assert.equal(pickTalkingModel([q4, lfm], { fit: (b) => (b > 2 * GB ? 'fast' : 'slow') }).name, 'Qwen3.5-4B-Q4_K_M');
  assert.equal(pickTalkingModel([q4, lfm], { fit: () => 'slow' }), null);
  assert.equal(pickTalkingModel([q4, lfm], { fit: (b) => (b > 2 * GB ? 'ok' : 'fast') }).name, 'LFM3-1.7B-Q4_K_M');
});

test('the recommended talking model is in the catalog, small, and handles the orb tools', () => {
  const c = CATALOG.find((x) => x.id === TALK_RECOMMENDED);
  assert.ok(c);
  assert.equal(c.kind, 'chat');
  assert.match(c.size, /^1\.1 GB$/);
  assert.ok(['tools', 'agent'].includes(c.skill));
  assert.equal(TALK_MAX_BYTES, 3 * GB);
});

test('voice and Interact use it on Automatic, answer without thinking first, and Settings offers to get one', () => {
  const main = read('src/main/main.js');
  assert.match(main, /const talk = models\.pickTalkingModel\(local, \{ exclude: chatFile/);
  assert.match(main, /if \(main && main\.bytes <= models\.TALK_MAX_BYTES\) return null;/, 'a small chat model talks itself');
  assert.match(main, /slot === 'voice' && !\['low', 'medium', 'high'\]\.includes\(settings\.thinking\) \? 'off'/);
  const app = read('src/renderer/app.js');
  assert.match(app, /Automatic: a small, quick model just for talking/);
  assert.match(app, /id="get-talk-model"/);
  assert.match(app, /api\.downloadModel\(talkId\)/);
});

test('Scorpion Voice talks with LFM3 1.7B first, on a fast computer too', () => {
  const lfm = m('LFM3-1.7B-Q4_K_M', 1.1);
  const q4 = m('Qwen3.5-4B-Q4_K_M', 2.6);
  assert.equal(pickTalkingModel([q4, lfm], { lite: true, language: 'en' }).name, 'LFM3-1.7B-Q4_K_M');
  assert.equal(pickTalkingModel([q4], { lite: true, language: 'en' }).name, 'Qwen3.5-4B-Q4_K_M', 'a copy that only has the 4B keeps it');
  assert.equal(pickTalkingModel([lfm, q4], { lite: false }).name, 'LFM3-1.7B-Q4_K_M');
  // a computer too slow for the 4B falls back to LFM3
  assert.equal(pickTalkingModel([lfm, q4], { lite: true, fit: (b) => (b > 2 * GB ? 'slow' : 'fast') }).name, 'LFM3-1.7B-Q4_K_M');
  assert.ok(CATALOG.find((x) => x.id === VOICE_TALK_RECOMMENDED));
});

import { VOICE_LINEUP, voiceHandles } from '../src/main/models.js';
import { voiceTalkModelId } from '../src/shared/voice-model.js';

test("Scorpion Voice's own lineup: every model is in the catalog, and Gemma (it speaks its reasoning aloud) is not in it", () => {
  for (const v of VOICE_LINEUP) { assert.ok(CATALOG.find((c) => c.id === v.id), v.id); assert.ok(v.label && v.blurb, v.id); }
  assert.deepEqual(VOICE_LINEUP.map((v) => v.id), ['lfm3-1.7b', 'qwen3.5-4b']);
  const gemma = m('gemma4-e4b', 5.1);
  assert.equal(pickTalkingModel([gemma], { lite: true }), null, 'over the 3 GB limit for a talking model');
});

test('Scorpion Voice and languages: LFM3 does not know Haitian Creole, so Qwen3.5 4B is chosen even on a slower computer', () => {
  const lfm = m('LFM3-1.7B-Q4_K_M', 1.1);
  const q4 = m('Qwen3.5-4B-Q4_K_M', 2.6);
  assert.equal(voiceHandles(lfm, 'ht'), false);
  for (const l of ['en', 'fr', 'es', 'de', 'zh']) assert.equal(voiceHandles(lfm, l), true, l);
  for (const l of ['ar', 'ja']) { assert.equal(voiceHandles(lfm, l), false, l); assert.equal(pickTalkingModel([lfm, q4], { lite: true, language: l }).name, 'Qwen3.5-4B-Q4_K_M', l); }
  const gpu = { gpu: 'metal' }, cpu = { gpu: false };
  assert.deepEqual([['en', gpu], ['en', cpu], [undefined, gpu], ['ja', gpu], ['ja', cpu], ['ht', cpu]].map(([l, hw]) => voiceTalkModelId(hw, l)), ['lfm3-1.7b', 'lfm3-1.7b', 'lfm3-1.7b', 'qwen3.5-4b', 'lfm3-1.7b', 'qwen3.5-4b'], 'what a new copy downloads');
  assert.equal(voiceHandles(q4, 'ht'), true);
  const slower = (b) => (b > 2 * GB ? 'ok' : 'fast'); // the 4B is only "ok" here, LFM3 is "fast"
  assert.equal(pickTalkingModel([lfm, q4], { lite: true, language: 'en', fit: slower }).name, 'LFM3-1.7B-Q4_K_M');
  assert.equal(pickTalkingModel([lfm, q4], { lite: true, language: 'ht', fit: slower }).name, 'Qwen3.5-4B-Q4_K_M');
  assert.equal(pickTalkingModel([lfm], { lite: true, language: 'ht' }).name, 'LFM3-1.7B-Q4_K_M', 'the only model there is: still better than none');
  assert.equal(pickTalkingModel([lfm, q4], { lite: false, language: 'ht', fit: slower }).name, 'LFM3-1.7B-Q4_K_M', "Scorpion's own order is unchanged");
});

test('Kakugo is gone from Scorpion Voice: not in the catalog and not in the lineup', () => {
  assert.equal(CATALOG.some((c) => /kakugo/i.test(c.id + c.name + (c.uri || ''))), false);
  assert.equal(VOICE_LINEUP.some((v) => /kakugo/i.test(v.id)), false);
});
