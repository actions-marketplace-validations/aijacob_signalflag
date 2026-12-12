import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, urlsFromCsv, checkUtm } from '../src/checks/utm.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('CSV parser handles quotes, commas and CRLF', () => {
  const rows = parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n\r\n');
  assert.deepEqual(rows, [
    ['a', 'b'],
    ['x, y', 'he said "hi"'],
  ]);
});

test('urlsFromCsv finds the url column or any http cell', () => {
  assert.deepEqual(urlsFromCsv([['name', 'url'], ['a', 'https://x.com/']]), [{ row: 2, url: 'https://x.com/' }]);
  assert.deepEqual(urlsFromCsv([['https://x.com/a'], ['https://x.com/b']]).length, 2);
});

test('fixture campaign sheet', () => {
  const entries = urlsFromCsv(parseCsv(readFileSync(path.join(here, 'fixtures', 'campaigns.csv'), 'utf8')));
  assert.equal(entries.length, 7);
  const fs = checkUtm(entries);
  const by = (/** @type {string} */ id) => fs.filter((f) => f.ruleId === id);
  assert.equal(by('utm/invalid-url').length, 1);
  assert.equal(by('utm/missing-medium').length, 1);
  assert.equal(by('utm/uppercase').length, 1);
  assert.equal(by('utm/whitespace').length, 1);
  assert.equal(by('utm/click-id').length, 1);
  const drift = by('utm/naming-drift');
  const fields = drift.map((f) => f.details.field).sort();
  assert.deepEqual(fields, ['utm_campaign', 'utm_medium', 'utm_source']);
  const source = drift.find((f) => f.details.field === 'utm_source');
  assert.deepEqual(source?.details.values.sort(), ['Facebook', 'facebook', 'fb']);
});

test('clean URL has no findings; duplicate parameter is caught', () => {
  assert.deepEqual(checkUtm([{ row: 1, url: 'https://x.com/?utm_source=a&utm_medium=b&utm_campaign=c' }]), []);
  const fs = checkUtm([{ row: 1, url: 'https://x.com/?utm_source=a&utm_source=b&utm_medium=b&utm_campaign=c' }]);
  assert.ok(fs.some((f) => f.ruleId === 'utm/duplicate-param'));
});
