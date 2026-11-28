import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { petPlacement, freeSpaces, PET_MIN, PET_MAX } from '../src/shared/orb-pet.js';

const root = path.resolve(import.meta.dirname, '..');
const AREA = { x: 0, y: 0, width: 1920, height: 1040 };
const inside = (r, a = AREA) => r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height;
const hits = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('no apps, or an app filling the screen: the orb steps aside', () => {
  assert.equal(petPlacement(AREA, []), null);
  assert.equal(petPlacement(AREA, [{ x: 0, y: 0, width: 1920, height: 1040 }]), null); // maximized
  assert.equal(petPlacement(AREA, [{ x: -8, y: -8, width: 1936, height: 1056 }]), null); // maximized, with the frame's overhang
  assert.equal(petPlacement(AREA, [{ x: 0, y: 0, width: 1920, height: 300 }, { x: 0, y: 300, width: 1920, height: 740 }]), null); // together they fill it
});

test('an app on the left half: the orb takes the free right half, at its biggest, in the corner', () => {
  const app = { x: 0, y: 0, width: 960, height: 1040 };
  const p = petPlacement(AREA, [app]);
  assert.equal(p.width, PET_MAX);
  assert.equal(p.width, p.height);
  assert.ok(inside(p) && !hits(p, app));
  assert.ok(p.x > 960 && p.y > 600); // bottom right
});

test('the orb shrinks to fit the room that is left, and never goes under an app while it fits', () => {
  const app = { x: 0, y: 0, width: 1920 - 200, height: 1040 }; // 200 px free on the right
  const p = petPlacement(AREA, [app]);
  assert.ok(p.width >= PET_MIN && p.width <= 200 - 24, `${p.width}`);
  assert.ok(!hits(p, app));
  const narrower = petPlacement(AREA, [{ x: 0, y: 0, width: 1920 - 150, height: 1040 }]);
  assert.ok(narrower.width < p.width);
});

test('no free space big enough: the smallest orb in the corner the apps cover least (it is always on the screen)', () => {
  const apps = [{ x: 0, y: 0, width: 1900, height: 1000 }];
  const p = petPlacement(AREA, apps);
  assert.equal(p.width, PET_MIN);
  assert.ok(inside(p));
  const busy = petPlacement(AREA, [{ x: 0, y: 0, width: 1850, height: 1000 }, { x: 0, y: 1000, width: 1920, height: 40 }]);
  assert.equal(busy.width, PET_MIN);
});

test('it stays where it is while that is still a good place, and follows when the room changes', () => {
  const app = { x: 0, y: 0, width: 1000, height: 1040 };
  const first = petPlacement(AREA, [app]);
  const moved = petPlacement(AREA, [{ ...app, width: 1010 }], { previous: first }); // the window dragged a little
  assert.equal(moved.x, first.x);
  assert.equal(moved.y, first.y);
  const grown = petPlacement(AREA, [{ ...app, width: 1700 }], { previous: first }); // the app took more room: the orb follows
  assert.ok(!hits(grown, { ...app, width: 1700 }) && inside(grown));
  assert.ok(grown.width < first.width);
});

test('free space is what the apps leave', () => {
  const free = freeSpaces(AREA, [{ x: 0, y: 0, width: 960, height: 1040 }]);
  assert.equal(free.length, 1);
  assert.deepEqual(free[0], { x: 960, y: 0, width: 960, height: 1040 });
  const total = freeSpaces(AREA, [{ x: 500, y: 300, width: 400, height: 400 }]).reduce((n, r) => n + r.width * r.height, 0);
  assert.equal(total, 1920 * 1040 - 400 * 400);
});

test('the pieces are wired: helper command, window list, window, page, settings, and the orb tells it what it is doing', () => {
  const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
  assert.match(read('src/main/win-helper.cs'), /case "rects": return Rects\(\);/);
  assert.match(read('src/main/windows-control.js'), /export async function windowRects/);
  assert.match(read('src/main/main.js'), /createOrbPet\(/);
  assert.match(read('src/main/main.js'), /h\('pet:report'/);
  assert.match(read('src/preload.cjs'), /petReport/);
  assert.match(read('src/main/store.js'), /orbPet: true/);
  assert.match(read('src/renderer/app.js'), /petSync\(state, level\)/);
  assert.ok(fs.existsSync(path.join(root, 'src/renderer/orb-pet.html')));
  assert.match(read('src/renderer/orb-pet.js'), /api\.onPetState/);
});
