// Serves test/fixtures on a fixed port for manual runs and the CI smoke test:
//   node scripts/serve-fixtures.js 4321
import http from 'node:http';
import { startServer } from '../test/helpers/server.js';

const port = Number(process.argv[2] || 4321);
const inner = await startServer();
const proxy = http.createServer((req, res) => {
  const up = http.request(inner.base + (req.url || '/'), { method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode || 502, r.headers);
    r.pipe(res);
  });
  up.on('error', () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(up);
});
proxy.listen(port, () => process.stdout.write(`fixtures on http://localhost:${port}/\n`));
