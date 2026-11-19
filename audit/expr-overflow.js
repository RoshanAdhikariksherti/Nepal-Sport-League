(() => {
  const vw = window.innerWidth;
  const de = document.documentElement;
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.right > vw + 1 || r.left < -1) {
      out.push({
        tag: el.tagName,
        cls: String(el.className || '').slice(0, 40),
        left: Math.round(r.left),
        right: Math.round(r.right),
        overflowX: getComputedStyle(el).overflowX,
        parentOverflowX: getComputedStyle(el.parentElement).overflowX,
        parentStyle: String(el.parentElement && el.parentElement.getAttribute('style') || '').slice(0, 60),
        text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
      });
    }
  }
  return { vw, sw: de.scrollWidth, bodyW: document.body.scrollWidth };
})()
