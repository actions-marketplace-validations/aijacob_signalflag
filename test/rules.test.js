import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rules, finding, applyOverrides } from '../src/rules.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const EM_DASH = '—';

test('every rule has id, severity, title, why and three fixes', () => {
  const ids = new Set();
  for (const r of rules) {
    assert.match(r.id, /^[a-z]+\/[a-z0-9-]+$/, r.id);
    assert.ok(!ids.has(r.id), 'duplicate ' + r.id);
    ids.add(r.id);
    assert.ok(['error', 'warning', 'info'].includes(r.severity), r.id);
    assert.ok(r.title.length > 5 && r.why.length > 20, r.id);
    for (const k of ['gtm', 'code', 'wordpress']) assert.ok(/** @type {any} */ (r.fix)[k]?.length > 5, `${r.id} fix.${k}`);
    assert.ok(!JSON.stringify(r).includes(EM_DASH), `${r.id} has an em dash`);
  }
});

test('docs/rules.md documents every rule', () => {
  const doc = readFileSync(path.join(here, '..', 'docs', 'rules.md'), 'utf8');
  for (const r of rules) assert.ok(doc.includes('`' + r.id + '`'), `docs/rules.md is missing ${r.id}`);
});

test('finding() rejects unknown rules; overrides apply', () => {
  assert.throws(() => finding('nope/nope', 'x'), /Unknown rule/);
  const fs = [finding('consent/no-cmp', 'a'), finding('presence/no-tracking', 'b')];
  const out = applyOverrides(fs, { 'consent/no-cmp': 'off', 'presence/no-tracking': 'error' });
  assert.equal(out.length, 1);
  assert.equal(out[0].severity, 'error');
});
