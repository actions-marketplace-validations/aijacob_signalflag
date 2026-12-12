import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig, DEFAULTS, normaliseExpectation } from '../src/config.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('defaults', () => {
  const c = resolveConfig();
  assert.equal(c.maxPages, 25);
  assert.equal(c.failOn, 'error');
  assert.equal(c.consent.flows, 'first');
  assert.equal(c.crawl.delayMs, 1000);
});

test('CLI overrides win over file config, nested objects merge', () => {
  const c = resolveConfig({ maxPages: 5, crawl: { waitMs: 100 } }, { maxPages: '7', crawl: { delayMs: '0' } });
  assert.equal(c.maxPages, 7);
  assert.equal(c.crawl.waitMs, 100);
  assert.equal(c.crawl.delayMs, 0);
});

test('expectations accept strings and objects', () => {
  assert.deepEqual(normaliseExpectation('meta:123'), { vendor: 'meta', id: '123', pages: ['*'] });
  assert.deepEqual(normaliseExpectation({ tag: 'GA4', id: 'G-1', pages: '/blog/*' }), { vendor: 'ga4', id: 'G-1', pages: ['/blog/*'] });
  assert.deepEqual(normaliseExpectation('gtm'), { vendor: 'gtm', id: undefined, pages: ['*'] });
});

test('validation errors', () => {
  assert.throws(() => resolveConfig({ nope: 1 }), /Unknown config key/);
  assert.throws(() => resolveConfig({ expect: ['facebook:1'] }), /Unknown tag/);
  assert.throws(() => resolveConfig({ rules: { 'x/y': 'off' } }), /Unknown rule/);
  assert.throws(() => resolveConfig({ rules: { 'consent/no-cmp': 'loud' } }), /must be error/);
  assert.throws(() => resolveConfig({ failOn: 'sometimes' }), /failOn/);
  assert.throws(() => resolveConfig({ maxPages: 0 }), /maxPages/);
  assert.throws(() => resolveConfig({ consent: { flows: 'maybe' } }), /consent.flows/);
});

test('JSON schema covers every config key', () => {
  const schema = JSON.parse(readFileSync(path.join(here, '..', 'schema', 'signalflag.config.schema.json'), 'utf8'));
  for (const k of Object.keys(DEFAULTS)) assert.ok(schema.properties[k], `schema is missing ${k}`);
  assert.equal(schema.additionalProperties, false);
});
