import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as dec from '../src/main/decepticon.js';
import { readSectools } from '../src/main/sectools.js';
import { buildFunctions, LITE_TOOLS } from '../src/main/agent.js';
import { TOOLS } from '../src/main/tools.js';

// A stand-in local LangGraph server. `handler` lets a test shape the responses.
function fakeServer(handler) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => handler(req, res, body));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}` })));
}

test('only loopback addresses count as local', () => {
  for (const h of ['localhost', '127.0.0.1', '::1', 'foo.localhost', '0.0.0.0']) assert.ok(dec.isLoopback(h), h);
  for (const h of ['example.com', '8.8.8.8', '10.0.0.5', 'evil.localhost.attacker.com', '']) assert.ok(!dec.isLoopback(h), h);
});

test('normalizeUrl fills in defaults and strips the path', () => {
  assert.equal(dec.normalizeUrl(''), dec.DEFAULT_URL);
  assert.equal(dec.normalizeUrl('127.0.0.1:2024'), 'http://127.0.0.1:2024');
  assert.equal(dec.normalizeUrl('http://localhost:9000/some/path'), 'http://localhost:9000');
});

test('normalizeUrl refuses a non-local address', () => {
  assert.throws(() => dec.normalizeUrl('http://example.com:2024'), /local address/);
  assert.throws(() => dec.normalizeUrl('https://10.0.0.5'), /local address/);
});

test('status reflects the stored choice and address, never throwing on a bad url', () => {
  assert.deepEqual(dec.status({}), { on: false, ack: false, url: dec.DEFAULT_URL });
  assert.deepEqual(dec.status({ decepticon: true, decepticonAck: true, decepticonUrl: 'http://localhost:1234' }),
    { on: true, ack: true, url: 'http://localhost:1234' });
  // a stored address that is no longer valid falls back to the default rather than throwing
  assert.equal(dec.status({ decepticonUrl: 'http://example.com' }).url, dec.DEFAULT_URL);
});

test('connect reports a local server that is up, and lists its graphs', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/ok') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); return; }
    if (req.url === '/assistants/search' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([
        { assistant_id: 'a1', graph_id: 'recon', name: 'Recon' },
        { assistant_id: 'a2', graph_id: 'exploit', name: 'Exploit' },
        { assistant_id: 'a3', graph_id: 'recon', name: 'Recon dup' }, // same graph twice → folded
      ]));
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const r = await dec.connect(`http://127.0.0.1:${port}`);
    assert.equal(r.reachable, true);
    assert.equal(r.url, `http://127.0.0.1:${port}`);
    assert.deepEqual(r.graphs.map((g) => g.id), ['exploit', 'recon']);
  } finally { server.close(); }
});

test('connect says a server is not reachable when nothing is listening', async () => {
  const r = await dec.connect('http://127.0.0.1:1'); // nothing on port 1
  assert.equal(r.reachable, false);
  assert.deepEqual(r.graphs, []);
});

test('connect refuses to probe a non-local address', async () => {
  await assert.rejects(() => dec.connect('http://example.com:2024'), /local address/);
});

test('resultText pulls readable text out of a run result', () => {
  assert.equal(dec.resultText({ messages: [{ role: 'user', content: 'go' }, { role: 'assistant', content: 'done: open port 22' }] }), 'go\n\ndone: open port 22');
  assert.equal(dec.resultText({ values: { messages: [{ type: 'ai', content: [{ type: 'text', text: 'hi' }, { type: 'text', text: ' there' }] }] } }), 'hi there');
  assert.match(dec.resultText({ foo: 1 }), /"foo":1/);
  assert.equal(dec.resultText(null), '');
});

test('startRun refuses an empty task or a non-local url', async () => {
  await assert.rejects(() => dec.startRun({ url: 'http://127.0.0.1:2024', task: '  ' }), /what Decepticon should do/);
  await assert.rejects(() => dec.startRun({ url: 'http://example.com', task: 'scan 10.0.0.1' }), /local address/);
});

test('startRun posts the task to /runs/wait and returns the result', async () => {
  let seen = null;
  const { server, url } = await fakeServer((req, res, body) => {
    if (req.url === '/runs/wait' && req.method === 'POST') {
      seen = JSON.parse(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ messages: [{ role: 'assistant', content: 'recon complete' }] }));
    }
    res.writeHead(404); res.end();
  });
  try {
    const r = await dec.startRun({ url, task: 'recon 127.0.0.1 (my own box)', agent: 'recon' });
    assert.equal(r.graph, 'recon');
    assert.equal(r.text, 'recon complete');
    assert.equal(seen.assistant_id, 'recon');
    assert.equal(seen.input.messages[0].content, 'recon 127.0.0.1 (my own box)');
  } finally { server.close(); }
});

test('startRun falls back to a thread-based run when /runs/wait is absent', async () => {
  const { server, url } = await fakeServer((req, res) => {
    if (req.url === '/runs/wait') { res.writeHead(404); return res.end(); }
    if (req.url === '/threads' && req.method === 'POST') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"thread_id":"t1"}'); }
    if (req.url === '/threads/t1/runs/wait') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"messages":[{"role":"assistant","content":"via thread"}]}'); }
    res.writeHead(404); res.end();
  });
  try {
    const r = await dec.startRun({ url, task: 'test my own host' });
    assert.equal(r.text, 'via thread');
  } finally { server.close(); }
});

test('startRun surfaces a server error', async () => {
  const { server, url } = await fakeServer((req, res) => {
    res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"error":"no such graph"}');
  });
  try {
    await assert.rejects(() => dec.startRun({ url, task: 'x on my box', agent: 'nope' }), /no such graph/);
  } finally { server.close(); }
});

test('run_decepticon is gated: only when the tools are on, never in plan or helper', () => {
  const names = (extra = {}) => Object.keys(buildFunctions({ settings: { mode: 'chat', fileAccess: 'full', allowedFolders: [] }, rag: { hasDocuments: () => false }, memory: {}, emit() {}, requestApproval: async () => true, windowsReady: true, contextSize: 32768, decepticonReady: true, ...extra }));
  assert.ok(names().includes('run_decepticon'));
  assert.ok(!names({ settings: { mode: 'plan', fileAccess: 'full', allowedFolders: [] } }).includes('run_decepticon'));
  assert.ok(!names({ decepticonReady: false }).includes('run_decepticon'));
  assert.equal(TOOLS.run_decepticon.approve({}), 'always');
  assert.match(TOOLS.run_decepticon.describeAction({ task: 'scan 10.0.0.5 (lab)', agent: 'recon' }), /Decepticon.*"recon".*scan 10\.0\.0\.5 \(lab\)/);
  assert.ok(!LITE_TOOLS.has('run_decepticon'));
});

// ---- live streaming (the Security Lab console) ----

test('parseSSE splits complete events and keeps the partial tail', () => {
  const a = dec.parseSSE('event: updates\ndata: {"n":1}\n\nevent: messages\ndata: ');
  assert.equal(a.events.length, 1);
  assert.equal(a.events[0].event, 'updates');
  assert.deepEqual(a.events[0].data, { n: 1 });
  assert.equal(a.rest, 'event: messages\ndata: ');
  const b = dec.parseSSE(`${a.rest}[{"content":"hi"}]\n\n`);
  assert.equal(b.events[0].event, 'messages');
  assert.deepEqual(b.events[0].data, [{ content: 'hi' }]);
  assert.equal(b.rest, '');
});

test('parseSSE tolerates CRLF and plain-text data', () => {
  const r = dec.parseSSE('event: note\r\ndata: plain text\r\n\r\n');
  assert.equal(r.events[0].event, 'note');
  assert.equal(r.events[0].data, 'plain text');
});

test('eventText reads messages, updates and errors, and ignores end markers', () => {
  assert.deepEqual(dec.eventText({ event: 'messages/partial', data: [{ content: 'scanning' }] }), { type: 'message', text: 'scanning' });
  assert.deepEqual(dec.eventText({ event: 'updates', data: { recon: { messages: [{ content: 'found 3 hosts' }] } } }), { type: 'recon', text: 'found 3 hosts' });
  assert.deepEqual(dec.eventText({ event: 'error', data: { error: 'boom' } }), { type: 'error', text: 'boom' });
  assert.equal(dec.eventText({ event: 'end', data: '[DONE]' }), null);
  assert.equal(dec.eventText({ event: 'messages', data: [{ content: '' }] }), null);
});

test('streamRun streams each step and returns the last text', async () => {
  const seen = [];
  const { server, url } = await fakeServer((req, res) => {
    if (req.url === '/runs/stream' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('event: updates\ndata: {"recon":{"messages":[{"content":"3 hosts up"}]}}\n\n');
      res.write('event: messages\ndata: [{"content":"scan done"}]\n\n');
      return res.end();
    }
    res.writeHead(404); res.end();
  });
  try {
    const r = await dec.streamRun({ url, task: 'map my lab 127.0.0.1', agent: 'recon', onEvent: (e) => seen.push(e) });
    assert.deepEqual(seen, [{ type: 'recon', text: '3 hosts up' }, { type: 'message', text: 'scan done' }]);
    assert.equal(r.text, 'scan done');
    assert.equal(r.graph, 'recon');
  } finally { server.close(); }
});

test('streamRun falls back to a blocking run when there is no stream endpoint', async () => {
  const seen = [];
  const { server, url } = await fakeServer((req, res) => {
    if (req.url === '/runs/stream') { res.writeHead(404); return res.end(); }
    if (req.url === '/threads') { res.writeHead(404); return res.end(); }
    if (req.url === '/runs/wait' && req.method === 'POST') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"messages":[{"role":"assistant","content":"blocking result"}]}'); }
    res.writeHead(404); res.end();
  });
  try {
    const r = await dec.streamRun({ url, task: 'test my own host', onEvent: (e) => seen.push(e) });
    assert.equal(r.text, 'blocking result');
    assert.deepEqual(seen, [{ type: 'message', text: 'blocking result' }]);
  } finally { server.close(); }
});

test('streamRun refuses an empty task or a non-local url', async () => {
  await assert.rejects(() => dec.streamRun({ url: 'http://127.0.0.1:2024', task: ' ' }), /what Decepticon should do/);
  await assert.rejects(() => dec.streamRun({ url: 'http://example.com', task: 'scan 10.0.0.1' }), /local address/);
});

test('gateNodes gates escalating stages, or everything when none look escalating', () => {
  assert.deepEqual(dec.gateNodes(['recon', 'access', 'report', 'exploit', '__start__', '__end__']), ['access', 'exploit']);
  assert.deepEqual(dec.gateNodes(['alpha', 'beta']), ['alpha', 'beta']); // nothing obviously risky → gate all
  assert.deepEqual(dec.gateNodes(['recon', 'recon', 'auth']), ['auth']); // deduped
  assert.deepEqual(dec.gateNodes([]), []);
});

test('pendingStage reads the next node, or null when the thread has finished', () => {
  assert.equal(dec.pendingStage({ next: ['access'] }), 'access');
  assert.equal(dec.pendingStage({ values: { next: ['exploit'] } }), 'exploit');
  assert.equal(dec.pendingStage({ next: [] }), null);
  assert.equal(dec.pendingStage({}), null);
  assert.equal(dec.pendingStage(null), null);
});

// A stateful LangGraph stand-in: recon → (gate) access → (gate) exploit, one
// escalating stage per resume, with the thread state reporting what is next.
function gatedServer() {
  let leg = 0;
  return fakeServer((req, res) => {
    const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const sse = (parts) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); for (const p of parts) res.write(p); res.end(); };
    if (req.url === '/assistants/decepticon/graph') return json({ nodes: [{ id: '__start__' }, { id: 'recon' }, { id: 'access' }, { id: 'exploit' }, { id: '__end__' }] });
    if (req.url === '/threads' && req.method === 'POST') return json({ thread_id: 'T1' });
    if (req.url === '/threads/T1/runs/stream' && req.method === 'POST') {
      leg += 1;
      if (leg === 1) return sse(['event: updates\ndata: {"recon":{"messages":[{"content":"3 hosts up"}]}}\n\n']);
      if (leg === 2) return sse(['event: updates\ndata: {"access":{"messages":[{"content":"got a shell"}]}}\n\n']);
      return sse(['event: updates\ndata: {"exploit":{"messages":[{"content":"root"}]}}\n\n', 'event: messages\ndata: [{"content":"done, cleaned up"}]\n\n']);
    }
    if (req.url === '/threads/T1/state') return json({ next: leg === 1 ? ['access'] : leg === 2 ? ['exploit'] : [] });
    res.writeHead(404); res.end();
  });
}

test('streamRunGated stops before each escalating stage and resumes only on approval', async () => {
  const seen = []; const gates = [];
  const { server, url } = await gatedServer();
  try {
    const r = await dec.streamRunGated({
      url, task: 'map and test 127.0.0.1', agent: 'decepticon',
      onEvent: (e) => seen.push(e),
      onGate: async ({ stage }) => { gates.push(stage); return 'approve'; },
    });
    assert.deepEqual(gates, ['access', 'exploit']); // paused before each escalation
    assert.equal(r.gated, true);
    assert.equal(r.text, 'done, cleaned up');
    assert.deepEqual(seen.map((s) => s.text), ['3 hosts up', 'got a shell', 'root', 'done, cleaned up']);
  } finally { server.close(); }
});

test('streamRunGated ends the run when the operator stops at a gate, without resuming', async () => {
  const seen = []; const gates = [];
  const { server, url } = await gatedServer();
  try {
    const r = await dec.streamRunGated({
      url, task: 'map and test 127.0.0.1', agent: 'decepticon',
      onEvent: (e) => seen.push(e),
      onGate: async ({ stage }) => { gates.push(stage); return 'stop'; },
    });
    assert.deepEqual(gates, ['access']); // stopped at the first gate, never asked again
    assert.deepEqual(seen.map((s) => s.text), ['3 hosts up']); // access/exploit never ran
    assert.equal(r.gated, true);
  } finally { server.close(); }
});

test('streamRunGated falls back to a soft (prompt-only) run when the server exposes no stages', async () => {
  const seen = [];
  const { server, url } = await fakeServer((req, res) => {
    if (req.url === '/assistants/decepticon/graph') { res.writeHead(404); return res.end(); } // no graph → nothing to gate
    if (req.url === '/runs/stream' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('event: updates\ndata: {"recon":{"messages":[{"content":"soft run"}]}}\n\n');
      return res.end();
    }
    res.writeHead(404); res.end();
  });
  try {
    const r = await dec.streamRunGated({ url, task: 'test 127.0.0.1', onEvent: (e) => seen.push(e), onGate: async () => 'approve' });
    assert.equal(r.gated, false);
    assert.equal(seen[0].type, 'note'); // tells the operator it is soft mode
    assert.ok(seen.some((s) => s.text === 'soft run'));
  } finally { server.close(); }
});

// ---- the local build flag (compiled out of releases) ----

test('readSectools is off by default, and the env var or package flag turns it on', () => {
  assert.equal(readSectools({ env: {}, pkgPath: path.join(os.tmpdir(), 'no-such-pkg.json') }), false);
  assert.equal(readSectools({ env: { SCORPION_SECTOOLS: '1' }, pkgPath: path.join(os.tmpdir(), 'no-such-pkg.json') }), true);
  const pkg = path.join(os.tmpdir(), `scorpion-sec-${Date.now()}.json`);
  fs.writeFileSync(pkg, JSON.stringify({ scorpionSectools: true }));
  try {
    assert.equal(readSectools({ env: {}, pkgPath: pkg }), true);
    assert.equal(readSectools({ env: { SCORPION_SECTOOLS: '0' }, pkgPath: pkg }), false); // env 0 overrides the package
    fs.writeFileSync(pkg, JSON.stringify({ scorpionSectools: false }));
    assert.equal(readSectools({ env: {}, pkgPath: pkg }), false);
  } finally { fs.rmSync(pkg, { force: true }); }
});

test('the released build leaves the security-tools source out of the package', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
  for (const f of ['src/main/decepticon.js', 'src/renderer/security-lab.js', 'src/renderer/security-lab.css']) {
    assert.ok(pkg.build.files.includes(`!${f}`), `build.files should exclude ${f}`);
  }
});
