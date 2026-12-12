import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { startServer } from './helpers/server.js';
import { hooks } from './helpers/vendors.js';
import { main } from '../src/cli.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FAST = ['--delay', '0', '--wait', '600', '--attribution', 'off', '-q', '--no-color'];

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
/** @type {string} */
let dir;
before(async () => {
  server = await startServer();
  dir = mkdtempSync(path.join(tmpdir(), 'signalflag-'));
});
after(async () => {
  await server.close();
});

/** @param {string[]} args */
async function run(args) {
  const out = new PassThrough();
  const err = new PassThrough();
  let stdout = '';
  let stderr = '';
  out.on('data', (d) => (stdout += d));
  err.on('data', (d) => (stderr += d));
  const code = await main(args, { stdout: /** @type {any} */ (out), stderr: /** @type {any} */ (err), cwd: dir, hooks });
  return { code, stdout, stderr };
}

test('version, help, rules and usage errors', async () => {
  const pkg = JSON.parse(readFileSync(path.join(here, '..', 'package.json'), 'utf8'));
  assert.equal((await run(['--version'])).stdout.trim(), pkg.version);
  assert.match((await run(['--help'])).stdout, /Exit codes/);
  assert.match((await run(['rules'])).stdout, /consent\/reject-ignored/);
  const bad = await run(['--nope']);
  assert.equal(bad.code, 2);
  assert.match(bad.stderr, /Unknown option/);
  assert.equal((await run([])).code, 2);
});

test('exit 0 on a clean page, 1 on findings, JSON to stdout', async () => {
  const clean = await run([server.base + '/clean.html', '--json', '-', ...FAST]);
  assert.equal(clean.code, 0, clean.stderr);
  const parsed = JSON.parse(clean.stdout);
  assert.equal(parsed.tool, 'signalflag');
  assert.equal(parsed.summary.error, 0);
  const dup = await run([server.base + '/duplicate.html', ...FAST]);
  assert.equal(dup.code, 1);
  assert.match(dup.stdout, /duplicate\/pageview/);
  const lenient = await run([server.base + '/duplicate.html', '--fail-on', 'none', ...FAST]);
  assert.equal(lenient.code, 0);
});

test('--fail-on warning, config file, list file, all output files', async () => {
  writeFileSync(path.join(dir, 'signalflag.config.json'), JSON.stringify({ expect: [{ vendor: 'meta', id: '1111111111' }], rules: { 'consent/no-cmp': 'warning' } }));
  writeFileSync(path.join(dir, 'pages.txt'), `# pages\n${server.base}/clean.html\n\n`);
  const r = await run(['--list', 'pages.txt', '--fail-on', 'warning', '--html', 'out/report.html', '--md', 'out/report.md', '--sarif', 'out/report.sarif', '--json', 'out/report.json', ...FAST]);
  assert.equal(r.code, 1, 'consent/no-cmp warning trips --fail-on warning');
  for (const f of ['report.html', 'report.md', 'report.sarif', 'report.json']) assert.ok(existsSync(path.join(dir, 'out', f)), f);
  assert.equal(JSON.parse(readFileSync(path.join(dir, 'out', 'report.sarif'), 'utf8')).version, '2.1.0');
});

test('snapshot then diff catches a tag removed by a deploy', async () => {
  server.state.deployVersion = 1;
  const snap = await run(['snapshot', server.base + '/deploy', ...FAST]);
  assert.equal(snap.code, 0, snap.stderr);
  const base = JSON.parse(readFileSync(path.join(dir, 'signalflag.baseline.json'), 'utf8'));
  assert.ok(base.pages['/deploy'].tags.includes('meta:9999999999'));
  const same = await run(['diff', server.base + '/deploy', ...FAST]);
  assert.equal(same.code, 0, same.stdout);
  server.state.deployVersion = 2;
  const changed = await run(['diff', server.base + '/deploy', '--json', '-', ...FAST]);
  assert.equal(changed.code, 1);
  const j = JSON.parse(changed.stdout);
  assert.equal(j.mode, 'diff');
  assert.ok(j.findings.some((/** @type {any} */ f) => f.ruleId === 'diff/tag-missing'));
  const missing = await run(['diff', server.base + '/deploy', '--baseline', 'nope.json', ...FAST]);
  assert.equal(missing.code, 2);
});

test('utm command on the fixture sheet', async () => {
  const r = await run(['utm', path.join(here, 'fixtures', 'campaigns.csv'), '--json', '-']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.mode, 'utm');
  assert.equal(j.summary.urls, 7);
  assert.ok(j.findings.some((/** @type {any} */ f) => f.ruleId === 'utm/naming-drift'));
});

test('init writes a starter config once', async () => {
  const d = mkdtempSync(path.join(tmpdir(), 'signalflag-init-'));
  const out = new PassThrough();
  assert.equal(await main(['init'], { stdout: /** @type {any} */ (out), stderr: /** @type {any} */ (new PassThrough()), cwd: d }), 0);
  const cfg = JSON.parse(readFileSync(path.join(d, 'signalflag.config.json'), 'utf8'));
  assert.ok(cfg.$schema && cfg.expect.length);
  assert.equal(await main(['init'], { stdout: /** @type {any} */ (out), stderr: /** @type {any} */ (new PassThrough()), cwd: d }), 2);
});

test('the bin entry runs as a real process', () => {
  const r = spawnSync(process.execPath, [path.join(here, '..', 'bin', 'signalflag.js'), '--version'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^\d+\.\d+\.\d+/);
});
