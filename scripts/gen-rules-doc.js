// Generates docs/rules.md from src/rules.js. Run: node scripts/gen-rules-doc.js
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rules } from '../src/rules.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const groups = [
  ['page/', 'Page loading'],
  ['presence/', 'Presence'],
  ['duplicate/', 'Duplicates'],
  ['consent/', 'Consent'],
  ['attribution/', 'Attribution survival'],
  ['utm/', 'UTM hygiene (signalflag utm)'],
  ['conversion/', 'Conversion events (--simulate)'],
  ['quality/', 'Event quality'],
  ['diff/', 'Baseline and regression (signalflag diff)'],
];

const lines = [
  '# Rules',
  '',
  'Every finding signalflag reports comes from one of these rules. Each rule has an id, a default severity, a one-line summary, why it matters, and a fix for GTM setups, hard-coded installs, and WordPress or Elementor sites.',
  '',
  'Change a severity or turn a rule off in `signalflag.config.json`:',
  '',
  '```json',
  '{ "rules": { "consent/no-cmp": "off", "duplicate/multiple-ids": "error" } }',
  '```',
  '',
  'This file is generated from `src/rules.js` by `node scripts/gen-rules-doc.js`.',
  '',
  '| Rule | Severity | Summary |',
  '| --- | --- | --- |',
  ...rules.map((r) => `| [\`${r.id}\`](#${r.id.replace(/\//g, '').toLowerCase()}) | ${r.severity} | ${r.title} |`),
  '',
];

for (const [prefix, title] of groups) {
  lines.push(`## ${title}`, '');
  for (const r of rules.filter((x) => x.id.startsWith(prefix))) {
    lines.push(`### \`${r.id}\``, '');
    lines.push(`Severity: **${r.severity}**. ${r.title}.`, '');
    lines.push(`Why it matters: ${r.why}`, '');
    lines.push(`- GTM: ${r.fix.gtm}`);
    lines.push(`- Hard-coded: ${r.fix.code}`);
    lines.push(`- WordPress and Elementor: ${r.fix.wordpress}`, '');
  }
}

writeFileSync(path.join(root, 'docs', 'rules.md'), lines.join('\n'));

// Keep the rules table in the README in step.
const readmePath = path.join(root, 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const table = ['| Rule | Severity | Summary |', '| --- | --- | --- |', ...rules.map((r) => `| \`${r.id}\` | ${r.severity} | ${r.title} |`)].join('\n');
writeFileSync(readmePath, readme.replace(/<!-- rules:start -->[\s\S]*<!-- rules:end -->/, `<!-- rules:start -->\n${table}\n<!-- rules:end -->`));
process.stdout.write(`docs/rules.md: ${rules.length} rules\n`);
