import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as dec from '../src/main/decepticon.js';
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
