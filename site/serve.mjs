// Looks at the built site on your own machine (Node standard library only). Never for publishing.
//
//   node site/build.mjs && node site/serve.mjs          then open http://127.0.0.1:5173/
//   node site/serve.mjs 8080                            another port
//
// It serves site/dist the way a static host does: /ja/terms/ -> /ja/terms/index.html, and 404.html for a path that does not exist.
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const port = Number(process.argv[2] ?? 5173);
if (!existsSync(dist)) {
  console.error('site/dist does not exist. Run: node site/build.mjs');
  process.exit(1);
}
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };

http
  .createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(dist, ...p.split('/').filter((s) => s && s !== '..'));
    if (existsSync(file) && statSync(file).isFile()) {
      res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    } else if (!path.extname(p) && existsSync(path.join(file, 'index.html'))) {
      res.writeHead(301, { location: `${req.url}/` }); // (like the hosts: /ja/terms -> /ja/terms/)
      res.end();
    } else {
      const notFound = path.join(dist, '404.html');
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      res.end(existsSync(notFound) ? readFileSync(notFound) : 'not found');
    }
  })
  .listen(port, '127.0.0.1', () => console.log(`site/dist: http://127.0.0.1:${port}/  (Ctrl+C to stop)`));
