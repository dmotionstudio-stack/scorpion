// The "Check your download" page: work out a file's fingerprint in the browser (nothing is uploaded) and compare it
// with the list we publish; fill in the newest version, mark the command for this computer, and copy buttons.
import { hashBlob, normalizeHash, parseChecksums, listsFor, listsForVersion, judge } from './fingerprint.js';

const $ = (s) => document.querySelector(s);
const drop = $('[data-drop]');
const fileInput = $('[data-file]');
if (drop && fileInput) start();

function start() {
  const progress = $('[data-progress]');
  const bar = progress.querySelector('progress');
  const barText = $('[data-progress-text]');
  const result = $('[data-result]');
  const paste = $('[data-paste]');
  const pasteVersion = $('[data-paste-version]');
  const latest = { app: '', voice: '' };
  let running = null;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

  // The newest version, for the commands and for a file whose name has none.
  const newest = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).then((d) => (/^\d+\.\d+\.\d+$/.test(d?.version || '') ? d.version : '')).catch(() => '');
  const known = Promise.all([
    newest('/api/latest').then((v) => {
      latest.app = v;
      if (v) for (const s of document.querySelectorAll('[data-ver]')) s.textContent = v;
    }),
    newest('/api/voice').then((v) => { latest.voice = v; }),
  ]);

  // The command for this computer is marked; the other stays (a person may be checking a file for someone else).
  const nav = `${navigator.userAgentData?.platform || ''} ${navigator.platform || ''} ${navigator.userAgent || ''}`;
  const mine = /Android|iPhone|iPad|iPod/i.test(nav) ? '' : /Win/i.test(nav) ? 'windows' : /Mac|Linux|X11|CrOS/i.test(nav) ? 'unix' : '';
  for (const tag of document.querySelectorAll('[data-mine]')) tag.hidden = tag.dataset.mine !== mine;
  for (const pre of document.querySelectorAll('pre[data-os]')) pre.classList.toggle('mine', pre.dataset.os === mine);

  // Copy buttons on the command boxes.
  for (const pre of document.querySelectorAll('pre[data-copy]')) {
    const box = el('div', 'cmd');
    pre.replaceWith(box);
    box.append(pre);
    const btn = el('button', 'copy-btn', 'Copy');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Copy the command');
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(pre.textContent.trim()); btn.textContent = 'Copied'; } catch { btn.textContent = 'Press Ctrl+C'; selectAll(pre); }
      setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
    });
    box.append(btn);
  }
  function selectAll(node) { const r = document.createRange(); r.selectNodeContents(node); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

  async function readList(item) {
    try {
      const res = await fetch(item.url, { cache: 'no-store' });
      if (!res.ok) return { ...item, entries: null };
      const entries = parseChecksums(await res.text());
      return { ...item, entries: entries.length ? entries : null };
    } catch { return { ...item, entries: null }; }
  }

  function fingerprintBlock(hash) {
    const row = el('div', 'fp-row');
    row.append(el('code', 'fp', hash.match(/.{8}/g).join(' ')));
    const copy = el('button', 'copy-btn static', 'Copy');
    copy.type = 'button';
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(hash); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select it'; } setTimeout(() => { copy.textContent = 'Copy'; }, 1800); });
    row.append(copy);
    return row;
  }

  function show(kind, title, lines, hash, expected) {
    result.hidden = false;
    result.className = `result ${kind}`;
    result.replaceChildren(el('div', 'result-title', title));
    for (const l of lines) result.append(el('p', null, l));
    if (expected) result.append(el('p', 'small', 'We published:'), fingerprintBlock(expected));
    if (hash) result.append(el('p', 'small', expected ? 'This file has:' : 'Fingerprint:'), fingerprintBlock(hash));
    result.scrollIntoView({ block: 'nearest' });
  }

  async function verdict(hash, items, who, signal) {
    const lists = await Promise.all(items.map(readList));
    if (signal?.aborted) return; // another file was chosen meanwhile
    const v = judge(hash, lists, who);
    if (v.state === 'match') {
      show('ok', '✓ This is a file we published.', [
        `${who || 'The fingerprint'} is exactly ${v.entry.name}, from the list for ${v.list.label}.`,
        v.list.signed ? 'This trusts the list on this website. For the strongest check, also check the signature (step 2 below).' : 'This trusts the list on our release page. The Scorpion Voice lists are not signed yet, so step 2 does not apply to them.',
      ], hash);
    } else if (v.state === 'mismatch') {
      show('bad', '✗ Do not install this file.', [
        `It is named like ${v.entry.name}, but it is not the file we published for ${v.list.label}.`,
        'The usual cause is a download that stopped part way. Delete it, download it again and check the new one. If that does not match either, write to support@scorpionai.tech.',
      ], hash, v.entry.hash);
    } else if (v.state === 'unlisted') {
      show('warn', 'We cannot confirm this file.', [
        `Its fingerprint is not in the list for ${v.lists.map((l) => l.label).join(' or ')}.`,
        /\.(deb|appimage|rpm)$/i.test(who) ? 'We do not publish fingerprints for the Linux packages yet, so this says nothing bad about the file.'
          : who ? 'If you renamed it, give it back its original name (the version is read from it) and try again. Otherwise download it again from our Download page.'
            : 'If it belongs to another version, fill in the version and compare again.',
      ], hash);
    } else {
      show('warn', 'We could not read the published list.', [items.length ? `Check that you are online. If you are, there may be no list for ${items.map((l) => l.label).join(' or ')}.` : 'Check that you are online and try again.'], hash);
    }
  }

  async function checkFile(file) {
    running?.abort();
    const ctl = new AbortController();
    running = ctl;
    result.hidden = true;
    progress.hidden = false;
    bar.value = 0;
    const began = performance.now();
    barText.textContent = `${file.name}: 0%`;
    try {
      const hash = await hashBlob(file, {
        signal: ctl.signal,
        onProgress: (done, total) => {
          bar.value = total ? done / total : 1;
          const secs = (performance.now() - began) / 1000;
          const left = done && secs > 1.5 ? Math.max(0, Math.round((secs / done) * (total - done))) : null;
          barText.textContent = `${file.name}: ${Math.floor((done / (total || 1)) * 100)}% of ${size(total)}${left !== null && left > 2 ? `, about ${left} s left` : ''}`;
        },
      });
      progress.hidden = true;
      await known;
      if (ctl.signal.aborted) return;
      await verdict(hash, listsFor(file.name, latest), file.name, ctl.signal);
    } catch (e) {
      if (e?.name === 'AbortError') return; // stopped, or replaced by another file that shows its own progress
      progress.hidden = true;
      show('warn', 'This browser could not read that file.', [String(e?.message || e)]);
    } finally {
      if (running === ctl) { running = null; fileInput.value = ''; }
    }
  }

  fileInput.addEventListener('change', () => { if (fileInput.files[0]) checkFile(fileInput.files[0]); });
  $('[data-cancel]').addEventListener('click', () => { running?.abort(); progress.hidden = true; });
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  // A file that misses the box must not make the browser leave the page to open it.
  for (const ev of ['dragover', 'drop']) window.addEventListener(ev, (e) => e.preventDefault());
  drop.addEventListener('drop', (e) => { const f = e.dataTransfer?.files?.[0]; if (f) checkFile(f); });

  async function checkPasted() {
    const hash = normalizeHash(paste.value);
    if (!hash) return show('warn', 'That does not look like a fingerprint.', ['A fingerprint is 64 letters and digits (0 to 9 and a to f). Paste just that, spaces are fine.']);
    const v = pasteVersion.value.trim().replace(/^v/i, '');
    if (v && !/^\d+\.\d+\.\d+$/.test(v)) return show('warn', 'That does not look like a version.', ['A version looks like 0.1.129.']);
    await known;
    await verdict(hash, v ? listsForVersion(v) : listsFor('', latest), '');
  }
  $('[data-paste-check]').addEventListener('click', checkPasted);
  paste.addEventListener('keydown', (e) => { if (e.key === 'Enter') checkPasted(); });
}
