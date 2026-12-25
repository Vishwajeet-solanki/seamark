// Local server for making Seamark's store images (see store/README.md):
//   /            the Seamark web build (`npx expo export -p web --output-dir <dir>`), whose reader renders the demo documents
//   /demo/*.md   the demo documents
//   /studio/*    the store-image studio page
//   /lib/*       html-to-image (a dev dependency)
//   POST /save?name=<file>.png   writes the posted PNG into store/out
//
// Usage: node store/serve.mjs <web-export-dir> [port]
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const [webRoot, portArg] = process.argv.slice(2);
if (!webRoot) {
  console.error('Usage: node store/serve.mjs <web-export-dir> [port]');
  process.exit(1);
}
const port = Number(portArg ?? 8096);
const roots = {
  demo: path.join(here, 'demo'),
  studio: path.join(here, 'studio'),
  out: path.join(here, 'out'),
  lib: path.join(here, '..', 'node_modules', 'html-to-image', 'dist'),
  web: path.resolve(webRoot),
};
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

function send(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}

function inside(base, rel) {
  const file = path.join(base, rel);
  return file.startsWith(base + path.sep) || file === base ? file : null;
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://local');
    const rel = decodeURIComponent(url.pathname);

    if (req.method === 'POST' && rel === '/save') {
      const name = url.searchParams.get('name') ?? '';
      if (!/^[a-z0-9-]+\.png$/.test(name)) {
        res.writeHead(400).end('bad name');
        return;
      }
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        fs.mkdirSync(roots.out, { recursive: true });
        fs.writeFileSync(path.join(roots.out, name), Buffer.concat(chunks));
        res.writeHead(200).end('saved');
      });
      return;
    }

    for (const key of ['demo', 'studio', 'lib']) {
      if (rel.startsWith(`/${key}/`)) {
        const file = inside(roots[key], rel.slice(key.length + 2));
        if (!file) res.writeHead(403).end();
        else send(res, file);
        return;
      }
    }
    let file = inside(roots.web, rel.slice(1)) ?? path.join(roots.web, 'index.html');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(roots.web, 'index.html');
    send(res, file);
  })
  .listen(port, '127.0.0.1', () => console.log(`Store studio: http://localhost:${port}/studio/index.html`));
