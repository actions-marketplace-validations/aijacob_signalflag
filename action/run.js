// GitHub Action entry point. Runs the CLI for the audit, and for a diff when
// a baseline exists, writes outputs and the job summary, and keeps a single
// pull request comment up to date. Plain Node so it runs on every runner OS.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.env;
const MARKER = '<!-- signalflag-report -->';
const bin = path.join(env.SF_ACTION_PATH || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), 'bin', 'signalflag.js');
const reportDir = path.join(env.RUNNER_TEMP || tmpdir(), 'signalflag-report');
mkdirSync(reportDir, { recursive: true });

/** @param {string|undefined} s */
const words = (s) => (s || '').split(/\s+/).map((x) => x.trim()).filter(Boolean);
/** @param {string|undefined} s */
const isTrue = (s) => String(s).toLowerCase() === 'true';

/** @param {string} name @param {string|number} value */
function output(name, value) {
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

const pageArgs = [...words(env.SF_URLS)];
if (env.SF_LIST) pageArgs.push('--list', env.SF_LIST);
if (env.SF_SITEMAP) pageArgs.push('--sitemap', env.SF_SITEMAP);
if (env.SF_MAX_PAGES) pageArgs.push('--max-pages', env.SF_MAX_PAGES);

const common = ['--no-color'];
if (env.SF_CONFIG) common.push('--config', env.SF_CONFIG);
if (env.SF_FAIL_ON) common.push('--fail-on', env.SF_FAIL_ON);
if (env.SF_CONSENT) common.push('--consent', env.SF_CONSENT);
if (env.SF_ATTRIBUTION) common.push('--attribution', env.SF_ATTRIBUTION);
if (env.SF_WAIT) common.push('--wait', env.SF_WAIT);
if (env.SF_DELAY) common.push('--delay', env.SF_DELAY);
for (const e of words(env.SF_EXPECT)) common.push('--expect', e);

/**
 * @param {string[]} args
 */
function cli(args) {
  const r = spawnSync(process.execPath, [bin, ...args], { stdio: 'inherit', env });
  return r.status ?? 2;
}

const out = (/** @type {string} */ f) => path.join(reportDir, f);

const auditArgs = [...pageArgs, ...common, '--html', out('report.html'), '--json', out('report.json'), '--md', out('report.md'), '--sarif', out('report.sarif')];
if (isTrue(env.SF_SIMULATE)) {
  if (!env.SF_CONFIRM_DOMAIN) {
    console.error('signalflag: simulate is true but confirm-domain is empty. Set confirm-domain to the domain under test.');
    output('exit-code', 2);
    process.exit(2);
  }
  auditArgs.push('--simulate', '--confirm-domain', env.SF_CONFIRM_DOMAIN);
}
const auditCode = cli(auditArgs);

let diffCode = 0;
const baseline = env.SF_BASELINE ? path.resolve(env.SF_BASELINE) : '';
const haveBaseline = Boolean(baseline && existsSync(baseline));
if (haveBaseline) {
  diffCode = cli(['diff', ...pageArgs, ...common, '--baseline', baseline, '--html', out('diff.html'), '--json', out('diff.json'), '--md', out('diff.md')]);
}

let code;
if (auditCode === 2 || diffCode === 2) code = 2;
else if (haveBaseline && isTrue(env.SF_DIFF_ONLY)) code = diffCode;
else code = Math.max(auditCode, diffCode);

/** @type {any} */
let summary = { error: 0, warning: 0, info: 0 };
try {
  summary = JSON.parse(readFileSync(out('report.json'), 'utf8')).summary;
} catch {
  // the audit failed before writing a report
}
output('exit-code', code);
output('errors', summary.error ?? 0);
output('warnings', summary.warning ?? 0);
output('report-dir', reportDir);
output('sarif-file', existsSync(out('report.sarif')) ? out('report.sarif') : '');

const read = (/** @type {string} */ f) => (existsSync(out(f)) ? readFileSync(out(f), 'utf8') : '');
let markdown = read('report.md');
if (haveBaseline) markdown += '\n### Compared with baseline\n\n' + read('diff.md').replace(/^## /m, '#### ');
if (env.GITHUB_STEP_SUMMARY && markdown) appendFileSync(env.GITHUB_STEP_SUMMARY, markdown + '\n');

if (isTrue(env.SF_COMMENT) && markdown) {
  try {
    await comment(markdown);
  } catch (err) {
    console.error(`signalflag: could not update the pull request comment: ${err instanceof Error ? err.message : err}`);
  }
}

process.exit(code);

/**
 * Create or update one comment on the pull request, found by a marker.
 * @param {string} md
 */
async function comment(md) {
  const event = env.GITHUB_EVENT_PATH && existsSync(env.GITHUB_EVENT_PATH) ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) : {};
  const number = event.pull_request?.number;
  if (!number) {
    console.log('signalflag: not a pull request event, skipping the comment');
    return;
  }
  const api = env.GITHUB_API_URL || 'https://api.github.com';
  const repo = env.GITHUB_REPOSITORY;
  const runUrl = `${env.GITHUB_SERVER_URL || 'https://github.com'}/${repo}/actions/runs/${env.GITHUB_RUN_ID}`;
  const body = `${MARKER}\n${md}\n[Full HTML report in the workflow artifacts](${runUrl})\n`;
  const headers = { authorization: `Bearer ${env.SF_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'signalflag-action' };
  /** @type {any} */
  let existing = null;
  for (let page = 1; page <= 10 && !existing; page++) {
    const res = await fetch(`${api}/repos/${repo}/issues/${number}/comments?per_page=100&page=${page}`, { headers });
    if (!res.ok) throw new Error(`list comments: HTTP ${res.status}`);
    const list = await res.json();
    existing = list.find((/** @type {any} */ c) => typeof c.body === 'string' && c.body.includes(MARKER));
    if (list.length < 100) break;
  }
  const res = existing
    ? await fetch(`${api}/repos/${repo}/issues/comments/${existing.id}`, { method: 'PATCH', headers, body: JSON.stringify({ body }) })
    : await fetch(`${api}/repos/${repo}/issues/${number}/comments`, { method: 'POST', headers, body: JSON.stringify({ body }) });
  if (!res.ok) throw new Error(`${existing ? 'update' : 'create'} comment: HTTP ${res.status}`);
  console.log(`signalflag: ${existing ? 'updated' : 'posted'} the pull request comment`);
}
