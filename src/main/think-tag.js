// A small model with short thinking sometimes writes the end of its thoughts into the answer: "Snow.</think>Snow.". The tag is never shown or spoken,
// and an answer that is only said again after it is not said twice. feed(piece) → what to show now; flush() → what was held back.
const TAG = '</think>';
export function thinkTagFilter() {
  let tail = '';    // could be the beginning of the tag
  let before = '';  // the words so far
  let same = null;  // after the tag: what repeats the words before it, held back while it still matches
  const after = (s) => {
    if (same === null) return s;
    same += s;
    const a = same.trimStart(), b = before.trim();
    if (b.startsWith(a) && a.length < b.length) return '';
    const out = b && a.startsWith(b) ? a.slice(b.length) : `${b ? '\n' : ''}${a}`;
    same = null;
    return out;
  };
  return {
    feed(piece) {
      let s = tail + piece;
      tail = '';
      let out = '';
      const at = s.indexOf(TAG);
      if (at >= 0) { out = after(s.slice(0, at)); before += out; same = ''; s = s.slice(at + TAG.length); if (!s) return out; }
      for (let n = Math.min(TAG.length - 1, s.length); n > 0; n--) if (TAG.startsWith(s.slice(-n))) { tail = s.slice(-n); s = s.slice(0, -n); break; }
      const more = s ? after(s) : '';
      before = (before + more).slice(-4000);
      return out + more;
    },
    flush() { const t = tail; tail = ''; const held = same && !before.trim().startsWith(same.trim()) ? same : ''; same = null; return held + t; },
  };
}
