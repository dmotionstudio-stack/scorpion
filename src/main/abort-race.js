// Stop must end an answer at once, even when the model is busy reading a long prompt (it only notices a stop between batches, which
// can take many seconds on a slow computer). raceAbort follows `promise`, but once `signal` aborts it waits at most `graceMs` for it
// and then gives up, resolving with `fallback` (the engine winds down in the background; its late result is dropped).
export function raceAbort(promise, signal, fallback = null, graceMs = 1500) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    let timer = null;
    const giveUp = () => { timer = setTimeout(() => resolve(fallback), graceMs); };
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
    if (signal.aborted) giveUp(); else signal.addEventListener('abort', giveUp, { once: true });
  });
}
