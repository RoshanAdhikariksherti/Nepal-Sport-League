(async () => {
  if (!window.__auditTab) {
    window.__auditTab = () => {
      const a = document.activeElement;
      const ev = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true });
      a.dispatchEvent(ev);
    };
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Tab') return;
        const items = [
          ...document.querySelectorAll(
            'a[href],button,input,textarea,select,[role="button"],[tabindex]:not([tabindex="-1"])',
          ),
        ].filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
        const i = items.indexOf(document.activeElement);
        const next = items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length];
        next?.focus();
      },
      true,
    );
  }
  const out = [];
  for (let i = 0; i < 8; i++) {
    const a = document.activeElement;
    const s = getComputedStyle(a);
    const r = a.getBoundingClientRect();
    out.push({
      i,
      tag: a.tagName,
      text: (a.innerText || a.placeholder || a.value || '').replace(/\s+/g, ' ').trim().slice(0, 24),
      outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`,
      box: s.boxShadow.slice(0, 40),
      size: `${Math.round(r.width)}x${Math.round(r.height)}`,
    });
    window.__auditTab();
    await new Promise((res) => setTimeout(res, 40));
  }
  return out;
})();
