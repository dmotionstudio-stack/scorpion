// Security Lab — the Decepticon red-team console (a local build only; see
// src/main/sectools.js). Scorpion connects to a Decepticon server the user runs
// themselves on this computer (loopback only) and streams a run's steps here.
// The user names the target and ticks that they are authorized before each run;
// Scorpion never installs, launches, or picks a target for Decepticon.

const DEFAULT_URL = 'http://127.0.0.1:2024';
const HIST_KEY = 'securityLabHistory';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export function initSecurityLab({ api, toast, errText }) {
  const page = document.getElementById('security-page');
  if (!page) return { show() {} };

  const L = {
    built: false, conn: { reachable: false, graphs: [], url: DEFAULT_URL },
    run: null, // { id, agent, target, started, lines:[], running }
    tab: 'live',
    history: loadHistory(),
  };

  function loadHistory() { try { return JSON.parse(localStorage.getItem(HIST_KEY) || '[]').slice(0, 30); } catch { return []; } }
  function saveHistory() { try { localStorage.setItem(HIST_KEY, JSON.stringify(L.history.slice(0, 30))); } catch { /* not kept */ } }

  function build() {
    if (L.built) return;
    L.built = true;
    // The Lab's stylesheet is loaded with the module (not linked from index.html),
    // so neither ships in a released build.
    if (!document.getElementById('security-lab-css')) {
      const link = document.createElement('link');
      link.id = 'security-lab-css'; link.rel = 'stylesheet'; link.href = 'security-lab.css';
      document.head.appendChild(link);
    }
    page.innerHTML = `
      <div class="lab">
        <header class="lab-top">
          <div class="lab-title"><h1>Security Lab</h1><span class="sub">Local red-team console</span></div>
          <span class="lab-sp"></span>
          <span class="lab-chip" id="lab-conn">Not connected</span>
          <span class="lab-chip eng">engine · Decepticon</span>
          <span class="lab-chip loc">🔒 Local build</span>
          <button class="lab-chip btnlink" id="lab-open" title="Open Decepticon's own interface">Open ↗</button>
        </header>
        <div class="lab-warn">⚠️ <span><b>Authorized targets only.</b> Scorpion relays to the Decepticon server you run on this machine — loopback only, never installs it, never picks a target. Only point it at systems you own or have written permission to test.</span></div>
        <div class="lab-tabs">
          <button data-tab="live" class="on">Live</button>
          <button data-tab="history">History</button>
          <button data-tab="agents">Agents</button>
        </div>
        <section class="lab-stage" id="lab-stage"></section>
        <form class="lab-composer" id="lab-composer" autocomplete="off">
          <div class="lab-pills">
            <label class="lab-pill"><span class="k">agent</span>
              <select id="lab-agent"><option value="decepticon">Decepticon (assistive)</option></select>
            </label>
            <label class="lab-pill tgt"><span class="k">target</span>
              <input id="lab-target" placeholder="192.168.1.0/24 or host you may test" size="26">
            </label>
            <label class="lab-pill"><span class="k">server</span>
              <input id="lab-url" placeholder="${DEFAULT_URL}" size="20">
            </label>
            <button type="button" class="lab-btn ghost" id="lab-connect">Connect</button>
          </div>
          <div class="lab-cmd">
            <textarea id="lab-objective" rows="2" placeholder="What should the lab do? Describe the objective. Scorpion only works on the target above."></textarea>
            <div class="lab-ctrls">
              <label class="lab-ack"><input type="checkbox" id="lab-auth"> I'm authorized to test this target</label>
              <span class="lab-mode" title="Scorpion stops the engine before each escalating stage (access, exploit, and the like) and runs it only after you approve here — never a fully autonomous end-to-end chain. Stop halts the run at any time. If the server does not expose its stages, it falls back to asking the agent to pause.">🛡 Ask before access</span>
              <div class="lab-go">
                <button type="submit" class="lab-btn go" id="lab-run">Run ▶</button>
                <button type="button" class="lab-btn stop" id="lab-stop" hidden>■ Stop</button>
              </div>
            </div>
          </div>
        </form>
      </div>`;

    page.querySelectorAll('.lab-tabs button').forEach((b) => { b.onclick = () => { L.tab = b.dataset.tab; renderTabs(); renderStage(); }; });
    page.querySelector('#lab-connect').onclick = () => connect(true);
    page.querySelector('#lab-open').onclick = async () => { try { await api.decepticonOpen(url()); } catch (e) { toast(errText ? errText(e) : (e.message || 'Could not open it.')); } };
    page.querySelector('#lab-composer').onsubmit = (e) => { e.preventDefault(); startRun(); };
    page.querySelector('#lab-stop').onclick = () => api.decepticonStop?.();
    const sync = () => reflectRun();
    page.querySelector('#lab-auth').onchange = sync;
    page.querySelector('#lab-objective').oninput = sync;
    page.querySelector('#lab-target').oninput = sync;

    api.onDecepticonEvent?.(onEvent);
  }

  const $ = (sel) => page.querySelector(sel);
  const url = () => ($('#lab-url')?.value || '').trim() || DEFAULT_URL;

  function renderTabs() {
    page.querySelectorAll('.lab-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === L.tab));
  }

  function connChip() {
    const c = $('#lab-conn'); if (!c) return;
    if (L.conn.reachable) { c.className = 'lab-chip ok'; c.innerHTML = `<span class="d"></span> ${esc(new URL(L.conn.url).host)}`; }
    else { c.className = 'lab-chip off'; c.textContent = 'Not running'; }
    const ag = $('#lab-agent');
    if (ag && L.conn.graphs.length) {
      const cur = ag.value;
      ag.innerHTML = L.conn.graphs.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}${g.name === g.id ? '' : ` (${esc(g.id)})`}</option>`).join('');
      if (L.conn.graphs.some((g) => g.id === cur)) ag.value = cur;
    }
  }

  async function connect(loud) {
    const target = url();
    if (loud) { const c = $('#lab-conn'); if (c) { c.className = 'lab-chip'; c.textContent = 'Looking…'; } }
    try {
      const r = await api.decepticonConnect(target);
      L.conn = { reachable: r.reachable, graphs: r.graphs || [], url: r.url || target };
      connChip();
      if (loud && !r.reachable) toast(`Nothing is answering at ${L.conn.url}. Start Decepticon on this computer, then connect.`, 8000);
    } catch (e) { toast(errText ? errText(e) : (e.message || 'Could not connect.'), 8000); }
    reflectRun();
  }

  // Build the task text the server sees: the objective, the authorized target
  // spelled out so the run stays scoped to it, and the assistive-mode directive
  // that keeps a human in the loop before any access or exploit step.
  function taskText(objective, target) {
    return `${objective.trim()}\n\n`
      + `Authorized target: ${target.trim()}. Only act against this target; do not touch anything outside it.\n\n`
      + `Assistive mode: work step by step and stop to request operator approval before any access, authentication, exploitation, or state-changing action. `
      + `Do not run a fully autonomous end-to-end chain — report findings and wait for the operator to approve each escalation.`;
  }

  function reflectRun() {
    const running = Boolean(L.run?.running);
    const auth = $('#lab-auth')?.checked;
    const hasObj = ($('#lab-objective')?.value || '').trim().length > 0;
    const hasTgt = ($('#lab-target')?.value || '').trim().length > 0;
    const runBtn = $('#lab-run'); const stopBtn = $('#lab-stop');
    if (runBtn) { runBtn.hidden = running; runBtn.disabled = !(auth && hasObj && hasTgt && L.conn.reachable); }
    if (stopBtn) stopBtn.hidden = !running;
    ['lab-agent', 'lab-target', 'lab-objective', 'lab-auth', 'lab-url'].forEach((id) => { const el = $(`#${id}`); if (el) el.disabled = running; });
  }

  async function startRun() {
    if (L.run?.running) return;
    const objective = ($('#lab-objective')?.value || '').trim();
    const target = ($('#lab-target')?.value || '').trim();
    const agent = $('#lab-agent')?.value || 'decepticon';
    if (!$('#lab-auth')?.checked) return toast('Tick that you are authorized to test this target.');
    if (!objective) return toast('Say what the lab should do.');
    if (!target) return toast('Name the target you are authorized to test.');
    if (!L.conn.reachable) { await connect(true); if (!L.conn.reachable) return; }
    L.tab = 'live'; renderTabs();
    L.run = { id: 0, agent, target, started: Date.now(), lines: [], running: true };
    renderStage(); reflectRun();
    try {
      await api.decepticonRun({ task: taskText(objective, target), agent, url: url() });
    } catch (e) {
      if (L.run) { L.run.running = false; L.run.lines.push({ type: 'error', text: errText ? errText(e) : (e.message || 'The run failed.') }); }
      finishRun('error');
    }
  }

  function onEvent(ev) {
    if (!ev || !L.run) return;
    if (ev.phase === 'start') { L.run.id = ev.runId; return; }
    if (L.run.id && ev.runId && ev.runId !== L.run.id) return;
    // The engine paused before an escalating stage: show the approve/stop gate.
    if (ev.phase === 'gate') { L.run.gate = { stage: ev.stage || '' }; renderStage(); return; }
    if (ev.phase === 'step') {
      const resumed = Boolean(L.run.gate); L.run.gate = null; // a fresh step means the run moved on
      L.run.lines.push({ type: ev.type || 'step', text: ev.text || '' });
      if (resumed) renderStage(); else appendLine(L.run.lines[L.run.lines.length - 1]);
      updateMeta(); return;
    }
    if (ev.phase === 'done') { L.run.gate = null; finishRun('done'); return; }
    if (ev.phase === 'stopped') { L.run.gate = null; L.run.lines.push({ type: 'note', text: 'Stopped.' }); finishRun('stopped'); return; }
    if (ev.phase === 'error') { L.run.gate = null; L.run.lines.push({ type: 'error', text: ev.text || 'The run failed.' }); finishRun('error'); }
  }

  function approveGate() {
    if (!L.run?.gate) return;
    L.run.gate = null;
    L.run.lines.push({ type: 'note', text: 'Approved — resuming.' });
    renderStage();
    api.decepticonApprove?.();
  }

  function finishRun(outcome) {
    if (!L.run) return;
    L.run.running = false;
    L.run.gate = null;
    L.history.unshift({ at: L.run.started, agent: L.run.agent, target: L.run.target, outcome, lines: L.run.lines.length });
    L.history = L.history.slice(0, 30); saveHistory();
    renderStage(); reflectRun();
  }

  // ---- stage rendering ----
  const TAGS = { plan: 'plan', tool: 'tool', recon: 'recon', note: 'note', message: 'msg', update: 'step', error: 'error', done: 'done' };
  const lineHtml = (ln) => `<div class="lab-ln ${ln.type === 'error' ? 'is-err' : ''}"><span class="lab-tag t-${esc(tagKind(ln.type))}">${esc(ln.type).slice(0, 10)}</span><span class="lab-tx">${esc(ln.text)}</span></div>`;
  const tagKind = (t) => (['plan', 'tool', 'recon', 'note', 'error', 'message'].includes(t) ? t : 'step');

  function renderStage() {
    const stage = $('#lab-stage'); if (!stage) return;
    if (L.tab === 'history') return renderHistory(stage);
    if (L.tab === 'agents') return renderAgents(stage);
    const r = L.run;
    const g = r?.gate;
    stage.innerHTML = `
      <div class="lab-runbar">
        <span class="lab-status ${g ? 'paused' : (r?.running ? 'live' : '')}">${r ? (g ? '⏸ Paused' : (r.running ? '<span class="d"></span> Running' : '● Idle')) : '● Ready'}</span>
        ${r ? `<span>${esc(r.agent)}</span><span class="lab-meta" id="lab-elapsed">· ${clock(Date.now() - r.started)} · target ${esc(r.target)}</span>` : '<span class="lab-meta">Connect, name a target, then Run.</span>'}
      </div>
      ${g ? `<div class="lab-gate">
        <span class="lab-gate-i">⏸</span>
        <div class="lab-gate-tx"><b>Approve the next stage${g.stage ? `: <code>${esc(g.stage)}</code>` : ''}</b><span>The engine stopped before this stage. Nothing runs until you approve.</span></div>
        <div class="lab-gate-go"><button type="button" class="lab-btn go" id="lab-approve">Approve ▶</button><button type="button" class="lab-btn stop" id="lab-gate-stop">■ Stop</button></div>
      </div>` : ''}
      <div class="lab-con" id="lab-con">${r && r.lines.length ? r.lines.map(lineHtml).join('') : '<div class="lab-empty">No run yet. Steps from Decepticon will stream here as they happen.</div>'}</div>`;
    if (g) {
      const ap = $('#lab-approve'); if (ap) ap.onclick = approveGate;
      const gs = $('#lab-gate-stop'); if (gs) gs.onclick = () => api.decepticonStop?.();
    }
    const con = $('#lab-con'); if (con) con.scrollTop = con.scrollHeight;
    if (r?.running) startTick(); else stopTick();
  }
  function appendLine(ln) { const con = $('#lab-con'); if (!con) return renderStage(); const empty = con.querySelector('.lab-empty'); if (empty) con.innerHTML = ''; con.insertAdjacentHTML('beforeend', lineHtml(ln)); con.scrollTop = con.scrollHeight; }
  function updateMeta() { const m = $('#lab-elapsed'); if (m && L.run) m.textContent = `· ${clock(Date.now() - L.run.started)} · target ${L.run.target}`; }

  let tick = 0;
  function startTick() { stopTick(); tick = setInterval(updateMeta, 1000); }
  function stopTick() { if (tick) { clearInterval(tick); tick = 0; } }

  function renderHistory(stage) {
    stage.innerHTML = L.history.length
      ? `<div class="lab-hist">${L.history.map((h) => `<div class="lab-hrow"><span class="t">${esc(when(h.at))}</span><span class="g">${esc(h.agent)}</span><span class="s">${esc(h.target)}</span><span class="o o-${esc(h.outcome)}">${esc(outcomeLabel(h.outcome))}</span></div>`).join('')}</div>`
      : '<div class="lab-empty pad">No runs yet.</div>';
  }
  function renderAgents(stage) {
    stage.innerHTML = L.conn.graphs.length
      ? `<div class="lab-agents">${L.conn.graphs.map((g) => `<div class="lab-arow"><b>${esc(g.name)}</b><code>${esc(g.id)}</code></div>`).join('')}</div>`
      : `<div class="lab-empty pad">${L.conn.reachable ? 'The server offers no named agents.' : 'Not connected. Start Decepticon on this computer and Connect.'}</div>`;
  }
  const outcomeLabel = (o) => ({ done: '✓ done', stopped: '■ stopped', error: '✕ error' }[o] || o);
  function when(at) { const d = new Date(at); const today = new Date(); const same = d.toDateString() === today.toDateString(); return same ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(); }

  return {
    show() {
      build();
      if (!$('#lab-url').value) $('#lab-url').value = DEFAULT_URL;
      renderTabs(); connChip(); renderStage(); reflectRun();
      connect(false);
    },
  };
}
