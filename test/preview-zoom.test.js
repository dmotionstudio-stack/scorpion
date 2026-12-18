import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPreview } from '../src/main/preview.js';

// 0.1.104: the browser pane was placed from the page's own (zoomed) pixels, so at any interface size above 100% the page showed in
// the wrong place and size, over the chat. The place is now multiplied by the window's zoom.
function make() {
  const views = [];
  class FakeView {
    constructor() {
      this.set = null;
      this.webContents = { isDestroyed: () => false, setWindowOpenHandler() {}, on() {}, getURL: () => '', getTitle: () => '', session: { setPermissionRequestHandler() {}, on() {} } };
      views.push(this);
    }
    setBounds(b) { this.set = b; }
  }
  const children = new Set();
  const win = { isDestroyed: () => false, contentView: { addChildView: (v) => children.add(v), removeChildView: (v) => children.delete(v) } };
  const preview = createPreview({ WebContentsView: FakeView, session: { fromPartition: () => ({}) }, getWindow: () => win, openExternal() {} });
  return { preview, views, children };
}
const rect = { x: 400, y: 100, width: 600, height: 500, visible: true };

test('at 100% the pane is placed where the page measured it', () => {
  const { preview, views } = make();
  preview.setBounds(rect);
  assert.deepEqual(views[0].set, { x: 400, y: 100, width: 600, height: 500 });
});

test('at a bigger interface size the place is scaled by the zoom', () => {
  const { preview, views } = make();
  preview.setBounds(rect, 1.25);
  assert.deepEqual(views[0].set, { x: 500, y: 125, width: 750, height: 625 });
  preview.setBounds(rect, 1.5);
  assert.deepEqual(views[0].set, { x: 600, y: 150, width: 900, height: 750 });
});

test('a change of zoom places the pane again from the last measure', () => {
  const { preview, views } = make();
  preview.setBounds(rect, 1);
  preview.rezoom(2);
  assert.deepEqual(views[0].set, { x: 800, y: 200, width: 1200, height: 1000 });
});

test('a bad zoom counts as 100%, and a hidden pane is taken off the window', () => {
  const { preview, views, children } = make();
  preview.setBounds(rect, 0);
  assert.deepEqual(views[0].set, { x: 400, y: 100, width: 600, height: 500 });
  assert.equal(children.size, 1);
  preview.setBounds({ ...rect, visible: false }, 1.25);
  assert.equal(children.size, 0);
  preview.rezoom(1.5); // still hidden after a zoom change
  assert.equal(children.size, 0);
});

// 0.1.105: in a narrow pane or at a big interface size the address box was squeezed to a sliver; it keeps a usable width now.
test('the browser bar keeps its address box a usable width and moves it to its own row when the pane is narrow', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../src/renderer/styles.css', import.meta.url), 'utf8');
  assert.match(css, /#dock-preview \.dock-bar \{ flex-wrap: wrap; \}/);
  assert.match(css, /#dock-preview \.dock-bar \.btn \{ flex: none; white-space: nowrap; \}/);
  assert.match(css, /#dock-preview \.dock-bar #preview-url \{ flex: 1 1 11rem; min-width: 9rem; \}/);
});
