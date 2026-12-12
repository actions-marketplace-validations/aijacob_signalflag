import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { startServer } from './helpers/server.js';
import { hooks, offlineLog } from './helpers/vendors.js';
import { audit } from '../src/audit.js';
import { resolveConfig } from '../src/config.js';
import { main } from '../src/cli.js';

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
before(async () => {
  server = await startServer();
});
after(async () => {
  await server.close();
});

const fast = (/** @type {any} */ extra = {}) => resolveConfig({ crawl: { delayMs: 0, waitMs: 600, timeoutMs: 15000 }, attribution: { check: 'off' }, ...extra });

test('simulate fires conversions without any submission or beacon leaving the browser', async () => {
  const before = offlineLog.length;
  const r = await audit({ config: fast(), urls: [server.base + '/form.html'], confirmedDomains: ['localhost'], hooks });
  const sim = r.pages[0].simulation;
  assert.ok(sim, 'simulation ran');
  const lead = sim.results.find((/** @type {any} */ x) => x.target.label === 'form#lead');
  assert.ok(lead.ok, lead.error);
  const events = lead.hits.map((/** @type {any} */ h) => h.vendor + ':' + h.event);
  assert.ok(events.includes('meta:Lead'));
  assert.ok(events.includes('ga4:generate_lead'));
  assert.ok(lead.hits.find((/** @type {any} */ h) => h.event === 'Lead').eventId, 'event_id captured');

  const wa = sim.results.find((/** @type {any} */ x) => x.target.kind === 'whatsapp');
  assert.ok(wa.hits.some((/** @type {any} */ h) => h.event === 'Contact'));

  // The site never received a submission.
  assert.deepEqual(server.submissions, []);
  // Simulate answers every tracking beacon itself, so in the simulate context
  // none reach even the offline interceptor. The beacons the interceptor saw
  // since the test started all come from the ordinary audit page load.
  const interceptorBeacons = offlineLog.slice(before).filter((x) => /facebook\.com\/tr|\/g\/collect/.test(x.url));
  assert.ok(sim.blocked.some((/** @type {any} */ b) => b.kind === 'tracking'));
  assert.ok(sim.blocked.some((/** @type {any} */ b) => b.kind === 'request' && /\/api\/lead/.test(b.url)));
  assert.ok(!interceptorBeacons.some((x) => /[?&]ev=Lead/.test(x.url)), 'the simulated Lead never left the simulate context');
  assert.ok(interceptorBeacons.length >= 1, 'the ordinary page load still reports to the interceptor');

  const f = r.findings.map((/** @type {any} */ x) => x.ruleId);
  assert.ok(f.includes('conversion/no-event-on-click'), 'tel link has no event');
  assert.ok(f.includes('conversion/no-event-on-submit'), 'newsletter form has no event');
  assert.ok(f.includes('quality/pii-in-url'), 'GET form would put the email in the URL');
  assert.ok(!sim.results.some((/** @type {any} */ x) => x.target.label.includes('search')), 'search forms are skipped');
});

test('simulate only runs on confirmed domains', async () => {
  const r = await audit({ config: fast(), urls: [server.base + '/form.html'], confirmedDomains: ['example.com'], hooks });
  assert.equal(r.pages[0].simulation, undefined);
  const none = await audit({ config: fast(), urls: [server.base + '/form.html'], hooks });
  assert.equal(none.pages[0].simulation, undefined);
});

test('respond "success" returns a fake response so success handlers run, still nothing sent', async () => {
  const r = await audit({ config: fast({ simulate: { respond: 'success' } }), urls: [server.base + '/form.html'], confirmedDomains: ['localhost'], hooks });
  const lead = r.pages[0].simulation.results.find((/** @type {any} */ x) => x.target.label === 'form#lead');
  assert.ok(lead.dataLayerEvents.includes('lead_success'));
  assert.deepEqual(server.submissions, []);
});

test('CLI refuses --simulate without confirmation when not interactive', async () => {
  const stderr = new PassThrough();
  let err = '';
  stderr.on('data', (d) => (err += d));
  const stdin = /** @type {any} */ (new PassThrough());
  stdin.isTTY = false;
  const code = await main([server.base + '/form.html', '--simulate', '-q'], { stdout: /** @type {any} */ (new PassThrough()), stderr: /** @type {any} */ (stderr), stdin, hooks });
  assert.equal(code, 2);
  assert.match(err, /--confirm-domain localhost/);
  assert.deepEqual(server.submissions, []);
});

test('CLI asks for the domain on a TTY and stops on a wrong answer', async () => {
  const stderr = new PassThrough();
  let err = '';
  stderr.on('data', (d) => (err += d));
  const stdin = /** @type {any} */ (new PassThrough());
  stdin.isTTY = true;
  setTimeout(() => stdin.write('wrong.com\n'), 100);
  const code = await main([server.base + '/form.html', '--simulate', '-q'], { stdout: /** @type {any} */ (new PassThrough()), stderr: /** @type {any} */ (stderr), stdin, hooks });
  assert.equal(code, 2);
  assert.match(err, /Type the domain to confirm \(localhost\)/);
  assert.match(err, /Not confirmed/);
});
