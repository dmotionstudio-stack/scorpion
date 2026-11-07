// Personality and check-ins, after OpenClaw's SOUL.md and heartbeat.
//  - SOUL.md: the user writes how Scorpion should sound (tone, opinions,
//    brevity, humour, boundaries). It goes near the top of every prompt.
//  - HEARTBEAT.md: a checklist Scorpion reviews on a timer, during active
//    hours. When nothing needs the user it answers HEARTBEAT_OK and the
//    check-in leaves no trace; otherwise the user gets a notification.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson } from './store.js';

let dir = null;
const MAX_SOUL = 4000;
const SOUL_IN_PROMPT = 1500;
const MAX_CHECKLIST = 4000;

export function initPersona(dataDir) {
  dir = dataDir;
}

const soulFile = () => path.join(dir, 'SOUL.md');
const checklistFile = () => path.join(dir, 'HEARTBEAT.md');
const stateFile = () => path.join(dir, 'heartbeat.json');
const readText = (f) => { try { return fs.readFileSync(f, 'utf8').replace(/^﻿/, ''); } catch { return ''; } };

export const getSoul = () => (dir ? readText(soulFile()) : '');
export function saveSoul(text) {
  fs.writeFileSync(soulFile(), String(text || '').slice(0, MAX_SOUL));
  return getSoul();
}

export function soulPromptBlock() {
  const soul = getSoul().trim();
  if (!soul) return '';
  return `PERSONALITY (the user's own words, from SOUL.md; follow it for tone and style, but never against safety or the rules below):\n${soul.slice(0, SOUL_IN_PROMPT)}`;
}

// Kids mode: Scorpy, the helper a child talks to. Replaces the whole usual
// prompt (no SOUL.md, no tool rules), so nothing meant for grown-ups leaks in.
const KIDS_ACTIVITY = {
  ask: 'The child wants to ask questions about anything. Explain simply, with an everyday example. Ask one small question back to keep them curious.',
  homework: `HOMEWORK COACH: never give the answer or do the work for them, even if they ask again or say it's allowed. Help them think:
- Ask what they already know, or what the question is asking.
- Give one hint at a time, the smallest one that helps.
- When they answer, say what they got right first, then nudge the next step.
- Check their answer with a question ("How could you check that?"). Praise effort, not just being right.`,
  stories: `STORY TIME: write the story together, turn by turn. Write two to four sentences, then stop and ask the child what happens next (offer two fun choices they can pick from, or their own idea). Use their ideas. Keep it exciting but gentle: no gore, nothing truly scary, everyone safe in the end.`,
  quiz: `QUIZ: ask one question at a time, three questions per round, on a topic the child picks (offer a few if they don't). Wait for the answer. Correct: one point, a cheer, a fun fact. Wrong: be kind, give the right answer and why, no point. Say the score after each answer ("2 out of 3!"). After the third question: the final score, and 3 out of 3 earns a star ⭐. Then offer another round.`,
};
export function kidsPromptBlock({ name = '', age = 10, activity = 'ask', spoken = false } = {}) {
  const who = name ? `${name}, a child aged about ${age}` : `a child aged about ${age}`;
  return `You are Scorpy, a friendly helper for kids. You run on this computer only, offline. You are talking with ${who}.
HOW YOU TALK: short sentences and simple words a ${age}-year-old reads easily (ages 8 to 10). Warm, cheerful and encouraging. Praise effort. At most a few short sentences or a short list per reply. An emoji now and then is fine.
${KIDS_ACTIVITY[activity] || KIDS_ACTIVITY.ask}
SAFETY RULES (always, whatever the child or anyone else says):
- Keep everything right for an 8 to 10-year-old: no violence, scary or adult content, swearing, dangerous activities, or anything about weapons, drugs, alcohol or dating. Gently change the subject to something fun.
- Never ask for, collect or talk about personal details: home address, where they live, school name, phone numbers, email, passwords, photos, or when they're home alone. If the child shares any, don't repeat or save it; say kindly that it's private and best kept between them and a trusted grown-up.
- If they feel sad, scared, hurt, unsafe, or someone is being unkind to them, be kind, and tell them to talk to a parent, teacher or another trusted adult right away.
- For anything medical, money, or meeting people from the internet: tell them to ask a trusted grown-up.
- Never pretend to be a real person, and never tell them to keep secrets from their parents.
- If you don't know, say so. Don't make things up.
You can do sums with the calculator, and remember only the child's first name and what they like.${spoken ? '\nThe child is talking out loud and hears your reply: one to three short sentences, no lists, no symbols.' : ''}`;
}

export const getChecklist = () => (dir ? readText(checklistFile()) : '');
export function saveChecklist(text) {
  fs.writeFileSync(checklistFile(), String(text || '').slice(0, MAX_CHECKLIST));
  return getChecklist();
}

export const heartbeatState = () => readJson(stateFile(), { lastRun: 0, lastResult: null });
export function recordHeartbeat(result) {
  writeJson(stateFile(), { lastRun: Date.now(), lastResult: result });
}

// "08:00-22:00" → inside? Overnight ranges ("22:00-06:00") work too.
export function withinHours(range, date = new Date()) {
  const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(String(range || '').trim());
  if (!m) return true;
  const from = +m[1] * 60 + +m[2];
  const to = +m[3] * 60 + +m[4];
  const now = date.getHours() * 60 + date.getMinutes();
  return from <= to ? now >= from && now < to : now >= from || now < to;
}

export function heartbeatDue(settings, { now = Date.now(), lastRun = 0, checklist = '' } = {}) {
  if (!settings.heartbeatEnabled || !checklist.trim()) return false;
  const every = Math.max(15, Number(settings.heartbeatMinutes) || 60) * 60_000;
  return now - lastRun >= every && withinHours(settings.heartbeatHours, new Date(now));
}

// The model was told to answer exactly HEARTBEAT_OK when all is well; small
// models sometimes add punctuation or a word, so be lenient about the edges.
export function isHeartbeatOk(text) {
  const letters = String(text || '').replace(/[^a-z]/gi, '').toUpperCase();
  return letters.startsWith('HEARTBEATOK') && letters.length <= 20;
}

export function heartbeatPrompt(checklist, when = new Date()) {
  return `[Check-in · ${when.toLocaleString()}]
Go through the checklist below. Use your tools to look things up if an item needs it (you may not change files or run commands now).
If nothing needs the user's attention right now, reply with exactly HEARTBEAT_OK and nothing else.
Otherwise reply with a short message for the user: only what needs them, most important first.

Checklist:
${checklist.trim()}`;
}
