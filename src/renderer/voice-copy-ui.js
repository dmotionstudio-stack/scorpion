// Settings → Voice → Copy my voice: install it, add your voice by reading a text aloud, and turn text into an audio file
// (main/voice-copy.js does the work). Scorpion only, not Scorpion Voice.
import { Recorder } from './voice.js';

export function initVoiceCopy({ $, api, S, esc, gb, toast, errText, beforeRecording }) {
  const box = $('#voice-copy');
  if (!box) return { render() {} };
  const U = { status: null, download: null, adding: null, make: null, last: null, draft: { text: '', name: '', voice: '', label: '' } };
  const recorder = new Recorder();
  const voicePartInstalled = () => Boolean(S.voice?.installed);

  const minutes = (sec) => (sec < 90 ? `${Math.max(1, Math.round(sec))} seconds` : `${Math.round(sec / 60)} minutes`);
  // About 15 letters are a second of speech, and a second of speech takes about 1.7 seconds to make.
  function estimate(text) {
    const n = text.trim().length;
    if (!n) return '';
    const max = U.status?.maxText || 20000;
    if (n > max) return `Too long: ${n.toLocaleString()} letters, at most ${max.toLocaleString()}.`;
    return `About ${minutes(n / 15)} of speech. Making it takes roughly ${minutes(n / 15 * 1.7 + 6)} on a fast computer, longer on others.`;
  }

  function addPanel() {
    const a = U.adding;
    return `<div class="vc-add">
      <div class="row"><label for="vc-label">Name of the voice</label><input type="text" id="vc-label" maxlength="40" placeholder="My voice" value="${esc(U.draft.label)}"></div>
      <p class="small">Read this aloud, all of it, in your normal voice and in a quiet room:</p>
      <div class="vc-passage">${a.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
      <div class="row">${a.busy ? '<span class="muted small" role="status">Checking what you read…</span>'
    : a.recording ? '<button class="btn primary" type="button" data-vc="done">I have read it</button><span class="vc-level" aria-hidden="true"><i></i></span><span class="small" role="status">Recording…</span>'
      : '<button class="btn primary" type="button" data-vc="record">Start recording</button>'}
        ${a.busy ? '' : '<button class="btn small" type="button" data-vc="cancel-add">Cancel</button>'}</div>
      ${a.error ? `<p class="small error" role="alert">${esc(a.error)}</p>` : ''}
    </div>`;
  }

  function makePanel(voices) {
    const m = U.make;
    const now = voices.some((v) => v.id === U.draft.voice) ? U.draft.voice : voices[0].id;
    return `<div class="vc-make">
      <label for="vc-text">Text to read (English)</label>
      <textarea id="vc-text" rows="5" placeholder="Type or paste the text here"${m ? ' disabled' : ''}>${esc(U.draft.text)}</textarea>
      <p class="muted small" id="vc-estimate">${esc(estimate(U.draft.text))}</p>
      <div class="row"><select id="vc-voice" aria-label="Voice"${m ? ' disabled' : ''}>${voices.map((v) => `<option value="${v.id}"${v.id === now ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
        <input type="text" id="vc-name" maxlength="70" placeholder="File name (optional)" aria-label="File name" value="${esc(U.draft.name)}"${m ? ' disabled' : ''}>
        ${m ? '<button class="btn" type="button" data-vc="stop">Stop</button>' : '<button class="btn primary" type="button" data-vc="make">Make audio file</button>'}</div>
      ${m ? `<div class="progress"><div style="width:${m.total ? Math.round((m.done / m.total) * 100) : 0}%"></div></div><span class="muted small" role="status">${m.done ? `Part ${m.done} of ${m.total} is ready` : 'Getting the voice ready…'}</span>` : ''}
      ${!m && U.last ? `<div class="row" role="status"><span class="small">Saved ${esc(U.last.file.split(/[\\/]/).pop())} (${minutes(U.last.seconds)}).</span><button class="btn small" type="button" data-vc="play">Play</button><button class="btn small" type="button" data-vc="reveal">Show in folder</button></div>` : ''}
    </div>`;
  }

  function render() {
    const s = U.status;
    if (!s) return;
    const focus = document.activeElement?.id && box.contains(document.activeElement) ? { id: document.activeElement.id, at: document.activeElement.selectionStart } : null;
    const d = U.download;
    let html = '<p class="muted small">Turn text into an audio file in your own voice, on this computer. It reads English only, and it is for files: it is too slow to talk with. You add a voice by reading a short text aloud, which is also how you give permission: add only your own voice. Files are saved in your Music folder, and the details of each file say it was made by AI.</p>';
    if (!s.installed) {
      html += d ? `<div class="progress"><div style="width:${Math.min(100, Math.round(((d.loaded || 0) / (d.total || 1)) * 100))}%"></div></div><span class="muted small">${d.loaded >= d.total ? 'Checking it…' : `Downloading… ${gb(d.loaded || 0)} of ${gb(d.total)}`}</span>`
        : `<div class="row"><button class="btn" type="button" data-vc="install">Install (${gb(s.bytes)} download)</button></div>`;
    } else {
      html += s.voices.map((v) => `<div class="row"><b>${esc(v.name)}</b><span class="muted small">added ${new Date(v.at).toLocaleDateString()}</span><button class="btn small" type="button" data-vc="remove" data-id="${v.id}" aria-label="Delete the voice ${esc(v.name)}">Delete</button></div>`).join('');
      if (U.adding) html += addPanel();
      else {
        html += voicePartInstalled() ? `<div class="row"><button class="btn${s.voices.length ? ' small' : ' primary'}" type="button" data-vc="add">${s.voices.length ? 'Add another voice' : 'Add my voice'}</button></div>`
          : '<p class="small">To add a voice, first install Voice, above: Scorpion listens to what you read.</p>';
        if (s.voices.length) html += makePanel(s.voices);
      }
      html += '<div class="row"><button class="btn small" type="button" data-vc="uninstall">Uninstall voice copying</button></div>';
    }
    box.innerHTML = html;
    if (focus) { const el = document.getElementById(focus.id); el?.focus(); try { if (focus.at !== null) el?.setSelectionRange?.(focus.at, focus.at); } catch { /* not a text box */ } }
  }

  async function refresh() { U.status = await api.voiceCopyStatus(); render(); }
  function stopRecording() { return recorder.active ? recorder.stop() : new Float32Array(0); }

  const act = {
    async install() {
      U.download = { loaded: 0, total: U.status.bytes };
      render();
      try { U.status = await api.voiceCopyInstall(); toast('Voice copying is installed.'); } catch (err) { toast(`Voice copying could not be installed: ${errText(err)}`, 8000); }
      U.download = null;
      render();
    },
    async uninstall() {
      if (!confirm('Remove voice copying? The voices you added are kept, and you can install it again.')) return;
      U.status = await api.voiceCopyUninstall();
      render();
    },
    async add() {
      U.adding = { ...(await api.voiceCopyPassage()), recording: false, busy: false, error: '' };
      render();
      document.getElementById('vc-label')?.focus();
      box.querySelector('.vc-add')?.scrollIntoView({ block: 'nearest' });
    },
    'cancel-add'() { stopRecording(); U.adding = null; render(); },
    async record() {
      if (!U.draft.label.trim()) { U.adding.error = 'Give the voice a name first.'; render(); return; }
      beforeRecording();
      const mine = U.adding;
      mine.error = '';
      try {
        if (!(await api.micAccess())) throw new Error('The microphone is not allowed. Allow it in your computer\'s settings.');
        // The whole reading as it is: nothing cut or filtered, the copy is made from it.
        await recorder.start({ vad: false, voiceFocus: false, onLevel: (l) => { const bar = box.querySelector('.vc-level i'); if (bar) bar.style.width = `${Math.min(100, Math.round(l * 600))}%`; } });
        if (U.adding !== mine) { stopRecording(); return; }
        mine.recording = true;
      } catch (err) { mine.error = `The microphone could not be used: ${errText(err)}`; }
      render();
    },
    async done() {
      const pcm = stopRecording();
      const mine = U.adding;
      mine.recording = false; mine.busy = true;
      render();
      try {
        U.status = await api.voiceCopyAdd({ passageId: mine.id, name: U.draft.label, pcm });
        U.adding = null;
        U.draft.label = '';
        toast('Your voice is ready.');
      } catch (err) {
        // The same text can be read again; an old one is replaced.
        mine.busy = false;
        mine.error = errText(err);
        if (/no longer valid/.test(mine.error)) Object.assign(mine, await api.voiceCopyPassage());
      }
      render();
    },
    async remove(e) {
      const v = U.status.voices.find((x) => x.id === e.dataset.id);
      if (!v || !confirm(`Delete the voice ${v.name}? Its recording is removed from this computer. Files already made with it stay.`)) return;
      U.status = await api.voiceCopyRemove(v.id);
      render();
    },
    async make() {
      const { text, name } = U.draft;
      if (!text.trim()) { toast('Type or paste the text first.'); return; }
      const voice = document.getElementById('vc-voice').value;
      U.make = { done: 0, total: 0 };
      U.last = null;
      render();
      try { U.last = await api.voiceCopyMake({ text, name, voice }); toast('The audio file is ready.'); } catch (err) { toast(errText(err), 8000); }
      U.make = null;
      render();
    },
    stop() { api.voiceCopyStop(); },
    play() { api.voiceCopyOpen(false); },
    reveal() { api.voiceCopyOpen(true); },
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-vc]');
    if (b) Promise.resolve(act[b.dataset.vc]?.(b)).catch((err) => toast(errText(err), 8000));
  });
  box.addEventListener('input', (e) => {
    const key = { 'vc-text': 'text', 'vc-name': 'name', 'vc-label': 'label', 'vc-voice': 'voice' }[e.target.id];
    if (!key) return;
    U.draft[key] = e.target.value;
    if (key === 'text') document.getElementById('vc-estimate').textContent = estimate(e.target.value);
  });
  api.onVoiceCopy((p) => {
    if (p.phase === 'download' && U.download && !p.done) U.download = p;
    else if (p.phase === 'speech' && U.make) U.make = p;
    else return;
    if (S.view === 'settings') render();
  });
  return {
    refresh: () => (S.lite === true ? null : refresh().catch(() => {})), // Scorpion Voice doesn't have it (hidden in styles.css)
    // Leaving Settings closes the microphone.
    leave() { if (U.adding?.recording) { stopRecording(); U.adding.recording = false; } },
  };
}
