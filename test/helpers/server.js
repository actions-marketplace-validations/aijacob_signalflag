import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(here, '..', 'fixtures');

/**
 * Local test server for fixture pages. Records any request that would be a
 * real submission, so tests can prove simulate mode never lets one through.
 */
export async function startServer() {
  /** @type {{method: string, url: string}[]} */
  const submissions = [];
  const state = { deployVersion: 1 };

  const server = http.createServer((req, res) => {
    const u = new URL(req.url || '/', 'http://localhost');
    const p = u.pathname;

    if (p.startsWith('/api/') || p.startsWith('/subscribe')) {
      submissions.push({ method: req.method || 'GET', url: req.url || '' });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
      return;
    }
    if (p === '/go-strip') {
      res.writeHead(301, { location: '/landing.html' });
      res.end();
      return;
    }
    if (p === '/go-keep') {
      res.writeHead(302, { location: '/landing.html' + u.search });
      res.end();
      return;
    }
    if (p === '/js-strip') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><title>js redirect</title><script>location.replace("/landing.html")</script>');
      return;
    }
    if (p === '/sitemap.xml') {
      const base = `http://localhost:${/** @type {any} */ (server.address()).port}`;
      res.writeHead(200, { 'content-type': 'application/xml' });
      res.end(
        `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` +
          ['clean.html', 'nothing.html', 'vendors.html'].map((f) => `<url><loc>${base}/${f}</loc></url>`).join('') +
          `</urlset>`
      );
      return;
    }
    if (p === '/deploy') {
      const file = path.join(FIXTURES, state.deployVersion === 1 ? 'deploy-v1.html' : 'deploy-v2.html');
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(readFileSync(file));
      return;
    }
    if (p === '/missing') {
      res.writeHead(404, { 'content-type': 'text/html' });
      res.end('<!doctype html><title>not found</title><h1>404</h1>');
      return;
    }

    const file = path.join(FIXTURES, p === '/' ? 'clean.html' : p.replace(/^\/+/, ''));
    if (!file.startsWith(FIXTURES) || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.js') ? 'application/javascript' : 'text/plain';
    res.writeHead(200, { 'content-type': type });
    res.end(readFileSync(file));
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
  const port = /** @type {any} */ (server.address()).port;
  return {
    base: `http://localhost:${port}`,
    submissions,
    state,
    close: () => new Promise((r) => server.close(() => r(undefined))),
  };
}
