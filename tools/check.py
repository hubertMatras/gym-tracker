"""Quick health check before committing. Usage: python3 tools/check.py

1. Every app file (css/, data/, js/) is in the service worker's offline list, and the list has no stale entries.
2. Every relative import in js/ points to a file that exists.
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
problems = []

sw = open(os.path.join(ROOT, 'sw.js')).read()
listed = set(re.findall(r"'([^']+)'", re.search(r'const FILES = \[(.*?)\];', sw, re.S).group(1)))
on_disk = {os.path.relpath(os.path.join(d, f), ROOT)
           for folder in ('css', 'data', 'js') for d, _, fs in os.walk(os.path.join(ROOT, folder)) for f in fs if not f.startswith('.')}
for f in sorted(on_disk - listed):
    problems.append(f'sw.js FILES is missing {f} (it would not work offline)')
for f in sorted(listed - on_disk - {'./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'}):
    problems.append(f'sw.js FILES lists {f}, which does not exist')

for f in sorted(on_disk):
    if not f.endswith('.js') or not f.startswith('js'):
        continue
    src = open(os.path.join(ROOT, f)).read()
    for target in re.findall(r"^import .*?from '(\.[^']+)'|^import '(\.[^']+)'", src, re.M):
        target = target[0] or target[1]
        path = os.path.normpath(os.path.join(os.path.dirname(f), target))
        if not os.path.exists(os.path.join(ROOT, path)):
            problems.append(f'{f} imports {target}, which does not exist')

print('\n'.join(problems) if problems else 'All good.')
sys.exit(1 if problems else 0)
