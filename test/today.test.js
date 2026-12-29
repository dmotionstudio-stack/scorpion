import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bend, monthCells, timeline, weekDays } from '../src/renderer/today-core.js';
import { SHELL_CALLS } from '../src/shared/shell-channels.js';

const tue = new Date(2026, 11, 29, 14, 5);

test('the week and the month', () => {
  assert.deepEqual(weekDays(tue).map((d) => d.getDate()), [27, 28, 29, 30, 31, 1, 2]);
  assert.equal(weekDays(tue, 1)[0].getDate(), 28);
  const cells = monthCells(tue);
  assert.equal(cells.filter(Boolean).length, 31);
  assert.equal(cells.indexOf(cells.find(Boolean)), 2, 'December 2026 starts on a Tuesday');
});

test('the day: notifications oldest first, then what is due within a day', () => {
  const now = tue.getTime();
  const { past, upcoming } = timeline([{ at: now - 1 }, { at: now - 9 }], [
    { name: 'Later', nextRunAt: now + 7200000 }, { name: 'Soon', nextRunAt: now + 60000 },
    { name: 'Off', enabled: false, nextRunAt: now + 1 }, { name: 'Next week', nextRunAt: now + 7 * 86400000 }, { name: 'No time', nextRunAt: null },
  ], now);
  assert.deepEqual(past.map((n) => now - n.at), [9, 1]);
  assert.deepEqual(upcoming.map((s) => s.name), ['Soon', 'Later']);
  assert.equal(bend(0, 5), 0);
  assert.ok(bend(2, 5) > bend(1, 5));
});

test('the panel may read schedules, and the clock opens it', () => {
  assert.equal(SHELL_CALLS.listSchedules, 'schedules:list');
  assert.match(fs.readFileSync(new URL('../src/renderer/tail.js', import.meta.url), 'utf8'), /#clock'\)\.addEventListener\('click', \(\) => api\.host\(\{ type: 'panel', name: 'notify'/);
});
