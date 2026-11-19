import glob
import io616

for f in sorted(glob.glob('C:/xampp/htdocs/AI_Project/nepal-sport-league/docs/architecture-review-2026-11-18/*')):
    s = io616.open(f, encoding='utf-8', errors='replace').read()
    for n, line in enumerate(s.splitlines(), 1):
        bad = [c for c in line if ord(c) > 127]
        if bad:
            print(f.split('/')[-1], n, [hex(ord(c)) for c in bad], repr(line)[:120])
print('scan done')
