/* Local test server: the app on http://localhost:8000 with fake accounts and data held in memory.
   Nothing here reaches the real Firebase project. Run: npm run dev

   The app's files are served as they are, except js/core/firebase.js, which is swapped for
   tools/local/firebase.js (same functions, talking to the backend below instead of Google).
   The backend listens on the next port up so the app's service worker leaves it alone, as it does Firebase. */

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Backend } from './backend.mjs';
import { seed, SEED_USERS } from './seed.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

export async function startServer({ port = 8000, root = REPO, withSeed = true } = {}) {
  const backend = new Backend(), streams = new Set();
  const control = { root, realSdk: false }; // realSdk: serve js/core/firebase.js as it is (tests only)
  if (withSeed) seed(backend);
  const announce = () => streams.forEach(res => res.write('data: changed\n\n'));

  const app = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = normalize(join(control.root, path));
      const swap = path === '/js/core/firebase.js' && !control.realSdk;
      if (swap || path.startsWith('/tools/local/')) file = join(REPO, swap ? 'tools/local/firebase.js' : normalize(path));
      else if (!file.startsWith(control.root.endsWith(sep) ? control.root : control.root + sep)) throw new Error('outside the app folder');
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
    } catch { res.writeHead(404).end('Not found'); }
  });

  const api = createServer((req, res) => {
    const origin = req.headers.origin || '';
    if (origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return res.writeHead(403).end();
    const cors = { 'access-control-allow-origin': origin || '*', 'access-control-allow-headers': 'content-type,x-local-token', 'cache-control': 'no-store' };
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
    if (req.url === '/listen') {
      res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' }).write('retry: 500\n\n');
      streams.add(res);
      req.on('close', () => streams.delete(res));
      return;
    }
    let text = '';
    req.on('data', d => { text += d; });
    req.on('end', () => {
      const reply = (status, body) => res.writeHead(status, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(body));
      try {
        if (req.url === '/reset') { backend.reset(); if (withSeed) seed(backend); announce(); return reply(200, { ok: true }); }
        const body = JSON.parse(text), result = backend.handle(backend.uidOf(req.headers['x-local-token']), body);
        reply(200, { result });
        if (body.do === 'commit') announce();
      } catch (e) {
        if (!e.code) console.error(e);
        else if (e.code === 'permission-denied') console.log('Refused by the rules:', e.message, (e.details || []).join('; '));
        reply(400, { code: e.code || 'internal', message: e.message });
      }
    });
  });

  await Promise.all([[app, port], [api, port + 1]].map(([s, p]) => new Promise((ok, no) => { s.once('error', no); s.listen(p, 'localhost', ok); })));
  return { backend, control, url: `http://localhost:${port}/`, stop: () => { streams.forEach(s => s.end()); for (const s of [app, api]) { s.close(); s.closeAllConnections(); } } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { url } = await startServer();
    console.log(`IronLog with test data: ${url}\nNothing here touches the real Firebase project. Restarting resets everything.\n\nTest accounts (tools/local/seed.mjs):`);
    SEED_USERS.forEach(u => console.log(`  ${u.name.padEnd(6)} ${u.email}  ${u.password}`));
  } catch (e) { console.error(e.code === 'EADDRINUSE' ? `Port ${e.port} is already in use. Stop the other server first.` : e); process.exit(1); }
}
