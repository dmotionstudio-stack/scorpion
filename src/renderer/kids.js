// The kids screen: Scorpy, a friendly face, greets the child by name; four big
// picture tiles (Ask me, Homework, Stories, Quiz); suggestion chips; a large
// microphone and a rounded text box; replies read aloud. A countdown shows
// the time left today and a "see you tomorrow" screen when it runs out. The
// Grown-ups button opens the parent zone with the PIN (or the owner's face).
// Everything that matters is enforced in the main process (kids.js there);
// this page only shows it.
import { Recorder, Speaker } from './voice.js';
import { FaceCam } from './facecam.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const TILES = [
  { id: 'ask', label: 'Ask me', icon: '💬', color: 'sky', hello: 'Ask me anything! What are you curious about?' },
  { id: 'homework', label: 'Homework', icon: '📚', color: 'leaf', hello: 'Homework time! Tell me the question, and we\'ll figure it out together.' },
  { id: 'stories', label: 'Stories', icon: '📖', color: 'sun', hello: 'Let\'s make up a story together! Who should it be about?' },
  { id: 'quiz', label: 'Quiz', icon: '⭐', color: 'berry', hello: 'Quiz time! Pick a topic and I\'ll ask you three questions.' },
  { id: 'maths', label: 'Maths', icon: '➗', color: 'teal', hello: "Maths time! I'll ask, you think. A mistake is just a step on the way." },
  { id: 'spelling', label: 'Spelling', icon: '🔤', color: 'coral', hello: "Spelling time! I'll say a word. Type it, and I'll help if it's tricky." },
  { id: 'pictures', label: 'Pictures', icon: '🎨', color: 'grape', hello: 'Let\'s make a picture! Tell me what to paint.' },
];
const CHIPS = {
  ask: ['Why is the sky blue?', 'How do volcanoes work?', 'Tell me a fun fact', 'What do whales eat?'],
  homework: ['Help me with fractions', 'Check my spelling', 'How do I start my essay?', 'What is a noun?'],
  stories: ['A dragon who is scared of the dark', 'A space adventure', 'A talking cat detective', 'You choose!'],
  quiz: ['Animals', 'Space', 'Maths', 'Dinosaurs'],
  maths: [{ label: '💡 Hint', action: 'hint' }, { label: '⏭️ Another one', action: 'next' }],
  spelling: [{ label: '🔊 Say it again', action: 'again' }, { label: '💡 Hint', action: 'hint' }, { label: '⏭️ Another word', action: 'next' }],
  pictures: ['A cat astronaut on the moon', 'A dragon having a picnic', 'An underwater castle', 'A robot dog in the park'],
};

const PRACTICE = ['maths', 'spelling'];
const SCORPY = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <defs><radialGradient id="scorpy-g" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#ffe9a8"/><stop offset=".55" stop-color="#ffb347"/><stop offset="1" stop-color="#ff7a59"/></radialGradient></defs>
  <circle class="scorpy-glow" cx="60" cy="60" r="56"/>
  <circle cx="60" cy="60" r="48" fill="url(#scorpy-g)"/>
  <g class="scorpy-eyes"><ellipse cx="44" cy="54" rx="6" ry="8" fill="#2b2140"/><ellipse cx="76" cy="54" rx="6" ry="8" fill="#2b2140"/>
  <circle cx="46" cy="51" r="2.2" fill="#fff"/><circle cx="78" cy="51" r="2.2" fill="#fff"/></g>
  <circle cx="34" cy="68" r="5" fill="#ff8fa3" opacity=".6"/><circle cx="86" cy="68" r="5" fill="#ff8fa3" opacity=".6"/>
  <path class="scorpy-mouth" d="M46 72 Q60 84 74 72" fill="none" stroke="#2b2140" stroke-width="4" stroke-linecap="round"/>
</svg>`;

export async function startKids({ api, errText }) {
  document.body.classList.add('kids-on');
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'kids.css';
  document.head.append(link);

  let K = await api.kidsStatus();
  let activity = 'ask';
  let threadId = null;
  let busy = false;
  let reply = null; // the bubble being written
  let speakOn = true;
  const recorder = new Recorder();
  const speaker = new Speaker((text) => api.speak(text));

  const root = document.createElement('div');
  root.className = 'kids';
  root.id = 'kids';
  root.innerHTML = `
    <header class="kids-top">
      <div class="kids-badges">
        <span class="kids-badge safe">🛡️ Safe mode</span>
        <span class="kids-badge time" id="kids-time"></span>
        <span class="kids-badge offline">📴 Works without the internet</span>
      </div>
      <button class="kids-grownups" id="kids-grownups" type="button">🔒 Grown-ups</button>
    </header>
    <section class="kids-hero">
      <div class="scorpy" id="scorpy">${SCORPY}</div>
      <div class="kids-hello"><h1 id="kids-greet"></h1><p id="kids-sub">What do you want to do today?</p></div>
    </section>
    <nav class="kids-tiles" aria-label="What to do">
      ${TILES.map((t) => `<button type="button" class="kids-tile ${t.color}" data-activity="${t.id}"><span class="kids-tile-icon">${t.icon}</span><span>${t.label}</span></button>`).join('')}
    </nav>
    <section class="kids-chat" id="kids-chat" aria-live="polite"></section>
    <div class="kids-chips" id="kids-chips"></div>
    <form class="kids-composer" id="kids-composer" autocomplete="off">
      <button type="button" class="kids-mic" id="kids-mic" aria-label="Talk to Scorpy">🎤</button>
      <input class="kids-input" id="kids-input" maxlength="500" placeholder="Type here, or press the microphone and talk" aria-label="Your message">
      <button type="submit" class="kids-send" id="kids-send" aria-label="Send">➤</button>
      <button type="button" class="kids-speak" id="kids-speak" aria-pressed="true" aria-label="Read answers aloud">🔊</button>
    </form>
    <div class="kids-over hidden" id="kids-bye" role="dialog" aria-modal="true" aria-labelledby="kids-bye-title">
      <div class="kids-card">
        <div class="scorpy sleepy">${SCORPY}</div>
        <h2 id="kids-bye-title"></h2>
        <p>That's all the screen time for today. Great job! See you tomorrow 🌙</p>
        <button class="kids-small" type="button" data-grownups>🔒 Grown-ups</button>
      </div>
    </div>
    <div class="kids-over hidden" id="kids-gate" role="dialog" aria-modal="true" aria-labelledby="kids-gate-title">
      <form class="kids-card" id="kids-gate-form" autocomplete="off">
        <h2 id="kids-gate-title">Grown-ups only</h2>
        <video id="kids-gate-video" class="kids-gate-video hidden" muted playsinline></video>
        <p class="kids-muted" id="kids-gate-note">Type the PIN.</p>
        <input id="kids-gate-pin" class="kids-input pin" type="password" inputmode="numeric" maxlength="8" aria-label="PIN" autocomplete="new-password">
        <div class="kids-row"><button class="kids-small" type="button" id="kids-gate-cancel">Cancel</button><button class="kids-small primary" type="submit">Open</button></div>
      </form>
    </div>
    <div class="kids-over hidden" id="kids-parent" role="dialog" aria-modal="true" aria-labelledby="kids-parent-title">
      <div class="kids-card wide">
        <div class="kids-row spread"><h2 id="kids-parent-title">Grown-ups</h2><button class="kids-small" type="button" id="kids-parent-close">Done</button></div>
        <div class="kids-grid">
          <label>Child's first name<input id="kp-name" class="kids-field" maxlength="30"></label>
          <label>Age level<select id="kp-age" class="kids-field"><option value="8">8</option><option value="9">9</option><option value="10">10</option></select></label>
          <label>Time each day<select id="kp-minutes" class="kids-field">
            <option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">1 hour</option>
            <option value="90">1½ hours</option><option value="120">2 hours</option><option value="0">No limit</option></select></label>
        </div>
        <div class="kids-row"><span id="kp-left" class="kids-muted"></span><button class="kids-small" type="button" id="kp-extend">+15 minutes today</button></div>
        <ul class="kids-rules">
          <li>✅ Internet search: off</li><li>✅ Files and terminal: hidden</li><li>✅ Cloud models and connections: off</li><li>✅ Remembers only a first name and interests</li>
        </ul>
        <h3>Learning</h3>
        <div class="kids-progress" id="kp-progress"></div>
        <h3>Pictures</h3>
        <div class="kids-row spread"><span id="kp-pic-status" class="kids-muted"></span><span class="kids-row"><button class="kids-small" type="button" id="kp-pic-install">Install</button><button class="kids-small" type="button" id="kp-pic-remove">Remove</button></span></div>
        <div class="kids-gallery" id="kp-gallery"></div>
        <h3>Chat history</h3>
        <div class="kids-history" id="kp-history"></div>
        <div class="kids-row spread">
          <button class="kids-small" type="button" id="kp-forget">Forget what Scorpy remembers</button>
          <button class="kids-small danger" type="button" id="kp-off">Turn off Kids mode</button>
        </div>
      </div>
    </div>`;
  document.body.append(root);

  // ---- the screen ----
  function renderStatus() {
    $('#kids-greet').textContent = K.name ? `Hi, ${K.name}! I'm Scorpy.` : 'Hi! I\'m Scorpy.';
    $('#kids-time').textContent = K.minutesLeft == null ? '⏱️ No time limit' : `⏱️ ${K.minutesLeft} min left today`;
    $('#kids-time').classList.toggle('low', K.minutesLeft != null && K.minutesLeft <= 5);
    $('#kids-bye-title').textContent = K.name ? `Bye for now, ${K.name}!` : 'Bye for now!';
    $('#kids-bye').classList.toggle('hidden', !K.timeUp || !$('#kids-parent').classList.contains('hidden'));
    if (K.timeUp) { speaker.stop(); if (recorder.active) recorder.stop(); }
  }
  function renderChips() {
    $('#kids-chips').innerHTML = CHIPS[activity].map((c) => (typeof c === 'string' ? `<button type="button" class="kids-chip">${esc(c)}</button>` : `<button type="button" class="kids-chip" data-action="${c.action}">${esc(c.label)}</button>`)).join('');
    for (const b of root.querySelectorAll('.kids-tile')) b.classList.toggle('on', b.dataset.activity === activity);
  }
  const setFace = (state) => { $('#scorpy').dataset.state = state; };
  function bubble(who, text) {
    const el = document.createElement('div');
    el.className = `kids-bubble ${who}`;
    el.textContent = text;
    $('#kids-chat').append(el);
    el.scrollIntoView({ block: 'end', behavior: 'smooth' });
    return el;
  }
  // Replies are plain text for a child: the Markdown marks the model may add are dropped.
  const plain = (s) => s.replace(/```[\s\S]*?```/g, '').replace(/[*_#`>]+/g, '').replace(/\n{3,}/g, '\n\n');

  async function choose(id, { greet = true } = {}) {
    activity = id;
    renderChips();
    speaker.stop();
    // A new tile is a new chat (made with the first message); an answer still
    // being written for the old one stops.
    if (busy && threadId) api.kidsStop(threadId).catch(() => {});
    $('#kids-chat').innerHTML = '';
    threadId = null;
    reply = null;
    if (greet) {
      const hello = TILES.find((t) => t.id === id).hello;
      bubble('from-scorpy', hello);
      if (speakOn && K.voice) speaker.say(hello);
    }
    if (PRACTICE.includes(id)) nextQuestion();
  }

  async function send(text, { spoken = false } = {}) {
    text = String(text || '').trim();
    if (!text || busy || K.timeUp) return;
    if (activity === 'pictures') { paint(text); return; }
    if (PRACTICE.includes(activity)) { answer(text); return; }
    if (!K.model) { bubble('from-scorpy', 'I need a grown-up to set me up first (a model in Scorpion\'s Settings).'); return; }
    if (!threadId) {
      try { threadId = (await api.kidsStart(activity)).id; } catch (err) { bubble('from-scorpy', errText(err)); return; }
    }
    speaker.stop();
    bubble('from-kid', text);
    busy = true;
    setFace('thinking');
    $('#kids-input').value = '';
    const mine = bubble('from-scorpy', '…');
    mine.dataset.raw = '';
    reply = mine;
    try {
      const r = await api.kidsSend({ threadId, text, spoken });
      if (!r.ok && r.error) mine.textContent = /time is up/i.test(r.error) ? 'Time\'s up for today!' : 'Oops, something went wrong. Let\'s try again!';
    } catch (err) {
      mine.textContent = errText(err);
    } finally {
      busy = false;
      if (!speaker.busy) setFace('idle');
      if (mine.dataset.raw === '' && mine.textContent === '…') mine.textContent = 'Hmm, I\'m not sure. Can you ask me another way?';
      if (reply === mine) { speaker.flush(); reply = null; }
    }
  }

  api.onChatEvent((ev) => {
    if (ev.threadId !== threadId || !reply) return;
    if (ev.type === 'text') {
      reply.dataset.raw += ev.delta;
      reply.textContent = plain(reply.dataset.raw).trimStart() || '…';
      reply.scrollIntoView({ block: 'end' });
      if (speakOn && K.voice) { setFace('talking'); speaker.feed(ev.delta.replace(/[*_#`>]+/g, '')); }
    }
  });
  speaker.onIdle = () => { if (!busy) setFace('idle'); };

  // ---- voice first: one big button ----
  async function listen() {
    if (busy || K.timeUp) return;
    if (!K.voice) { bubble('from-scorpy', 'Talking needs Scorpion\'s voice. Ask a grown-up to turn it on in Settings. You can type for now!'); return; }
    if (recorder.active) { finish(recorder.stop()); return; }
    speaker.stop();
    try {
      await recorder.start({ onEnd: finish });
      $('#kids-mic').classList.add('on');
      setFace('listening');
    } catch {
      bubble('from-scorpy', 'I can\'t hear you. Is the microphone on? You can type instead.');
    }
  }
  async function finish(pcm) {
    $('#kids-mic').classList.remove('on');
    setFace('thinking');
    let text = '';
    try { text = (await api.transcribe(pcm)).trim(); } catch { /* said below */ }
    if (!text) { setFace('idle'); bubble('from-scorpy', 'I didn\'t catch that. Try again?'); return; }
    send(text, { spoken: true });
  }

  // ---- the parent zone ----
  let cam = null;
  function closeGate() {
    cam?.stop();
    cam = null;
    $('#kids-gate').classList.add('hidden');
    $('#kids-gate-video').classList.add('hidden');
  }
  function openGate() {
    $('#kids-gate').classList.remove('hidden');
    $('#kids-gate-pin').value = '';
    $('#kids-gate-note').textContent = K.faceReady ? 'Look at the camera, or type the PIN.' : 'Type the PIN.';
    $('#kids-gate-pin').focus();
    if (!K.faceReady) return;
    $('#kids-gate-video').classList.remove('hidden');
    cam = new FaceCam();
    cam.start({
      video: $('#kids-gate-video'), reason: 'lock', fps: 3,
      analyze: (frame) => api.kidsParentFace(frame),
      onUpdate: (_tracks, res) => { if (res?.open) { closeGate(); openParent(); } },
    }).catch(() => { $('#kids-gate-video').classList.add('hidden'); $('#kids-gate-note').textContent = 'Type the PIN.'; });
  }
  $('#kids-gate-form').onsubmit = async (e) => {
    e.preventDefault();
    const r = await api.kidsParentPin($('#kids-gate-pin').value).catch(() => ({ wrong: true }));
    $('#kids-gate-pin').value = '';
    if (r.wrong || !r.parentOpen) { $('#kids-gate-note').textContent = 'That\'s not the PIN.'; return; }
    K = r;
    closeGate();
    openParent();
  };
  $('#kids-gate-cancel').onclick = closeGate;

  async function openParent() {
    speaker.stop();
    $('#kids-parent').classList.remove('hidden');
    renderStatus();
    $('#kp-name').value = K.name;
    $('#kp-age').value = String(K.age);
    $('#kp-minutes').value = [...$('#kp-minutes').options].some((o) => o.value === String(K.dailyMinutes)) ? String(K.dailyMinutes) : '60';
    renderParentTime();
    renderPictures();
    renderGallery();
    renderProgress();
    renderHistory(await api.kidsHistory().catch(() => []));
  }
  function renderParentTime() {
    $('#kp-left').textContent = K.minutesLeft == null ? 'No time limit.' : `${K.minutesLeft} minutes left today.`;
  }
  function renderHistory(list) {
    const count = (n) => `${n} message${n === 1 ? '' : 's'}`;
    const when = (t) => new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    $('#kp-history').innerHTML = list.length ? list.map((t) => `<details><summary>${esc(t.title)} · ${esc(when(t.updatedAt))} · ${count(t.messages.filter((m) => m.role === 'user').length)}</summary>
      ${t.messages.map((m) => `<p class="${m.role === 'user' ? 'from-kid' : 'from-scorpy'}"><b>${m.role === 'user' ? esc(K.name || 'Child') : 'Scorpy'}:</b> ${esc(m.text)}</p>`).join('')}</details>`).join('')
      : '<p class="kids-muted">No chats yet.</p>';
  }
  const saveParent = async () => {
    try { K = await api.kidsSave({ name: $('#kp-name').value, age: Number($('#kp-age').value), dailyMinutes: Number($('#kp-minutes').value) }); } catch (err) { alert(errText(err)); }
    renderParentTime();
  };
  $('#kp-name').onchange = saveParent;
  $('#kp-age').onchange = saveParent;
  $('#kp-minutes').onchange = saveParent;
  $('#kp-extend').onclick = async () => { K = await api.kidsExtend(15).catch((err) => { alert(errText(err)); return K; }); renderParentTime(); };
  $('#kp-forget').onclick = async () => { if (confirm('Forget the name and interests Scorpy remembers?')) await api.kidsClearMemory().catch((err) => alert(errText(err))); };
  $('#kp-off').onclick = async () => {
    if (!confirm('Turn off Kids mode? Scorpion opens as usual from now on.')) return;
    try { await api.kidsEnable({ on: false }); location.reload(); } catch (err) { alert(errText(err)); }
  };
  $('#kids-parent-close').onclick = async () => {
    K = await api.kidsParentClose().catch(() => K);
    $('#kids-parent').classList.add('hidden');
    renderStatus();
  };

  // ---- wiring ----
  root.querySelector('.kids-tiles').onclick = (e) => { const b = e.target.closest('[data-activity]'); if (b) choose(b.dataset.activity); };
  $('#kids-chips').onclick = (e) => {
    const b = e.target.closest('.kids-chip');
    if (!b) return;
    const action = b.dataset.action;
    if (action) practiceAction(action); else send(b.textContent);
  };
  $('#kids-composer').onsubmit = (e) => { e.preventDefault(); send($('#kids-input').value); };
  $('#kids-mic').onclick = listen;
  $('#kids-speak').onclick = () => {
    speakOn = !speakOn;
    if (!speakOn) speaker.stop();
    $('#kids-speak').textContent = speakOn ? '🔊' : '🔇';
    $('#kids-speak').setAttribute('aria-pressed', String(speakOn));
  };
  $('#kids-grownups').onclick = openGate;
  root.querySelector('[data-grownups]').onclick = openGate;
  // ---- maths and spelling: questions and answers live in the main process (practice.js) ----
  let question = null; // what's on screen: { skill, card }
  const stars = (r) => `⭐ ${r.stars}  ·  Level ${r.level} of ${r.maxLevel}`;
  async function nextQuestion() {
    const skill = activity;
    let r;
    try { r = await api.kidsPracticeNext(skill); } catch (err) { bubble('from-scorpy', errText(err)); return; }
    if (!r.ok) { bubble('from-scorpy', "Time's up for today!"); return; }
    const card = document.createElement('div');
    card.className = 'kids-question';
    const q = r.question;
    card.innerHTML = `<div class="kids-level">${esc(stars(r))}</div>
      <div class="kids-q">${skill === 'spelling' ? `<span class="kids-clue">${esc(q.clue)}</span>${esc(q.prompt).replace('___', `<span class="kids-gap">${'_ '.repeat(q.length).trim()}</span>`)}` : esc(q.prompt)}</div>`;
    $('#kids-chat').append(card);
    card.scrollIntoView({ block: 'end', behavior: 'smooth' });
    question = { skill, card, speak: q.speak };
    if (skill === 'spelling' && speakOn && K.voice) speaker.say(q.speak);
    $('#kids-input').placeholder = skill === 'maths' ? 'Type your answer' : 'Type the word';
    $('#kids-input').focus();
  }
  async function answer(text) {
    if (!question || question.skill !== activity) { await nextQuestion(); return; }
    bubble('from-kid', text);
    $('#kids-input').value = '';
    let r;
    try { r = await api.kidsPracticeAnswer({ skill: activity, text }); } catch (err) { bubble('from-scorpy', errText(err)); return; }
    if (!r.ok) { bubble('from-scorpy', "Time's up for today!"); return; }
    let say;
    if (r.correct) {
      say = r.leveledUp ? `Yes! And you moved up to level ${r.level}! 🎉` : r.note || pick(['Yes! Well done! ⭐', "That's right! Great thinking!", 'You got it! ⭐']);
      bubble('from-scorpy', say);
      question.card.querySelector('.kids-level').textContent = stars(r);
      question = null;
      setFace('talking');
      setTimeout(() => { setFace('idle'); if (!K.timeUp) nextQuestion(); }, 1400);
    } else if (r.retry) {
      say = `${/^(Nearly|So close|Close|You have all)/.test(r.hint) ? '' : 'Not quite. '}${r.hint} Have another go!`;
      bubble('from-scorpy', say);
    } else {
      say = `That one was tricky. The answer is ${r.reveal}. ${r.why}${r.levelDown ? " Let's try some easier ones for a bit." : ' Mistakes help us learn!'}`;
      bubble('from-scorpy', say);
      question = null;
      setTimeout(() => { if (!K.timeUp) nextQuestion(); }, 2600);
    }
    if (speakOn && K.voice) speaker.say(say);
  }
  async function practiceAction(action) {
    if (action === 'next') { question = null; await nextQuestion(); return; }
    if (!question) return;
    if (action === 'again') { if (K.voice) speaker.say(question.speak); return; }
    if (action === 'hint') {
      const r = await api.kidsPracticeHint(activity).catch(() => ({ ok: false }));
      if (r.ok) { bubble('from-scorpy', `💡 ${r.hint}`); if (speakOn && K.voice) speaker.say(r.hint); }
    }
  }
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  // ---- pictures: Scorpy paints what the child describes (pictures.js) ----
  const PICTURE_SAYS = {
    word: 'Hmm, let\'s paint something else! How about an animal, a place, or a friendly monster?',
    unsafe: 'Oops, that one didn\'t come out right. Let\'s try a different idea!',
    install: 'A grown-up needs to set up my paint box first (Grown-ups, then Pictures).',
    long: 'That\'s a lot of words! Can you tell me in one short sentence?',
    time: 'Time\'s up for today!',
    empty: 'What should I paint?',
  };
  let painting = null;
  async function paint(text, { seed } = {}) {
    speaker.stop();
    if (seed === undefined) bubble('from-kid', text);
    busy = true;
    setFace('thinking');
    $('#kids-input').value = '';
    const card = document.createElement('div');
    card.className = 'kids-picture painting';
    card.innerHTML = '<div class="kids-paint-wait"><span>🖌️ Painting…</span><div class="kids-paint-bar"><i></i></div></div>';
    $('#kids-chat').append(card);
    card.scrollIntoView({ block: 'end', behavior: 'smooth' });
    painting = card;
    try {
      const r = await api.kidsPicture({ prompt: text, seed });
      if (!r.ok) {
        card.remove();
        const say = PICTURE_SAYS[r.reason] || PICTURE_SAYS.unsafe;
        bubble('from-scorpy', say);
        if (speakOn && K.voice) speaker.say(say);
        return;
      }
      card.classList.remove('painting');
      card.innerHTML = '';
      const img = new Image();
      img.src = r.url;
      img.alt = text;
      const caption = document.createElement('p');
      caption.textContent = text;
      const row = document.createElement('div');
      row.className = 'kids-row';
      row.innerHTML = '<button type="button" class="kids-small primary" data-again>🔁 Make another</button><button type="button" class="kids-small" data-change>✏️ Change it</button>';
      // Make another: the same idea with new noise, so a different picture.
      row.querySelector('[data-again]').onclick = () => { if (!busy) paint(text, { seed: (r.seed + 1 + Math.floor(Math.random() * 1e6)) % 2147483647 }); };
      row.querySelector('[data-change]').onclick = () => { $('#kids-input').value = text; $('#kids-input').focus(); };
      card.append(img, caption, row);
      img.onload = () => card.scrollIntoView({ block: 'end', behavior: 'smooth' });
      if (speakOn && K.voice) speaker.say('Ta-da! Here\'s your picture!');
    } catch (err) {
      card.remove();
      bubble('from-scorpy', /already painting/i.test(errText(err)) ? 'One picture at a time! I\'m still painting.' : 'Oops, my paint brush slipped. Let\'s try again!');
    } finally {
      busy = false;
      painting = null;
      if (!speaker.busy) setFace('idle');
    }
  }
  api.onKidsPictureStep?.(({ step, of }) => {
    const bar = painting?.querySelector('.kids-paint-bar i');
    if (bar) bar.style.width = `${Math.round((step / of) * 100)}%`;
  });

  // The parent zone's Pictures section: install, remove, and what was made.
  function renderPictures(p = K.pictures) {
    if (!p) return;
    const gb = (n) => `${(n / 1024 ** 3).toFixed(1)} GB`;
    $('#kp-pic-status').textContent = p.installing || p.progress
      ? `Downloading… ${p.progress ? Math.floor((p.progress.loaded / p.progress.total) * 100) : 0}%`
      : p.ready ? `Installed. Scorpy paints pictures on this computer and checks each one before your child sees it.`
        : `Not installed. A one-time download of ${gb(p.bytes)}; pictures are made and checked on this computer.`;
    $('#kp-pic-install').hidden = p.ready || p.installing;
    $('#kp-pic-remove').hidden = !p.installed || p.installing;
  }
  async function renderProgress() {
    const p = await api.kidsProgress().catch(() => ({}));
    const row = (name, s) => (s
      ? `<div><b>${name}</b>: level ${s.level} of ${s.maxLevel}, ${s.stars} star${s.stars === 1 ? '' : 's'}, ${s.accuracy ?? 0}% right first or second try${s.struggles.length ? `. Needs practice: ${s.struggles.map((t) => esc(t.topic)).join(', ')}` : ''}</div>`
      : `<div><b>${name}</b>: not started</div>`);
    $('#kp-progress').innerHTML = row('Maths', p.maths) + row('Spelling', p.spelling);
  }
  async function renderGallery() {
    const list = await api.kidsPictureHistory().catch(() => []);
    $('#kp-gallery').innerHTML = list.length
      ? list.map((p) => `<figure><img src="${p.url}" alt=""><figcaption>${esc(p.prompt)}</figcaption></figure>`).join('')
      : '<p class="kids-muted">No pictures yet.</p>';
  }
  $('#kp-pic-install').onclick = async () => {
    $('#kp-pic-install').hidden = true;
    try { K.pictures = await api.kidsInstallPictures(); } catch (err) { alert(errText(err)); }
    renderPictures();
  };
  $('#kp-pic-remove').onclick = async () => {
    if (!confirm('Remove the picture maker? Your child\'s pictures stay.')) return;
    K.pictures = await api.kidsUninstallPictures().catch(() => K.pictures);
    renderPictures();
  };
  api.onKidsPicturesProgress?.((p) => { K.pictures = p; renderPictures(); });

  api.onKidsStatus((k) => { K = { ...K, ...k }; renderStatus(); if (!$('#kids-parent').classList.contains('hidden')) renderParentTime(); });
  // The minutes left, kept fresh even when no event comes (another day began).
  setInterval(async () => { K = await api.kidsStatus().catch(() => K); renderStatus(); }, 60_000);

  renderStatus();
  setFace('idle');
  await choose('ask', { greet: false });
  const hi = K.name ? `Hi ${K.name}! What do you want to do today?` : 'Hi! What do you want to do today?';
  bubble('from-scorpy', hi);
  if (K.voice) { api.warmVoice?.(); if (!K.timeUp) setTimeout(() => speaker.say(hi), 600); }
}
