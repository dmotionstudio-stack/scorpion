// write_file called before its code block. Some models (Qwen3.5) call first and write the block after, so the call answers "waiting" and
// the block is saved when the reply ends (agent.js flushPending). But a small model often answers the wait with the same call, again and
// again (29 times in one Build task, Dec 2026), and no file is ever written. Or it goes back and
// forth between two files. So the second wait ends the reply, and the next one is
// begun for the model with the opening ``` of the block: it can only go on with the file's content.
import path from 'node:path';

const WAITING = 'Waiting for the content:';
export const MAX_WAITS = 2; // waits, with nothing saved between them, before the reply is ended
export const MAX_ASKS = 2; // times the block of one file is begun for the model; then the model gets on without it

export const waitText = (name, file, again = false) => `${WAITING} now write the complete content of ${file} in one \`\`\` code block. ${again ? `Do not call ${name} again before the block is written.` : `Scorpion saves it when your reply ends; you don't need to call ${name} again.`}`;

export const isWaiting = (result) => typeof result === 'string' && result.startsWith(WAITING);

// The file a reply's calls leave waiting (the last one: the next block is saved to it) and how often the reply waited since something was
// saved: { name, path, waits }, or null when the write went through or nothing waits.
export function awaitedWrite(made = []) {
  let open = null;
  for (const call of made) {
    if (isWaiting(call.result)) open = { name: call.name, path: call.params?.path, waits: (open?.waits || 0) + 1 };
    else if (open && call.name === open.name) open = null; // saved, or refused for a reason of its own
  }
  return open;
}

// The same after a reply that Scorpion began for `begun`: that file still waits unless the reply itself called for it and it was settled.
export function stillMissing(made, begun = null) {
  const open = awaitedWrite(made);
  if (open || !begun) return open;
  return made.some((c) => c.name === begun.name && c.params?.path === begun.path) ? null : begun;
}

// What to ask for, and how the answer begins.
export function askForBlock({ path: file }) {
  const lang = path.extname(String(file)).slice(1).toLowerCase().replace(/[^a-z0-9]/g, '');
  // A Markdown file has ``` blocks of its own, which would end this one early.
  const plain = ['md', 'markdown'].includes(lang) ? ' Do not use ``` inside it: indent examples by four spaces.' : '';
  return { prompt: `(Scorpion: ${file} is not written yet.) Write its complete content now, in one code block and nothing else.${plain}`, prefix: `\`\`\`${lang}\n` };
}
