const fs = require('fs');
fetch('http://localhost:8081/')
  .then((r) => r.text())
  .then((h) => {
    const bg = [...new Set(h.match(/background[^;"']*/g) || [])].slice(0, 10);
    const body = (h.match(/<body[^>]*>/) || [''])[0];
    const hasSplash = h.includes('splash') || h.includes('Splash');
    const lines = [
      `html length: ${h.length}`,
      `bg styles: ${JSON.stringify(bg)}`,
      `body tag: ${body}`,
      `splash markup present: ${hasSplash}`,
      `root div: ${(h.match(/<div id="root"[^>]*>/) || [''])[0]}`,
    ];
    fs.writeFileSync('.metro-logs/shell-summary.txt', lines.join('\n'), 'utf8');
    console.log(lines.join('\n'));
  })
  .catch((e) => console.log('ERR', e.message));
