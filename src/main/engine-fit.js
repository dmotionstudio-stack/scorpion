import fs from 'node:fs';
import path from 'node:path';

// The learned splits sit beside the models (one small file), so they go with the computer and its models.
const fitFile = (modelPath) => path.join(path.dirname(modelPath), '.scorpion-fit.json');
export const fitKeyFor = (modelPath, bytes, hw, contextSize, lanes, requested) =>
  [path.basename(modelPath), bytes, contextSize, lanes, requested, hw?.gpu, Math.round((hw?.dedicatedVram || 0) / 2 ** 29)].join('|');
export function readFit(modelPath, key) {
  try { const n = JSON.parse(fs.readFileSync(fitFile(modelPath), 'utf8'))[key]; return Number.isInteger(n) && n >= 0 ? n : null; } catch { return null; }
}
export function writeFit(modelPath, key, layers) {
  try {
    let all = {};
    try { all = JSON.parse(fs.readFileSync(fitFile(modelPath), 'utf8')); } catch { /* the first one */ }
    if (all[key] !== layers) fs.writeFileSync(fitFile(modelPath), JSON.stringify({ ...all, [key]: layers }));
  } catch { /* a read-only folder: it is learned again next time */ }
}
