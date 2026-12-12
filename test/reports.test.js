import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTerminal, renderJson, renderMarkdown, renderHtml, renderSarif } from '../src/index.js';
import { buildResult, exitCodeFor } from '../src/audit.js';
import { resolveConfig } from '../src/config.js';
import { finding, rules } from '../src/rules.js';

const page = {
  url: 'https://x.com/',
  finalUrl: 'https://x.com/',
  title: 'Home <script>',
  status: 200,
  error: null,
  cmp: { name: 'OneTrust', visible: true },
  consentDefaults: { ad_storage: 'denied' },
  hits: [
    { vendor: 'meta', kind: 'event', tagId: '1', event: 'PageView', isPageView: true, phase: 'load', time: 40, url: 'https://www.facebook.com/tr?id=1' },
    { vendor: 'meta', kind: 'event', tagId: '1', event: 'PageView', isPageView: true, phase: 'load', time: 60, url: 'https://www.facebook.com/tr?id=1' },
  ],
  consent: { accept: { clicked: true, hits: [] }, reject: { clicked: false, error: 'No reject button found', hits: [] } },
  attribution: { startUrl: 'https://x.com/?utm_source=a', finalUrl: 'https://x.com/', lost: ['utm_source'], cookies: { _fbc: null }, hops: [{ url: 'https://x.com/?utm_source=a', kept: ['utm_source'], lost: [], status: 301, kind: 'server' }, { url: 'https://x.com/', kept: [], lost: ['utm_source'], status: 200, kind: 'server' }] },
  simulation: { results: [{ ok: true, target: { type: 'form', label: 'form#a' }, hits: [], dataLayerEvents: [] }], blocked: [{ url: 'https://x.com/api', method: 'POST', kind: 'request' }] },
  links: [],
};
const findings = [
  finding('duplicate/pageview', 'Meta Pixel 1 sent 2 page views in one load', { page: page.url, vendor: 'meta', tagId: '1' }),
  finding('consent/no-cmp', 'Tracking <b>fires</b>', { page: page.url }),
  finding('quality/missing-event-id', 'info one', { page: page.url }),
];
const result = buildResult({ pages: [page], findings, startedAt: new Date(), config: resolveConfig() });

test('exit codes follow failOn', () => {
  assert.equal(exitCodeFor(result, 'error'), 1);
  assert.equal(exitCodeFor(result, 'none'), 0);
  assert.equal(exitCodeFor({ findings: [findings[2]] }, 'error'), 0);
  assert.equal(exitCodeFor({ findings: [findings[2]] }, 'info'), 1);
  assert.equal(exitCodeFor({ findings: [findings[1]] }, 'warning'), 1);
});

test('terminal output without colour', () => {
  const out = renderTerminal(result, { color: false });
  assert.match(out, /1 error/);
  assert.match(out, /duplicate\/pageview/);
  assert.match(out, /FAIL/);
  assert.ok(!out.includes('\x1b['));
});

test('JSON round-trips', () => {
  const parsed = JSON.parse(renderJson(result));
  assert.equal(parsed.summary.error, 1);
  assert.equal(parsed.findings.length, 3);
});

test('Markdown has a findings table and escapes pipes', () => {
  const md = renderMarkdown({ ...result, findings: [finding('consent/no-cmp', 'a | b', { page: 'https://x.com/' })] }, { marker: '<!-- signalflag -->' });
  assert.ok(md.startsWith('<!-- signalflag -->'));
  assert.match(md, /\| Severity \| Rule \| Page \| Finding \|/);
  assert.match(md, /a \\\| b/);
});

test('SARIF 2.1.0 shape', () => {
  const s = JSON.parse(renderSarif(result));
  assert.equal(s.version, '2.1.0');
  const run = s.runs[0];
  assert.equal(run.tool.driver.name, 'signalflag');
  assert.equal(run.results.length, 3);
  assert.equal(run.results[0].level, 'error');
  assert.equal(run.results[2].level, 'note');
  for (const r of run.results) assert.ok(run.tool.driver.rules[r.ruleIndex].id === r.ruleId);
});

test('HTML is self-contained, escaped and has every section', () => {
  const html = renderHtml(result);
  assert.ok(!/<script\b/i.test(html), 'no scripts');
  assert.ok(!/<link\b/i.test(html), 'no external stylesheets');
  assert.ok(!/src="https?:/i.test(html), 'no external images');
  assert.ok(html.includes('Home &lt;script&gt;'));
  assert.ok(html.includes('Tracking &lt;b&gt;fires&lt;/b&gt;'));
  for (const h of ['Findings', 'Tags by page', 'Consent', 'Landing redirects', 'Conversion events', 'Tracking timeline']) assert.ok(html.includes(h), h);
  assert.ok(html.includes('chip-dup'), 'duplicate highlighted in matrix');
  assert.ok(html.includes('Hard-coded install') && html.includes('WordPress and Elementor'));
  assert.ok(html.includes('cannot be seen from a browser'));
});

test('every rule renders in SARIF help', () => {
  const all = buildResult({ pages: [], findings: rules.map((r) => finding(r.id, r.title)), startedAt: new Date(), config: resolveConfig() });
  const s = JSON.parse(renderSarif(all));
  assert.equal(s.runs[0].tool.driver.rules.length, rules.length);
});
