import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './helpers/server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

/** @type {Awaited<ReturnType<typeof startServer>>} */
let site;
/** @type {http.Server} */
let api;
/** @type {{method: string, url: string, body: any}[]} */
const calls = [];
/** @type {any[]} */
const comments = [];
let apiBase = '';

before(async () => {
  site = await startServer();
  // A stand-in for the GitHub REST API: list, create and update comments.
  api = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null;
      calls.push({ method: req.method || '', url: req.url || '', body });
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET') return res.end(JSON.stringify(comments));
      if (req.method === 'POST') {
        const c = { id: comments.length + 1, body: body.body };
        comments.push(c);
        return res.end(JSON.stringify(c));
      }
      if (req.method === 'PATCH') {
        const id = Number((req.url || '').split('/').pop());
        const c = comments.find((x) => x.id === id);
        if (c) c.body = body.body;
        return res.end(JSON.stringify(c));
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', () => r(undefined)));
  apiBase = `http://127.0.0.1:${/** @type {any} */ (api.address()).port}`;
});
after(async () => {
  await site.close();
  await new Promise((r) => api.close(() => r(undefined)));
});

/**
 * Run action/run.js the way the composite action does.
 * @param {Record<string, string>} extra
 */
function runAction(extra) {
  const work = mkdtempSync(path.join(tmpdir(), 'signalflag-action-'));
  const eventPath = path.join(work, 'event.json');
  writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 7 } }));
  const outFile = path.join(work, 'output.txt');
  const summaryFile = path.join(work, 'summary.md');
  writeFileSync(outFile, '');
  const env = {
    ...process.env,
    RUNNER_TEMP: work,
    GITHUB_OUTPUT: outFile,
    GITHUB_STEP_SUMMARY: summaryFile,
    GITHUB_EVENT_PATH: eventPath,
    GITHUB_EVENT_NAME: 'pull_request',
    GITHUB_REPOSITORY: 'aijacob/demo',
    GITHUB_RUN_ID: '42',
    GITHUB_API_URL: apiBase,
    SF_ACTION_PATH: root,
    SF_TOKEN: 'test-token',
    SF_DELAY: '0',
    SF_WAIT: '300',
    SF_ATTRIBUTION: 'off',
    SF_FAIL_ON: 'error',
    SF_BASELINE: path.join(work, 'none.json'),
    ...extra,
  };
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(root, 'action', 'run.js')], { env, cwd: work, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    p.stdout.on('data', (d) => (log += d));
    p.stderr.on('data', (d) => (log += d));
    p.on('close', (code) => {
      const outputs = Object.fromEntries(
        readFileSync(outFile, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])
      );
      resolve({ code, log, outputs, summary: existsSync(summaryFile) ? readFileSync(summaryFile, 'utf8') : '', work });
    });
  });
}

// nothing.html makes no external requests, so this test never touches a
// vendor host even though the CLI runs without the offline interceptor.
test('action writes outputs, job summary, reports, and keeps one PR comment', async () => {
  const first = /** @type {any} */ (await runAction({ SF_URLS: site.base + '/nothing.html', SF_COMMENT: 'true' }));
  assert.equal(first.code, 0, first.log);
  assert.equal(first.outputs['exit-code'], '0');
  assert.equal(first.outputs.errors, '0');
  for (const f of ['report.html', 'report.json', 'report.md', 'report.sarif']) assert.ok(existsSync(path.join(first.outputs['report-dir'], f)), f);
  assert.match(first.summary, /## signalflag passed/);
  assert.equal(comments.length, 1);
  assert.ok(comments[0].body.startsWith('<!-- signalflag-report -->'));
  assert.match(calls.find((c) => c.method === 'POST')?.url || '', /\/repos\/aijacob\/demo\/issues\/7\/comments/);

  const second = /** @type {any} */ (await runAction({ SF_URLS: site.base + '/nothing.html', SF_COMMENT: 'true', SF_FAIL_ON: 'info' }));
  assert.equal(second.code, 1, 'presence/no-tracking is info and fails with fail-on info');
  assert.equal(comments.length, 1, 'comment updated in place, not stacked');
  assert.ok(calls.some((c) => c.method === 'PATCH'));
});

test('action fails on a baseline regression', async () => {
  const work = mkdtempSync(path.join(tmpdir(), 'signalflag-base-'));
  const baseline = path.join(work, 'signalflag.baseline.json');
  writeFileSync(baseline, JSON.stringify({ version: 1, pages: { '/nothing.html': { tags: ['meta:1'], events: ['meta:1:PageView'], dataLayer: [] } } }));
  const r = /** @type {any} */ (await runAction({ SF_URLS: site.base + '/nothing.html', SF_BASELINE: baseline, SF_DIFF_ONLY: 'true' }));
  assert.equal(r.code, 1, r.log);
  assert.match(r.summary, /Compared with baseline/);
  assert.match(r.summary, /diff\/tag-missing/);
});

test('simulate without confirm-domain is refused', async () => {
  const r = /** @type {any} */ (await runAction({ SF_URLS: site.base + '/nothing.html', SF_SIMULATE: 'true' }));
  assert.equal(r.code, 2);
  assert.match(r.log, /confirm-domain/);
});
