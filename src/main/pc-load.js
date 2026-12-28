// How busy this computer is, for Home's "This computer" panel: the memory in use and the processor's load since the last look.
import os from 'node:os';

const totals = (cpus) => cpus.reduce((a, c) => { const all = Object.values(c.times).reduce((x, y) => x + y, 0); return { idle: a.idle + c.times.idle, all: a.all + all }; }, { idle: 0, all: 0 });

export function createPcLoad({ sys = os } = {}) {
  let last = totals(sys.cpus());
  let cpu = null; // unknown until there are two looks to compare
  return () => {
    const now = totals(sys.cpus());
    const all = now.all - last.all;
    if (all > 0) { cpu = Math.max(0, Math.min(100, Math.round((1 - (now.idle - last.idle) / all) * 100))); last = now; }
    const total = sys.totalmem();
    return { cpu, memory: total ? Math.round((1 - sys.freemem() / total) * 100) : null, memoryTotal: total };
  };
}
