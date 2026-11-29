// The home page's "N downloads and counting". The number comes from /api/downloads-count; if that isn't there (a static
// copy of the site, GitHub unreachable) or the number is 0, the line stays hidden. Nothing is ever made up.

const line = document.querySelector('[data-download-count]');

if (line) {
  fetch('/api/downloads-count')
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      const total = Number(data?.total);
      if (!Number.isFinite(total) || total < 1) return;
      const out = line.querySelector('[data-count]');
      const format = (n) => Math.round(n).toLocaleString('en-US');
      line.hidden = false;
      line.setAttribute('aria-label', `${format(total)} downloads and counting`);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || total < 20) {
        out.textContent = format(total);
        return;
      }
      // Counts up from zero in about a second.
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 1200);
        out.textContent = format(total * (1 - (1 - t) ** 3));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      // A tab in the background pauses animation frames: the real number is in place a moment after regardless.
      setTimeout(() => { out.textContent = format(total); }, 1500);
    })
    .catch(() => {});
}
