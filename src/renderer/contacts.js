// Contacts in their own window: an A–Z list with search on the left, the
// chosen contact on the right, and an add/edit form in its place. Everything
// is kept on this computer (contacts:list / contacts:save), so it works with
// no network and no account.
import { cleanContacts, detailHtml, formHtml, groupByLetter, listHtml, normalize, searchContacts, upsert, remove, validate } from './contacts-core.js';

const api = window.scorpion;
const $ = (s) => document.querySelector(s);
const say = (t) => { $('#status').textContent = t || ''; };

const C = { list: [], selectedId: '', query: '', mode: 'view', draft: null, errors: {} };

const selected = () => C.list.find((c) => c.id === C.selectedId) || null;

function renderList() {
  const shown = searchContacts(C.list, C.query);
  $('#list').innerHTML = listHtml(groupByLetter(shown), C.selectedId);
  const n = C.list.length;
  const m = shown.length;
  say(C.query ? `${m} of ${n} shown` : `${n} contact${n === 1 ? '' : ''}${n === 1 ? '' : 's'}`);
}

function renderDetail() {
  const box = $('#detail');
  if (C.mode === 'new' || C.mode === 'edit') { box.innerHTML = formHtml(C.draft, C.errors); focusFirstError(); }
  else box.innerHTML = detailHtml(selected());
}

function render() { renderList(); renderDetail(); }

function focusFirstError() {
  const first = C.errors.name ? 'name' : C.errors.email ? 'email' : C.errors.phone ? 'phone' : 'name';
  const el = $(`#edit [name="${first}"]`);
  if (el) { el.focus(); if (!Object.keys(C.errors).length) el.select?.(); }
}

async function save(list) {
  C.list = cleanContacts(list);
  try { await api.contactsSave(C.list); } catch (err) { say(err?.message || 'Could not save.'); }
}

function startNew() { C.mode = 'new'; C.draft = { id: '', name: '', phone: '', email: '', notes: '', photo: '' }; C.errors = {}; renderDetail(); }
function startEdit() { const c = selected(); if (!c) return; C.mode = 'edit'; C.draft = { ...c }; C.errors = {}; renderDetail(); }
function cancel() { C.mode = 'view'; C.draft = null; C.errors = {}; renderDetail(); }

function readForm() {
  const f = $('#edit');
  const val = (n) => f.elements[n]?.value || '';
  return { id: C.draft?.id || '', name: val('name'), phone: val('phone'), email: val('email'), notes: val('notes'), photo: C.draft?.photo || '' };
}

async function submit() {
  const fields = readForm();
  const { ok, errors } = validate(fields);
  if (!ok) { C.errors = errors; C.draft = fields; renderDetail(); return; }
  const c = normalize(fields, fields.id || undefined);
  await save(upsert(C.list, c));
  C.selectedId = c.id;
  C.mode = 'view';
  C.draft = null;
  C.errors = {};
  render();
  say('Saved.');
}

async function del() {
  const c = C.mode === 'edit' ? C.draft : selected();
  if (!c || !c.id) { cancel(); return; }
  if (!confirm(`Delete ${c.name || 'this contact'}? This cannot be undone.`)) return;
  await save(remove(C.list, c.id));
  if (C.selectedId === c.id) C.selectedId = '';
  C.mode = 'view';
  C.draft = null;
  render();
  say('Contact deleted.');
}

// Turn a chosen image file into a small inline data URL (max 256px, no upload).
function pickPhoto() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/gif,image/webp';
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 256;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        if (C.draft) { C.draft = { ...readForm(), photo: canvas.toDataURL('image/jpeg', 0.85) }; renderDetail(); }
      };
      img.onerror = () => say('That image could not be read.');
      img.src = String(reader.result || '');
    };
    reader.onerror = () => say('That image could not be read.');
    reader.readAsDataURL(file);
  });
  input.click();
}

$('#new').addEventListener('click', startNew);
$('#search').addEventListener('input', (e) => { C.query = e.target.value; renderList(); });

$('#list').addEventListener('click', (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  C.selectedId = row.dataset.id;
  C.mode = 'view';
  C.draft = null;
  render();
});

$('#detail').addEventListener('click', (e) => {
  const act = e.target.closest('[data-do]')?.dataset.do;
  if (!act) return;
  if (act === 'edit') startEdit();
  else if (act === 'delete') del();
  else if (act === 'cancel') cancel();
  else if (act === 'photo') pickPhoto();
  else if (act === 'photo-clear') { C.draft = { ...readForm(), photo: '' }; renderDetail(); }
});

$('#detail').addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'edit') submit(); });

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (C.mode === 'new' || C.mode === 'edit')) { e.preventDefault(); cancel(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') window.close();
});

const theme = (s) => { if (s?.theme) document.documentElement.dataset.theme = s.theme; };
api.onSettingsChanged?.(theme);

(async () => {
  theme((await api.state().catch(() => null))?.settings);
  try { C.list = cleanContacts(await api.contactsList()); } catch { C.list = []; }
  render();
})();
