"""Quick health check before committing. Usage: python3 tools/check.py

1. Every app file (css/, data/, js/) is in the service worker's offline list, and the list has no stale entries.
2. Every relative import in js/ points to a file that exists.
3. The Firebase SDK version is the same everywhere it is pinned (js/core/firebase.js and sw.js).
4. The local test stand-in (tools/local/firebase.js) has everything js/core/firebase.js exports.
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
on_disk.add('firebase-config.js')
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

versions = {}
for f in ('js/core/firebase.js', 'sw.js'):
    for v in re.findall(r'firebasejs/([0-9.]+)/', open(os.path.join(ROOT, f)).read()):
        versions.setdefault(v, set()).add(f)
if len(versions) != 1:
    problems.append(f'Firebase SDK version differs between files: {versions}')

def exported(path):
    src = open(os.path.join(ROOT, path)).read()
    names = set(re.findall(r'^export (?:const|function|async function) (\w+)', src, re.M))
    for block in re.findall(r'^export \{(.*?)\}', src, re.S | re.M):
        names |= set(re.findall(r'\w+', block))
    return names
for name in sorted(exported('js/core/firebase.js') - exported('tools/local/firebase.js')):
    problems.append(f'tools/local/firebase.js does not export {name}')

print('\n'.join(problems) if problems else 'All good.')
sys.exit(1 if problems else 0)
