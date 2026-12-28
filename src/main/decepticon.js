// Decepticon red-team tools (Settings → General → Security tools).
//
// Decepticon (github.com/BitterSecurity/Decepticon) is a separate, open-source
// autonomous red-team agent. The user installs and runs it themselves — with
// its Docker Compose stack or `langgraph dev` — which starts a LangGraph server
// on their own machine (http://127.0.0.1:2024 by default). Scorpion does not
// install it, does not run it, and never picks a target: all it does here is
// connect to that local server so you can see it is up and what it offers.
//
// For safety this only ever talks to a loopback address (127.0.0.1 / localhost /
// ::1). Everything is gated behind the Security tools switch, which is itself
// gated behind a risk acknowledgement (see store.js: decepticon / decepticonAck).

export const DEFAULT_URL = 'http://127.0.0.1:2024';
const TIMEOUT = 6000;

// Only loopback hosts: Scorpion will not reach out across the network for this.
export function isLoopback(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1'
    || h === '0.0.0.0' || h.endsWith('.localhost');
}

// Clean up and validate a server URL; returns the origin (no path) or throws.
export function normalizeUrl(input) {
  let raw = String(input || '').trim();
  if (!raw) raw = DEFAULT_URL;
  if (!/^https?:\/\//i.test(raw)) raw = `http://${raw}`;
  let u;
  try { u = new URL(raw); } catch { throw new Error('That is not a valid address.'); }
  if (!isLoopback(u.hostname)) {
    throw new Error('Only a local address works here (127.0.0.1 or localhost). Run Decepticon on this computer.');
  }
  return u.origin;
}

async function ask(url, { method = 'GET', body, timeout = TIMEOUT, signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const onAbort = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  try {
    const res = await fetch(url, {
      method,
      signal: ctrl.signal,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

// Pull the list of graphs (red-team agents) a LangGraph server exposes.
// Returns [{ id, name }]; empty if the server does not answer that call.
async function listGraphs(origin) {
  try {
    const r = await ask(`${origin}/assistants/search`, { method: 'POST', body: { limit: 100, offset: 0 } });
    if (r.ok && Array.isArray(r.data)) {
      const seen = new Set();
      const graphs = [];
      for (const a of r.data) {
        const id = a && (a.graph_id || a.assistant_id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        graphs.push({ id: String(id), name: String(a.name || id) });
      }
      return graphs.sort((a, b) => a.id.localeCompare(b.id));
    }
  } catch { /* server does not offer this call */ }
  return [];
}

// Try to connect to a local Decepticon server. Throws for a bad/non-local URL;
// otherwise returns { url, reachable, graphs } — reachable:false means nothing
// answered at that address (Decepticon probably is not running yet).
export async function connect(input) {
  const origin = normalizeUrl(input);
  let reachable = false;
  // A LangGraph server answers GET /ok; fall back to /info, then the root, so a
  // server that is up but shapes its routes differently still counts as reachable.
  for (const path of ['/ok', '/info', '/']) {
    try {
      const r = await ask(`${origin}${path}`);
      if (r.status > 0) { reachable = true; break; }
    } catch { /* try the next path */ }
  }
  const graphs = reachable ? await listGraphs(origin) : [];
  return { url: origin, reachable, graphs };
}

// Pull readable text out of a LangGraph run result (its final state).
export function resultText(data) {
  if (data == null) return '';
  if (typeof data === 'string') return data;
  const state = data.output || data.values || data;
  const msgs = state && Array.isArray(state.messages) ? state.messages : null;
  if (msgs && msgs.length) {
    const flat = (c) => Array.isArray(c) ? c.map((p) => (typeof p === 'string' ? p : p && (p.text || p.content) || '')).join('') : String(c ?? '');
    const text = msgs.map((m) => flat(m && m.content)).filter(Boolean).join('\n\n');
    if (text.trim()) return text.trim();
  }
  try { return JSON.stringify(state).slice(0, 4000); } catch { return String(state); }
}

// Start a run on the user's local Decepticon server and wait for it to finish.
// The user supplies `task` (the objective, including the target they are
// authorized to test) and `agent` (which graph). Scorpion neither picks the
// target nor runs anything the user has not approved in chat. Loopback only.
export async function startRun({ url, task, agent, signal, timeout = 10 * 60_000 } = {}) {
  const origin = normalizeUrl(url);
  const text = String(task || '').trim();
  if (!text) throw new Error('Say what Decepticon should do, including the target you are authorized to test.');
  const graph = String(agent || '').trim() || 'decepticon';
  const input = { messages: [{ role: 'user', content: text }] };
  // Stateless run first; fall back to a thread-based run for servers that only
  // offer that shape. Either way we wait for the final state.
  let r = await ask(`${origin}/runs/wait`, { method: 'POST', body: { assistant_id: graph, input }, timeout, signal });
  if (r.status === 404 || r.status === 405) {
    const t = await ask(`${origin}/threads`, { method: 'POST', body: {}, timeout: TIMEOUT, signal });
    const threadId = t.ok && t.data && (t.data.thread_id || t.data.id);
    if (!threadId) throw new Error('Decepticon is running but would not start a run (no run endpoint answered).');
    r = await ask(`${origin}/threads/${threadId}/runs/wait`, { method: 'POST', body: { assistant_id: graph, input }, timeout, signal });
  }
  if (!r.ok) {
    const why = r.data && (r.data.error || r.data.detail || r.data.message);
    throw new Error(`Decepticon could not run "${graph}"${why ? `: ${typeof why === 'string' ? why : JSON.stringify(why)}` : ` (HTTP ${r.status})`}.`);
  }
  return { graph, text: resultText(r.data) || 'Decepticon finished but returned nothing.' };
}

// ---- live streaming -------------------------------------------------------
// The workspace (Security Lab) streams a run so each step shows as it happens.
// LangGraph answers /runs/stream as Server-Sent Events; these parse that stream.

// Split a growing SSE buffer into complete events. Returns the finished events
// and the trailing partial text to keep for the next chunk. Pure, so it is tested.
export function parseSSE(buffer) {
  const events = [];
  let rest = String(buffer || '').replace(/\r\n/g, '\n');
  let i;
  while ((i = rest.indexOf('\n\n')) >= 0) {
    const block = rest.slice(0, i);
    rest = rest.slice(i + 2);
    let event = 'message';
    const data = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (data.length) {
      const raw = data.join('\n');
      let parsed = raw;
      try { parsed = JSON.parse(raw); } catch { /* keep as text */ }
      events.push({ event, data: parsed });
    }
  }
  return { events, rest };
}

// Pull a readable { type, text } out of one stream event, or null when it carries
// no text (a heartbeat or an end marker). `type` labels the step (the graph node,
// or 'message'); the workspace shows it as the little tag beside each line.
export function eventText(ev) {
  if (!ev) return null;
  const name = String(ev.event || '').toLowerCase();
  const d = ev.data;
  if (name === 'error') return { type: 'error', text: typeof d === 'string' ? d : (d && (d.error || d.message || d.detail)) || 'Decepticon reported an error.' };
  if (name === 'end' || name === 'done') return null;
  const flat = (c) => Array.isArray(c) ? c.map((p) => (typeof p === 'string' ? p : (p && (p.text || p.content)) || '')).join('') : (typeof c === 'string' ? c : '');
  const fromMessages = (arr) => arr.map((m) => flat(m && m.content)).filter(Boolean).join('\n');
  if (name.startsWith('messages')) {
    const msg = Array.isArray(d) ? d[0] : d;
    const text = flat(msg && msg.content);
    return text ? { type: 'message', text } : null;
  }
  if (name.startsWith('updates') && d && typeof d === 'object') {
    for (const [node, out] of Object.entries(d)) {
      const msgs = out && Array.isArray(out.messages) ? out.messages : null;
      const text = msgs ? fromMessages(msgs) : (typeof out === 'string' ? out : '');
      if (text) return { type: node || 'update', text };
    }
    return null;
  }
  if (d && typeof d === 'object' && Array.isArray(d.messages)) {
    const text = fromMessages(d.messages);
    return text ? { type: 'message', text } : null;
  }
  if (typeof d === 'string' && d.trim()) return { type: name || 'message', text: d.trim() };
  return null;
}

// Start a run and report each step through onEvent as it streams in. Same safety
// as startRun: loopback only, the user supplies the task and the target. Falls
// back to a single blocking run when the server does not offer streaming.
export async function streamRun({ url, task, agent, signal, onEvent, timeout = 30 * 60_000 } = {}) {
  const origin = normalizeUrl(url);
  const text = String(task || '').trim();
  if (!text) throw new Error('Say what Decepticon should do, including the target you are authorized to test.');
  const graph = String(agent || '').trim() || 'decepticon';
  const input = { messages: [{ role: 'user', content: text }] };
  const reqBody = { assistant_id: graph, input, stream_mode: ['updates', 'messages'] };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const onAbort = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  const emit = (ev) => { if (ev) { try { onEvent?.(ev); } catch { /* the listener's problem */ } } };
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  const post = (u) => fetch(u, { method: 'POST', headers, body: JSON.stringify(reqBody), signal: ctrl.signal });

  let out = '';
  const consume = async (res) => {
    if (!res.body || !res.body.getReader) return false;
    const reader = res.body.getReader();
    const td = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += td.decode(value, { stream: true });
      const parsed = parseSSE(buf);
      buf = parsed.rest;
      for (const e of parsed.events) {
        const t = eventText(e);
        if (!t) continue;
        if (t.type === 'error') throw new Error(t.text);
        out = t.text;
        emit(t);
      }
    }
    return true;
  };

  try {
    let res = await post(`${origin}/runs/stream`);
    if (res.status === 404 || res.status === 405) {
      const t = await ask(`${origin}/threads`, { method: 'POST', body: {}, timeout: TIMEOUT, signal: ctrl.signal });
      const threadId = t.ok && t.data && (t.data.thread_id || t.data.id);
      if (threadId) res = await post(`${origin}/threads/${threadId}/runs/stream`);
    }
    if (!res.ok || !res.body) {
      // No streaming here — fall back to a single blocking run so it still works.
      const r = await startRun({ url: origin, task: text, agent: graph, signal: ctrl.signal, timeout });
      emit({ type: 'message', text: r.text });
      return { graph, text: r.text };
    }
    const streamed = await consume(res);
    if (!streamed) {
      const r = await startRun({ url: origin, task: text, agent: graph, signal: ctrl.signal, timeout });
      emit({ type: 'message', text: r.text });
      return { graph, text: r.text };
    }
    return { graph, text: out };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

// ---- hard stage gating ----------------------------------------------------
// Assistive mode done properly: instead of only asking the agent (in the task
// text) to pause, Scorpion makes the LangGraph run actually stop before each
// escalating stage, waits for the operator to approve in the Security Lab, and
// only then resumes. This uses LangGraph's thread runs with `interrupt_before`:
// the run halts before the named nodes, the thread's state reports what is
// `next`, and a resume run (input: null) continues from there.

// The nodes to pause before, given every node in the graph. Escalating stages
// (access, exploit, and the like) are gated; pure recon/planning flows through.
// When nothing looks escalating we gate every node, so a strange graph never
// runs an escalation unseen. Pure, so it is tested.
const RISKY_STAGE = /access|auth|login|credential|exploit|attack|escalat|payload|shell|\bexec|brute|inject|persist|lateral|command|deliver|weapon|pivot/i;
export function gateNodes(allNodes) {
  const nodes = [...new Set((allNodes || []).map((n) => String(n || '')).filter(Boolean))]
    .filter((n) => n !== '__start__' && n !== '__end__');
  if (!nodes.length) return [];
  const risky = nodes.filter((n) => RISKY_STAGE.test(n));
  return risky.length ? risky : nodes;
}

// The node a paused thread is about to run, or null when it has finished.
// LangGraph's GET /threads/{id}/state returns `next: [nodes]` — non-empty means
// the run is interrupted before those nodes. Pure, so it is tested.
export function pendingStage(stateData) {
  const next = stateData && (stateData.next || (stateData.values && stateData.values.next));
  return Array.isArray(next) && next.length ? String(next[0]) : null;
}

// The graph's node names (for computing the gate set). Empty when the server
// does not expose the graph, in which case hard gating is not possible.
async function graphNodes(origin, graph, signal) {
  try {
    const r = await ask(`${origin}/assistants/${encodeURIComponent(graph)}/graph`, { signal });
    const nodes = r.ok && r.data && (Array.isArray(r.data.nodes) ? r.data.nodes : null);
    if (nodes) return nodes.map((n) => String((n && (n.id ?? n.name)) ?? n)).filter(Boolean);
  } catch { /* no graph endpoint */ }
  return [];
}

// Stream a run that stops before each escalating stage for operator approval.
// onGate({ stage }) must resolve to 'approve' (resume) or anything else (stop).
// When the server exposes no stages to gate (no graph, or no threads), there is
// nothing to hard-stop on, so it falls back to the soft (prompt-only) streamRun
// and reports gated:false, after telling the operator through onEvent.
export async function streamRunGated({ url, task, agent, signal, onEvent, onGate, timeout = 30 * 60_000 } = {}) {
  const origin = normalizeUrl(url);
  const text = String(task || '').trim();
  if (!text) throw new Error('Say what Decepticon should do, including the target you are authorized to test.');
  const graph = String(agent || '').trim() || 'decepticon';
  const emit = (ev) => { if (ev) { try { onEvent?.(ev); } catch { /* the listener's problem */ } } };
  const soft = async (why) => {
    if (why) emit({ type: 'note', text: why });
    const r = await streamRun({ url: origin, task: text, agent: graph, signal, onEvent, timeout });
    return { ...r, gated: false };
  };

  const gate = gateNodes(await graphNodes(origin, graph, signal));
  if (!gate.length) return soft('This server did not expose its stages, so the run cannot be hard-gated — running in soft (prompt-only) assistive mode instead.');

  const t = await ask(`${origin}/threads`, { method: 'POST', body: {}, timeout: TIMEOUT, signal });
  const threadId = t.ok && t.data && (t.data.thread_id || t.data.id);
  if (!threadId) return soft('This server would not start a resumable run, so the run cannot be hard-gated — running in soft (prompt-only) assistive mode instead.');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const onAbort = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  const body = (input) => JSON.stringify({ assistant_id: graph, input, stream_mode: ['updates', 'messages'], interrupt_before: gate });
  const leg = (input) => fetch(`${origin}/threads/${threadId}/runs/stream`, { method: 'POST', headers, body: body(input), signal: ctrl.signal });

  let out = '';
  const consume = async (res) => {
    if (!res.body || !res.body.getReader) return;
    const reader = res.body.getReader();
    const td = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += td.decode(value, { stream: true });
      const parsed = parseSSE(buf);
      buf = parsed.rest;
      for (const e of parsed.events) {
        const x = eventText(e);
        if (!x) continue;
        if (x.type === 'error') throw new Error(x.text);
        out = x.text;
        emit(x);
      }
    }
  };

  try {
    let res = await leg({ messages: [{ role: 'user', content: text }] });
    if (!res.ok || !res.body) {
      clearTimeout(timer); signal?.removeEventListener('abort', onAbort);
      return soft('This server would not stream a resumable run, so the run cannot be hard-gated — running in soft (prompt-only) assistive mode instead.');
    }
    await consume(res);
    for (;;) {
      if (ctrl.signal.aborted) break;
      const st = await ask(`${origin}/threads/${threadId}/state`, { signal: ctrl.signal });
      const stage = st.ok ? pendingStage(st.data) : null;
      if (!stage) break; // the thread has finished
      const decision = onGate ? await onGate({ stage }) : 'approve';
      if (ctrl.signal.aborted || decision !== 'approve') break; // operator stopped
      res = await leg(null); // resume from the interrupt
      if (!res.ok || !res.body) break;
      await consume(res);
    }
    return { graph, text: out, gated: true };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

// What the Settings tab shows. Never reaches the network — it only reports the
// stored choice and address. The renderer calls connect() to actually probe.
export function status(settings = {}) {
  const on = Boolean(settings.decepticon);
  const ack = Boolean(settings.decepticonAck);
  let url = DEFAULT_URL;
  try { url = normalizeUrl(settings.decepticonUrl); } catch { url = DEFAULT_URL; }
  return { on, ack, url };
}
