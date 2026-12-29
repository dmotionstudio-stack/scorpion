// The Today panel's sums (notify.js): the week strip, the month, and the day
// laid along the tail: what has happened (notifications), now, and what is
// coming (Scorpion's schedules).

const day = (d, add) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add);
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// The seven days of this week. firstDay: 0 Sunday, 1 Monday.
export function weekDays(now, firstDay = 0) {
  const back = (now.getDay() - firstDay + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => day(now, i - back));
}

// A month as cells: null before the 1st, then each date.
export function monthCells(month, firstDay = 0) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const blanks = (first.getDay() - firstDay + 7) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return [...Array(blanks).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
}

// Oldest first down to now, then what's due in the next day (soonest first).
export function timeline(notes, schedules, now = Date.now(), ahead = 24 * 3600 * 1000) {
  const past = [...(notes || [])].sort((a, b) => a.at - b.at);
  const upcoming = (schedules || [])
    .filter((s) => s.enabled !== false && s.nextRunAt > now && s.nextRunAt - now <= ahead)
    .map((s) => ({ at: s.nextRunAt, name: String(s.name || s.title || 'Schedule') }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 4);
  return { past, upcoming };
}

// How far each step of the tail is indented: it curves out and back.
export const bend = (i, count) => Math.round(16 * Math.sin(Math.PI * (count > 1 ? i / (count - 1) : 0.5)));
