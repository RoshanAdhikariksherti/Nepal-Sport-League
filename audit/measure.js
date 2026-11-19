(() => {
  const W = window.innerWidth;
  const root = document.querySelector('#root') || document.body;
  const de = document.documentElement;
  // Find the scroll container (usually a div with overflow y auto)
  const all = [...document.querySelectorAll('div')];
  const scrollers = all.filter((d) => {
    const s = getComputedStyle(d);
    return /(auto|scroll)/.test(s.overflowY) && d.scrollHeight > d.clientHeight + 4 && d.clientHeight > 200;
  });
  const sc = scrollers[0];
  if (sc) { window.__sc = sc; sc.scrollTop = 0; }
  const out = [];
  const R = sc ? sc.getBoundingClientRect() : { width: W, left: 0 };
  out.push(`W=${W} scrollW=${de.scrollWidth} bodyScrollW=${document.body.scrollWidth} h=${de.scrollHeight} scroller=${sc ? Math.round(R.width)+'x'+sc.clientHeight : 'none'} scrollH=${sc?sc.scrollHeight:'-'}`);
  return { W, scrollW: de.scrollWidth, scrollerW: sc ? sc.clientWidth : null, scrollH: sc ? sc.scrollHeight : de.scrollHeight, fontSizes: [...new Set(all.map(d=>getComputedStyle(d).fontSize))].filter(Boolean).length };
})()
