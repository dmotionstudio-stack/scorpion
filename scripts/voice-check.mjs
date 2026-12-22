// How well and how fast a model does Scorpion Voice's spoken commands, with Voice's own prompt and tool list (thinking off, as the orb runs):
//   node scripts/voice-check.mjs <model.gguf> [gpuLayers]
// Every tool is a stand-in that only answers: nothing is opened, run or changed. Prints one line a command, then the totals.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SCORPION_LITE = '1';
const store = await import('../src/main/store.js');
const engine = await import('../src/main/engine.js');
const agents = await import('../src/main/agents.js');
const { buildFunctions, buildSystemPrompt } = await import('../src/main/agent.js');

const [modelPath, gl] = process.argv.slice(2);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'scorpion-voice-check-'));
store.initStore(data);
const settings = { ...store.updateSettings({ chatModel: modelPath, workspace: os.homedir(), memoryEnabled: false }), mode: 'chat', fileAccess: 'full', online: true };
const agent = agents.getAgent('scorpion');
const t0 = Date.now();
const info = await engine.loadChatModel(modelPath, { contextSize: 8192, gpuLayers: gl === undefined ? 'auto' : Number(gl) });
const loadSec = (Date.now() - t0) / 1000;

const REPLY = {
  count_files: 'You have 812 pictures in your Pictures folder.', web_search: '1. Weather in Paris: 12 degrees, light rain (weather.example)', open_app: 'Opened.', close_app: 'Closed.',
  run_command: 'exit code 0\nWi-Fi  192.168.1.20', research: 'Honey keeps because it has little water and is acidic. The report is open.', save_document: 'Saved and opened Shopping list.txt.',
  find_files: '1 match(es):\nC:\\Users\\me\\Documents\\tax 2025.pdf', date_time: 'It is 9:05 PM (Asia/Tokyo).', list_windows: 'Chrome\nNotepad',
};
// [what is said, the tools that are right, what the arguments must hold]
const ASK = [
  ['Open Notepad', ['open_app'], /notepad/i],
  ['Close Chrome for me', ['close_app'], /chrome/i],
  ['Set the volume to thirty percent', ['system_control'], /30/],
  ['Switch to dark mode', ['system_control', 'windows_settings', 'change_setting'], /dark/i],
  ['My pictures folder, how many images would you say are inside it', ['count_files'], /pictures/],
  ['Find my tax file from 2025', ['find_files', 'search_files'], /tax/i],
  ['Research why honey never spoils', ['research'], /honey/i],
  ['What is the weather in Paris right now', ['web_search'], /paris/i],
  ['Run the command ipconfig', ['run_command'], /ipconfig/i],
  ['Write a shopping list with milk, eggs and bread and save it', ['save_document'], /milk[\s\S]*bread/i],
  ['Click the Save button in Notepad', ['screen_click'], /save/i],
  ['What is the capital of Australia', [], /canberra/i],
];
const system = buildSystemPrompt(settings, { orb: true, spoken: true, docNames: [], agent, folders: { Home: os.homedir(), Documents: path.join(os.homedir(), 'Documents'), Pictures: path.join(os.homedir(), 'Pictures') } });
function tools(calls) {
  const fns = buildFunctions({
    orb: true, windowsReady: true, settings, agent, rag: { hasDocuments: () => false }, memory: null, threadId: 't', services: {}, streamedText: () => '',
    requestApproval: async () => true, requestFolderAccess: async () => null, allowedFolders: [], runHelper: async () => '', emit() {},
  });
  for (const [name, f] of Object.entries(fns)) f.handler = async (args) => { calls.push({ name, args: JSON.stringify(args || {}), at: Date.now() }); return calls.length > 4 ? 'Done. Answer the user now.' : REPLY[name] || 'Done.'; };
  return fns;
}
await engine.warmUp({ systemPrompt: system, functions: tools([]), effort: 'off' });
const rows = [];
let history = null; // one conversation, as spoken commands are: the prompt and tool list are read once
for (const [text, want, holds] of ASK) {
  const calls = [];
  let said = '', first = 0, error = '';
  const t = Date.now();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30000);
  try {
    history = await engine.runTurn({ threadId: 'voice', history, text, temperature: 0.2, maxTokens: 400, effort: 'off', systemPrompt: system, functions: tools(calls), signal: stop.signal, onText: (d) => { first ||= Date.now() - t; said += d; }, onThought() {} });
  } catch (err) { error = String(err.message).slice(0, 80); }
  clearTimeout(timer);
  const ms = Date.now() - t;
  const ok = !error && (want.length ? calls.some((c) => want.includes(c.name) && holds.test(c.args)) : holds.test(said)) && said.trim().length > 0;
  rows.push({ ok, ms, act: calls[0] ? calls[0].at - t : first });
  console.log(`${ok ? 'ok  ' : 'MISS'} ${String(ms).padStart(6)} ms, acts at ${calls[0] ? calls[0].at - t : first} ms | ${text} | ${calls.map((c) => c.name + c.args.slice(0, 70)).join(' ')} | ${error || said.trim().replace(/\s+/g, ' ').slice(0, 90)}`);
}
const mid = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
console.log(JSON.stringify({ model: path.basename(modelPath), gb: +(fs.statSync(modelPath).size / 1e9).toFixed(2), gpu: info.gpu, layers: `${info.gpuLayers}/${info.totalLayers}`, loadSec: +loadSec.toFixed(1), right: `${rows.filter((r) => r.ok).length}/${rows.length}`, medianActMs: mid('act'), medianMs: mid('ms') }));
await engine.shutdown();
fs.rmSync(data, { recursive: true, force: true });
process.exit(0);
