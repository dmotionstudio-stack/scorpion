import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  avatarColor, cleanContacts, detailHtml, formHtml, groupByLetter, initials, letterOf,
  listHtml, matches, normalize, remove, searchContacts, sortContacts, upsert,
  validate, validEmail, validPhone,
} from '../src/renderer/contacts-core.js';
import { createAppWindows, contactsPage, folderPage } from '../src/main/app-windows.js';

const c = (o) => normalize(o);

test('normalize tidies fields, clamps them and keeps only a real photo', () => {
  const n = normalize({ name: '  Amara   Khan ', phone: ' +1 415 ', email: ' A@B.co ', notes: 'line1\r\nline2', junk: 'x' });
  assert.equal(n.name, 'Amara Khan');
  assert.equal(n.phone, '+1 415');
  assert.equal(n.email, 'A@B.co');
  assert.equal(n.notes, 'line1\nline2');
  assert.equal('junk' in n, false);
  assert.ok(n.id);
  assert.equal(normalize({ name: 'x'.repeat(500) }).name.length, 120);
  assert.equal(normalize({ name: 'p', photo: 'data:image/png;base64,AAAA' }).photo, 'data:image/png;base64,AAAA');
  assert.equal(normalize({ name: 'p', photo: 'https://evil/x.png' }).photo, '');
  assert.equal(normalize({ name: 'p', photo: 'javascript:alert(1)' }).photo, '');
  assert.equal(normalize({ name: 'a' }, 'fixed').id, 'fixed');
});

test('validation: a name is required, email and phone are checked when present', () => {
  assert.equal(validate({ name: '' }).ok, false);
  assert.equal(validate({ name: '   ' }).errors.name !== undefined, true);
  assert.equal(validate({ name: 'A' }).ok, true);
  assert.equal(validate({ name: 'A', email: 'nope' }).ok, false);
  assert.equal(validate({ name: 'A', email: 'a@b.co' }).ok, true);
  assert.equal(validate({ name: 'A', phone: 'ab' }).ok, false);
  assert.equal(validate({ name: 'A', phone: '+44 20 7946' }).ok, true);
  assert.equal(validEmail('a@b.co'), true);
  assert.equal(validEmail('a@b'), false);
  assert.equal(validPhone('12'), false);
  assert.equal(validPhone('(123)'), true);
});

test('upsert adds then replaces by id, and remove drops it', () => {
  let list = [];
  const a = c({ name: 'Amara', id: 'a' });
  list = upsert(list, a);
  assert.equal(list.length, 1);
  list = upsert(list, { ...a, phone: '999' });
  assert.equal(list.length, 1);
  assert.equal(list[0].phone, '999');
  list = upsert(list, c({ name: 'Bo', id: 'b' }));
  assert.equal(list.length, 2);
  list = remove(list, 'a');
  assert.deepEqual(list.map((x) => x.id), ['b']);
});

test('search matches name, email, notes and the phone digits, and sorts A–Z', () => {
  const list = [
    c({ name: 'Diego Morales', email: 'diego@example.com', id: '1' }),
    c({ name: 'Amara Khan', phone: '+1 (415) 555-0199', notes: 'met at meetup', id: '2' }),
    c({ name: 'amara zed', id: '3' }),
  ];
  assert.deepEqual(sortContacts(list).map((x) => x.name), ['Amara Khan', 'amara zed', 'Diego Morales']);
  assert.equal(matches(list[0], 'DIEGO'), true);
  assert.equal(matches(list[0], 'example.com'), true);
  assert.equal(matches(list[1], '4155550199'), true);
  assert.equal(matches(list[1], 'meetup'), true);
  assert.equal(matches(list[1], 'zzz'), false);
  assert.equal(searchContacts(list, 'amara').length, 2);
  assert.equal(searchContacts(list, '').length, 3);
});

test('grouping, initials and a steady avatar colour', () => {
  const list = [c({ name: 'amara', id: '1' }), c({ name: 'Bo', id: '2' }), c({ name: '3M', id: '3' }), c({ name: 'Älva', id: '4' })];
  const groups = groupByLetter(list);
  assert.deepEqual(groups.map((g) => g.letter), ['A', 'B', '#']);
  assert.deepEqual(groups.at(-1).items.map((x) => x.name), ['3M', 'Älva']);
  assert.equal(letterOf(c({ name: 'Zed' })), 'Z');
  assert.equal(initials('Amara Khan'), 'AK');
  assert.equal(initials('Cher'), 'C');
  assert.equal(initials('   '), '?');
  assert.equal(avatarColor('x'), avatarColor('x'));
  assert.match(avatarColor('anything'), /^#[0-9a-f]{6}$/i);
});

test('cleanContacts sanitises what is loaded from disk', () => {
  assert.deepEqual(cleanContacts(null), []);
  assert.deepEqual(cleanContacts('nope'), []);
  const out = cleanContacts([
    { name: 'Keep', id: 'k' },
    { name: '', id: 'empty' },
    { id: 'k' },
    'garbage',
    null,
    { name: 'Dup', id: 'k' },
  ]);
  assert.deepEqual(out.map((x) => x.name), ['Keep']);
  const unnamed = cleanContacts([{ phone: '123' }]);
  assert.equal(unnamed.length, 0);
});

const balanced = (html, tag) => (html.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length === (html.match(new RegExp(`</${tag}>`, 'g')) || []).length;
const clean = (html) => !/undefined|NaN|\bnull\b/.test(html);

test('render: list, detail and form are balanced, escape names and never leak markup', () => {
  const nasty = c({ name: '<img src=x onerror=alert(1)>', phone: '"><b>', email: 'e@x.co', id: 'n' });
  const good = c({ name: 'Diego Morales', phone: '+52 55 1234 5678', email: 'diego@example.com', notes: 'line1\nline2', id: 'd' });

  const list = listHtml(groupByLetter([nasty, good]), 'd');
  assert.ok(balanced(list, 'div') && balanced(list, 'button'), 'list tags balanced');
  assert.ok(clean(list));
  assert.ok(!list.includes('<img src=x'), 'no raw img from a name');
  assert.ok(list.includes('&lt;img'), 'name is escaped');
  assert.ok(list.includes('aria-pressed="true"'), 'selection marked');

  const detail = detailHtml(good);
  assert.ok(balanced(detail, 'div') && clean(detail));
  assert.ok(detail.includes('diego@example.com') && detail.includes('<br>'), 'notes kept with line break');
  assert.ok(detailHtml(null).includes('Select a contact'), 'empty state');
  assert.ok(!detailHtml(nasty).includes('<img src=x'));

  const form = formHtml(good);
  assert.ok(balanced(form, 'form') && balanced(form, 'label') && clean(form));
  assert.ok(form.includes('value="Diego Morales"') && form.includes('>Save<'));
  assert.ok(formHtml(null).includes('>Add contact<'), 'a blank form adds');
  assert.ok(formHtml(nasty).includes('value="&lt;img'), 'form value escaped');
  assert.ok(formHtml(good, { email: 'bad' }).includes('data-err="email"'));
});

function fakeWindows() {
  const made = [];
  class Win {
    constructor(o) { this.o = o; this.on_ = {}; this.gone = false; this.webContents = { getURL: () => this.url, on() {}, setWindowOpenHandler() {}, send() {} }; made.push(this); }
    loadURL(u) { this.url = u; return Promise.resolve(); }
    on(e, f) { (this.on_[e] ||= []).push(f); }
    once() {} removeMenu() {} show() {} focus() {} restore() {} isMinimized() { return false; }
    isDestroyed() { return this.gone; }
    getTitle() { return this.o.title; }
    destroy() { this.gone = true; for (const f of this.on_.closed || []) f(); }
  }
  const windows = createAppWindows({ BrowserWindow: Win, screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1280, height: 800 } }) }, preload: 'p' });
  return { windows, made };
}

test('the Contacts window: one of its own, reused, and told apart from folders', () => {
  const { windows, made } = fakeWindows();
  const a = windows.openContacts();
  assert.equal(made.length, 1);
  assert.equal(a.o.title, 'Contacts');
  assert.equal(a.url, contactsPage());
  assert.equal(windows.openContacts(), a, 'the same window comes forward');
  assert.equal(made.length, 1);
  windows.openFolder('/home/s');
  assert.equal(made.length, 2);
  assert.equal(windows.all().length, 2);
  assert.equal(windows.kindOf('Contacts'), 'contacts');
  assert.equal(windows.kindOf('Home'), 'folder');
  assert.notEqual(contactsPage(), folderPage('/home/s'));
  a.destroy();
  assert.equal(windows.all().length, 1);
  assert.equal(windows.kindOf('Contacts'), 'folder', 'nothing left titled Contacts');
});
