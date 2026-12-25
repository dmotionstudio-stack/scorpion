// Build mode works through its plan to the end: when an answer stops while steps are still open, Scorpion sends the next step
// itself ("continue with step 3 of 5") and keeps going until every step is done. It stops when the person presses Stop, says no to
// an action, an answer fails, a round gets nowhere (no new tool call and the plan unchanged), or after MAX_PLAN_ROUNDS rounds.
// Settings → Chat: "Keep going until the plan is done" (autoContinue, on by default).

export const MAX_PLAN_ROUNDS = 12;

// The plan the chat is working on: this answer's own, or else the one the answer just before proposed in Plan mode (built with
// "Build this plan"). An older plan never restarts by itself.
export function currentPlan(messages = [], blocks = []) {
  const own = blocks.find((b) => b.type === 'plan');
  if (own?.steps?.length) return own.steps;
  const before = messages.filter((m) => m.role === 'assistant' && m.blocks !== blocks).at(-1);
  const proposed = before?.mode === 'plan' ? (before.blocks || []).find((b) => b.type === 'plan') : null;
  return proposed?.steps?.length ? proposed.steps : [];
}

export const openSteps = (steps = []) => steps.filter((s) => s.status !== 'done');
const signature = (steps = []) => steps.map((s) => `${s.status}:${s.title}`).join('|');
// Different tool calls only: the same call with the same result again is not progress (a model reading one file over and over).
const toolCount = (blocks = []) => new Set(blocks.filter((b) => b.type === 'tool').map((b, i) => (b.name ? JSON.stringify([b.name, b.args, b.output]) : i))).size;

// A snapshot taken before a round, to tell afterwards whether it got anywhere.
export function roundMark(steps, blocks) {
  return { plan: signature(steps), tools: toolCount(blocks) };
}

// Whether to send the next round: { go: true, step, index, total } or { go: false, why }.
export function nextRound({ mode, enabled = true, steps = [], round, max = MAX_PLAN_ROUNDS, stopped = false, denied = false, error = null, before = null, blocks = [] }) {
  if (mode !== 'build' || !enabled) return { go: false, why: 'off' };
  if (stopped) return { go: false, why: 'stopped' };
  if (error) return { go: false, why: 'error' };
  if (denied) return { go: false, why: 'denied' };
  const open = openSteps(steps);
  if (!steps.length || !open.length) return { go: false, why: 'done' };
  if (round > max) return { go: false, why: 'limit' };
  if (before && before.plan === signature(steps) && before.tools === toolCount(blocks)) return { go: false, why: 'stuck' };
  const step = open.find((s) => s.status === 'in_progress') || open[0];
  return { go: true, step, index: steps.indexOf(step) + 1, total: steps.length };
}

// What the chat says when the loop ends early (nothing when the plan is done or the person stopped it).
export function endNote(why, steps = []) {
  const left = openSteps(steps).length;
  if (why === 'limit') return `\n\n*Paused after ${MAX_PLAN_ROUNDS} rounds with ${left} step${left === 1 ? '' : 's'} left. Say "continue" to go on.*`;
  if (why === 'stuck') return `\n\n*Waiting for you: ${left} step${left === 1 ? '' : 's'} left. Answer, or say "continue" to go on.*`;
  return '';
}
