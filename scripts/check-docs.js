// Lint for docs and manifests: no em dashes or hype words, skill description
// length, versions and author in step across package.json, plugin.json,
// marketplace.json and action.yml.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (/** @type {string} */ p) => readFileSync(path.join(root, p), 'utf8');
/** @type {string[]} */
const problems = [];

/** @param {string} dir @param {string[]} exts */
function walk(dir, exts) {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(path.join(root, dir))) {
    if (name === 'node_modules' || name === '.git' || name === '.tmp') continue;
    const rel = path.join(dir, name);
    if (statSync(path.join(root, rel)).isDirectory()) out.push(...walk(rel, exts));
    else if (exts.some((e) => name.endsWith(e))) out.push(rel);
  }
  return out;
}

const textFiles = [...walk('.', ['.md', '.yml', '.json']), ...walk('src', ['.js']), ...walk('action', ['.js'])].filter((f) => !f.endsWith('package-lock.json'));
const HYPE = /\b(blazing|blazingly|revolutionary|game-?changing|seamless(ly)?|supercharge|effortless(ly)?|cutting-edge|world-class|magic(al)?|ultimate|unleash)\b/i;
for (const f of textFiles) {
  const text = read(f);
  if (text.includes('—')) problems.push(`${f}: contains an em dash`);
  if (f.endsWith('.md') || f.endsWith('.yml')) {
    const m = HYPE.exec(text);
    if (m) problems.push(`${f}: hype word "${m[0]}"`);
  }
  if (/co-authored-by|generated with/i.test(text)) problems.push(`${f}: attribution line`);
}

const skill = read('skills/signalflag/SKILL.md');
const desc = /^description:\s*(.+)$/m.exec(skill)?.[1] || '';
if (!/^name:\s*signalflag$/m.test(skill)) problems.push('SKILL.md: name must be signalflag');
if (!desc || desc.length >= 200) problems.push(`SKILL.md: description must be under 200 characters (is ${desc.length})`);

const pkg = JSON.parse(read('package.json'));
const plugin = JSON.parse(read('.claude-plugin/plugin.json'));
const market = JSON.parse(read('.claude-plugin/marketplace.json'));
const AUTHOR = 'Athul Iyju Jacob <aijacob@oldport.ae>';
if (pkg.author !== AUTHOR) problems.push('package.json: author');
if (plugin.version !== pkg.version) problems.push('plugin.json: version differs from package.json');
if (market.plugins[0].version !== pkg.version) problems.push('marketplace.json: version differs from package.json');
if (`${plugin.author.name} <${plugin.author.email}>` !== AUTHOR) problems.push('plugin.json: author');
if (!read('action.yml').includes(`author: ${AUTHOR}`)) problems.push('action.yml: author');
if (!read('LICENSE').includes('Copyright (c) 2026 Athul Iyju Jacob')) problems.push('LICENSE: copyright line');
for (const cmd of ['signalflag', 'signalflag-diff']) {
  if (!read(`commands/${cmd}.md`).startsWith('---\ndescription:')) problems.push(`commands/${cmd}.md: frontmatter`);
}

if (problems.length) {
  process.stderr.write(problems.map((p) => '  ' + p).join('\n') + '\n');
  process.exitCode = 1;
} else {
  process.stdout.write(`docs and manifests ok (${textFiles.length} files checked)\n`);
}
