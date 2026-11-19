(() => {
  const vw = window.innerWidth;
  const rows = [];
  for (const el of document.querySelectorAll('body *')) {
    const st = getComputedStyle(el);
    if (!/(auto|scroll)/.test(st.overflowX)) continue;
    if (el.scrollWidth <= vw + 1) continue;
    rows.push({
      tag: el.tagName,
      scrollW: el.scrollWidth,
      clientW: el.clientWidth,
      maxScroll: el.scrollWidth - el.clientWidth,
      first: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50),
      last: (() => {
        const kids = el.querySelectorAll('*');
        for (let i = kids.length - 1; i >= 0; i--) {
          const t = (kids[i].textContent || '').trim();
          if (t) {
          }
        }
        return '';
      })(),
    });
  }
  return { vw, sw: document.documentElement.scrollWidth, rows };
})()
