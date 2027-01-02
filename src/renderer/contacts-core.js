// Contacts (contacts.html): the parts with no page — storing, searching,
// sorting and turning a contact into HTML. Kept apart from the DOM so the
// tests can run it without a browser.

const MAX = { name: 120, phone: 60, email: 160, notes: 2000, photo: 1_500_000 };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const trim = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const onlyDigits = (s) => String(s ?? '').replace(/\D+/g, '');

// A loose check: an email has one @ with something either side and a dot after it.
export const validEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());
// A phone has at least a few digits (any punctuation around them is allowed).
export const validPhone = (s) => onlyDigits(s).length >= 3;

export function genId() {
  try { return globalThis.crypto.randomUUID(); } catch { /* older runtime */ }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// A photo is only kept when it is a reasonably small inline data: image.
const cleanPhoto = (p) => (typeof p === 'string' && /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(p) && p.length <= MAX.photo ? p : '');

// Tidy one set of fields into a stored contact (trims, clamps, drops anything unknown).
export function normalize(fields = {}, id) {
  return {
    id: id || (typeof fields.id === 'string' && fields.id) || genId(),
    name: trim(fields.name, MAX.name),
    phone: trim(fields.phone, MAX.phone),
    email: trim(fields.email, MAX.email),
    notes: String(fields.notes ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX.notes),
    photo: cleanPhoto(fields.photo),
  };
}

// What is wrong with these fields, if anything. A name is required; an email,
// when given, must look like one.
export function validate(fields = {}) {
  const errors = {};
  if (!trim(fields.name, MAX.name)) errors.name = 'A name is needed.';
  if (trim(fields.email, MAX.email) && !validEmail(fields.email)) errors.email = "That email doesn't look right.";
  if (trim(fields.phone, MAX.phone) && !validPhone(fields.phone)) errors.phone = 'A phone needs a few digits.';
  return { ok: Object.keys(errors).length === 0, errors };
}

// Add a new contact or replace the one with the same id; returns a fresh list.
export function upsert(list, contact) {
  const c = normalize(contact, contact.id);
  const at = list.findIndex((x) => x.id === c.id);
  if (at < 0) return [...list, c];
  const next = list.slice();
  next[at] = c;
  return next;
}

export const remove = (list, id) => list.filter((c) => c.id !== id);

// A contact the search matches: by name, email, or the digits of the phone.
export function matches(contact, query) {
  const q = String(query || '').trim().toLocaleLowerCase();
  if (!q) return true;
  const digits = onlyDigits(q);
  return contact.name.toLocaleLowerCase().includes(q)
    || contact.email.toLocaleLowerCase().includes(q)
    || contact.notes.toLocaleLowerCase().includes(q)
    || (digits.length > 0 && onlyDigits(contact.phone).includes(digits));
}

const byName = (a, b) => (a.name || '\uffff').localeCompare(b.name || '\uffff', undefined, { numeric: true, sensitivity: 'base' })
  || (a.email || '').localeCompare(b.email || '');

export const sortContacts = (list) => list.slice().sort(byName);
export const searchContacts = (list, query) => sortContacts(list.filter((c) => matches(c, query)));

// The section letter a contact falls under: its first letter, or # for names
// that don't start with one (and for the empty name).
export function letterOf(contact) {
  const ch = (contact.name || '').trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : '#';
}

// Contacts cut into [{ letter, items }] sections for the A–Z list: one section
// per letter with its names sorted inside, A–Z, and '#' (names that don't start
// with a letter) last.
export function groupByLetter(list) {
  const buckets = new Map();
  for (const c of list) {
    const letter = letterOf(c);
    if (!buckets.has(letter)) buckets.set(letter, []);
    buckets.get(letter).push(c);
  }
  const letters = [...buckets.keys()].sort((a, b) => (a === '#') - (b === '#') || a.localeCompare(b));
  return letters.map((letter) => ({ letter, items: sortContacts(buckets.get(letter)) }));
}

// Up to two initials for the avatar when there is no photo.
export function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}

const AVATARS = ['#3a8a5a', '#c06a44', '#5580aa', '#8a6bc0', '#c04f7e', '#b58a2a', '#3a9aa0', '#9a5a3a'];
// A steady colour per contact, picked from its id so it never changes.
export function avatarColor(id) {
  let h = 0;
  for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATARS[h % AVATARS.length];
}

// Sanitise an array loaded from disk: keep only valid-looking entries, each
// tidied and with an id, and drop ones with no name at all.
export function cleanContacts(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = normalize(item, typeof item.id === 'string' ? item.id : undefined);
    if (!c.name || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

const dark = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${Math.round((n >> 16 & 255) * .35)},${Math.round((n >> 8 & 255) * .35)},${Math.round((n & 255) * .35)})`;
};

// An avatar chip: the photo if there is one, otherwise initials on a colour.
export function avatarHtml(contact, size) {
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px`;
  if (contact.photo) return `<span class="avatar" style="${style}"><img src="${esc(contact.photo)}" alt=""></span>`;
  const bg = avatarColor(contact.id);
  return `<span class="avatar" style="${style};background:${bg};color:${dark(bg)}">${esc(initials(contact.name))}</span>`;
}

// Small inline icons (currentColor), so the page needs no icon font.
const ICONS = {
  phone: '<path d="M4 3h4l2 5-2.5 1.5a11 11 0 005 5L18 12l5 2v4a2 2 0 01-2 2A16 16 0 013 5a2 2 0 012-2z"/>',
  mail: '<path d="M3 5h18v14H3z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 6l9 7 9-7" fill="none" stroke="currentColor" stroke-width="2"/>',
  note: '<path d="M5 3h10l4 4v14H5z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11h8M8 15h8" stroke="currentColor" stroke-width="2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  trash: '<path d="M5 7h14M9 7V4h6v3M6 7l1 14h10l1-14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="4" fill="none" stroke="currentColor" stroke-width="2"/>',
  users: '<circle cx="9" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2 21a7 7 0 0114 0M17 5a4 4 0 010 7" fill="none" stroke="currentColor" stroke-width="2"/>',
};
export const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">${ICONS[name] || ''}</svg>`;

const sub = (c) => c.phone || c.email || '';

// The A–Z list (with letter headers) for the left pane.
export function listHtml(groups, selectedId) {
  if (!groups.length) return '<p class="empty" role="note">No contacts yet. Choose <b>New contact</b> to add one.</p>';
  return groups.map(({ letter, items }) => `<div class="group"><div class="letter" aria-hidden="true">${esc(letter)}</div>${items.map((c) => `<button type="button" class="row${c.id === selectedId ? ' on' : ''}" data-id="${esc(c.id)}" aria-pressed="${c.id === selectedId}">${avatarHtml(c, 30)}<span class="who"><span class="nm">${esc(c.name)}</span><span class="sub">${esc(sub(c))}</span></span></button>`).join('')}</div>`).join('');
}

const row = (name, label, valueHtml) => `<div class="field"><span class="flabel">${icon(name)}${esc(label)}</span><span class="fval">${valueHtml}</span></div>`;

// The right pane for a selected contact.
export function detailHtml(contact) {
  if (!contact) return `<div class="blank" role="note">${icon('users')}<p>Select a contact, or add a new one.</p></div>`;
  const c = contact;
  const fields = [
    c.phone && row('phone', 'Phone', `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>`),
    c.email && row('mail', 'Email', `<a href="mailto:${esc(c.email)}" class="accent">${esc(c.email)}</a>`),
    c.notes && row('note', 'Notes', `<span class="notes">${esc(c.notes).replace(/\n/g, '<br>')}</span>`),
  ].filter(Boolean);
  return `<div class="head">${avatarHtml(c, 60)}<div class="title"><h1>${esc(c.name)}</h1><p class="muted">${fields.length} field${fields.length === 1 ? '' : 's'}</p></div>`
    + `<span class="grow"></span><button type="button" class="btn" data-do="edit">${icon('edit')} Edit</button>`
    + `<button type="button" class="btn danger" data-do="delete">${icon('trash')} Delete</button></div>`
    + (fields.length ? `<div class="fields">${fields.join('')}</div>` : '<p class="empty">No phone, email or notes yet.</p>');
}

const input = (name, label, value, type = 'text', err = '') => `<label class="ff"><span class="ffl">${esc(label)}</span><input class="text" name="${name}" type="${type}" value="${esc(value)}" autocomplete="off"${name === 'name' ? ' required' : ''}></label><span class="err" data-err="${name}">${esc(err)}</span>`;

// The add / edit form (right pane). `contact` is the one being edited, or a
// blank one when adding; `errors` marks any field the last save rejected.
export function formHtml(contact, errors = {}) {
  const c = contact || { id: '', name: '', phone: '', email: '', notes: '', photo: '' };
  const adding = !c.id;
  const photo = c.photo
    ? `<span class="avatar big"><img src="${esc(c.photo)}" alt=""></span>`
    : `<span class="avatar big dashed">${icon('camera')}</span>`;
  return `<form id="edit" novalidate>`
    + `<div class="photo-row">${photo}<div class="photo-actions"><button type="button" class="btn small" data-do="photo">${c.photo ? 'Change photo' : 'Add photo'}</button>${c.photo ? '<button type="button" class="btn small" data-do="photo-clear">Remove</button>' : ''}<span class="muted small">Optional</span></div></div>`
    + `<div class="grid">${input('name', 'Name', c.name, 'text', errors.name)}${input('phone', 'Phone', c.phone, 'tel', errors.phone)}${input('email', 'Email', c.email, 'email', errors.email)}`
    + `<label class="ff notes-field"><span class="ffl">Notes</span><textarea class="text" name="notes" rows="3">${esc(c.notes)}</textarea></label></div>`
    + `<div class="form-actions"><button type="submit" class="btn primary">${adding ? 'Add contact' : 'Save'}</button><button type="button" class="btn" data-do="cancel">Cancel</button>`
    + `${adding ? '' : `<span class="grow"></span><button type="button" class="btn danger" data-do="delete">${icon('trash')} Delete</button>`}</div></form>`;
}
