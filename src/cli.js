import { parseArgs } from 'node:util';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { audit, exitCodeFor, resolveTargets, buildResult } from './audit.js';
import { loadConfigFile, resolveConfig, CONFIG_FILE } from './config.js';
import { snapshot, diffBaseline } from './baseline.js';
import { checkUtm, parseCsv, urlsFromCsv } from './checks/utm.js';
import { sortFindings } from './checks/index.js';
import { applyOverrides, rules } from './rules.js';
import { renderTerminal } from './report/terminal.js';
import { renderJson } from './report/json.js';
import { renderMarkdown } from './report/markdown.js';
import { renderHtml } from './report/html.js';
import { renderSarif } from './report/sarif.js';
import { pkg, hostOf, pageKey } from './util/misc.js';
import { vendorIds } from './detectors/index.js';

const HELP = `signalflag ${pkg.version}
Audit marketing tracking on live websites.

Usage
  signalflag [audit] <url...> [options]   audit pages
  signalflag snapshot <url...> [options]  save what fires to a baseline file
  signalflag diff <url...> [options]      compare a run with the baseline
  signalflag utm <file.csv> [options]     check campaign URLs for UTM mistakes
  signalflag init                         write a starter ${CONFIG_FILE}
  signalflag rules                        list all rules

Pages
  --list <file>            one URL per line
  --sitemap <url>          read URLs from a sitemap
  --max-pages <n>          cap on pages (default 25)

Checks
  --expect <tag:id>        expected tag on every page, repeatable
                           tags: ${vendorIds.join(', ')}
  --consent <mode>         accept/reject flows: first (default), all, off
  --attribution <mode>     redirect check: first (default), all, off
  --simulate               exercise forms, WhatsApp and tel links, CTAs.
                           Asks you to type the domain to confirm.
  --confirm-domain <d>     confirm --simulate without a prompt (CI)

Output
  --json <file|->          JSON report (- for stdout)
  --md <file|->            Markdown report
  --html <file>            self-contained HTML report
  --sarif <file|->         SARIF 2.1.0 for code scanning
  --fail-on <level>        error (default), warning, info, none
  --baseline <file>        baseline path (default signalflag.baseline.json)
  -v, --verbose            show why each finding matters
  -q, --quiet              no progress messages
  --no-color               plain output

Browser
  --delay <ms>             pause between page loads (default 1000)
  --wait <ms>              wait after load for late pixels (default 2500)
  --timeout <ms>           navigation timeout (default 30000)
  --headed                 show the browser window
  -c, --config <file>      config file (default ./${CONFIG_FILE})

Exit codes: 0 clean, 1 findings at or above --fail-on, 2 tool error.
First run: npx playwright install chromium
`;

const OPTIONS = /** @type {const} */ ({
  config: { type: 'string', short: 'c' },
  list: { type: 'string' },
  sitemap: { type: 'string' },
  'max-pages': { type: 'string' },
  expect: { type: 'string', multiple: true },
  consent: { type: 'string' },
  attribution: { type: 'string' },
  simulate: { type: 'boolean' },
  'confirm-domain': { type: 'string', multiple: true },
  json: { type: 'string' },
  md: { type: 'string' },
  html: { type: 'string' },
  sarif: { type: 'string' },
  'fail-on': { type: 'string' },
  baseline: { type: 'string' },
  delay: { type: 'string' },
  wait: { type: 'string' },
  timeout: { type: 'string' },
  headed: { type: 'boolean' },
  verbose: { type: 'boolean', short: 'v' },
  quiet: { type: 'boolean', short: 'q' },
  'no-color': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'V' },
});

const COMMANDS = new Set(['audit', 'snapshot', 'diff', 'utm', 'init', 'rules', 'help']);

/**
 * @param {string} msg
 * @param {number} code
 */
function fail(msg, code = 2) {
  const e = new Error(msg);
  /** @type {any} */ (e).exitCode = code;
  return e;
}

/**
 * Drop undefined values so they do not override config.
 * @param {Record<string, any>} obj
 */
function defined(obj) {
  const out = Object.fromEntries(Object.entries(obj).filter(([, val]) => val !== undefined));
  return Object.keys(out).length ? out : undefined;
}

/**
 * Write output to a file or stdout ("-").
 * @param {string} target
 * @param {string} content
 * @param {NodeJS.WriteStream} stdout
 */
function emit(target, content, stdout) {
  if (target === '-') {
    stdout.write(content);
    return;
  }
  const dir = path.dirname(path.resolve(target));
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(target, content);
}

/**
 * Ask the user to type each domain before --simulate runs on it.
 * @param {string[]} hosts
 * @param {string[]} preconfirmed
 * @param {{stdin: NodeJS.ReadStream, stderr: NodeJS.WriteStream}} io
 */
async function confirmSimulation(hosts, preconfirmed, io) {
  const norm = (/** @type {string} */ h) => h.toLowerCase().replace(/^www\./, '');
  const confirmed = new Set(preconfirmed.map((d) => norm(d.replace(/^https?:\/\//, '').replace(/\/.*$/, ''))));
  const pending = [...new Set(hosts.map(norm))].filter((h) => ![...confirmed].some((d) => h === d || h.endsWith('.' + d)));
  if (!pending.length) return [...confirmed];
  if (!io.stdin.isTTY) {
    throw fail(`--simulate needs confirmation for ${pending.join(', ')}. Pass --confirm-domain ${pending[0]} in non-interactive runs.`);
  }
  const rl = createInterface({ input: io.stdin, output: io.stderr });
  try {
    for (const host of pending) {
      io.stderr.write(
        `\n--simulate will fill and submit forms and click WhatsApp, phone and CTA links on ${host}.\n` +
          `Every submission, navigation and tracking beacon is intercepted in the browser, so nothing reaches the site or the ad platforms.\n`
      );
      const answer = (await rl.question(`Type the domain to confirm (${host}): `)).trim().toLowerCase();
      if (norm(answer) !== host) throw fail(`Not confirmed. Simulation was not run on ${host}.`);
      confirmed.add(host);
    }
  } finally {
    rl.close();
  }
  return [...confirmed];
}

/**
 * @param {string[]} argv
 * @param {{stdout?: NodeJS.WriteStream, stderr?: NodeJS.WriteStream, stdin?: NodeJS.ReadStream, cwd?: string, hooks?: any}} [io]
 * @returns {Promise<number>} exit code
 */
export async function main(argv, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const stdin = io.stdin || process.stdin;
  const cwd = io.cwd || process.cwd();
  try {
    let parsed;
    try {
      parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
    } catch (err) {
      throw fail(`${err instanceof Error ? err.message : err}\nRun signalflag --help for usage.`);
    }
    const { values: v, positionals } = parsed;
    if (v.version) {
      stdout.write(pkg.version + '\n');
      return 0;
    }
    let command = 'audit';
    if (positionals[0] && COMMANDS.has(positionals[0])) command = /** @type {string} */ (positionals.shift());
    if (v.help || command === 'help' || (command === 'audit' && !positionals.length && !v.list && !v.sitemap && !existsSync(path.join(cwd, CONFIG_FILE)) && !v.config)) {
      stdout.write(HELP);
      return v.help || command === 'help' ? 0 : 2;
    }

    if (command === 'rules') {
      for (const r of rules) stdout.write(`${r.severity.padEnd(8)} ${r.id.padEnd(36)} ${r.title}\n`);
      return 0;
    }

    if (command === 'init') {
      const file = path.join(cwd, CONFIG_FILE);
      if (existsSync(file)) throw fail(`${CONFIG_FILE} already exists`);
      const starter = {
        $schema: 'https://raw.githubusercontent.com/aijacob/signalflag/main/schema/signalflag.config.schema.json',
        urls: ['https://example.com/'],
        maxPages: 25,
        expect: [
          { vendor: 'meta', id: 'YOUR_PIXEL_ID', pages: ['*'] },
          { vendor: 'ga4', id: 'G-XXXXXXXXXX' },
        ],
        failOn: 'error',
        rules: {},
      };
      writeFileSync(file, JSON.stringify(starter, null, 2) + '\n');
      stdout.write(`Wrote ${CONFIG_FILE}. Replace the example URL and IDs.\n`);
      return 0;
    }

    const { config: fileConfig } = command === 'utm' ? { config: {} } : loadConfigFile(v.config, cwd);
    const config = resolveConfig(fileConfig, {
      sitemap: v.sitemap,
      maxPages: v['max-pages'],
      failOn: v['fail-on'],
      baseline: v.baseline,
      expect: v.expect ? [...(fileConfig.expect || []), ...v.expect] : undefined,
      consent: v.consent ? { flows: v.consent } : undefined,
      attribution: v.attribution ? { check: v.attribution } : undefined,
      crawl: defined({ delayMs: v.delay, waitMs: v.wait, timeoutMs: v.timeout }),
    });

    const color = !v['no-color'] && !process.env.NO_COLOR && Boolean(/** @type {any} */ (stdout).isTTY);
    const toStdout = [v.json, v.md, v.sarif].includes('-');
    const progress = (/** @type {string} */ m) => {
      if (!v.quiet) stderr.write(m + '\n');
    };

    /** @type {any} */
    let result;
    if (command === 'utm') {
      const file = positionals[0];
      if (!file) throw fail('Usage: signalflag utm <campaigns.csv>');
      if (!existsSync(path.resolve(cwd, file))) throw fail(`File not found: ${file}`);
      const entries = urlsFromCsv(parseCsv(readFileSync(path.resolve(cwd, file), 'utf8')));
      if (!entries.length) throw fail(`No URLs found in ${file}. Use a column named url, or cells that start with http.`);
      const findings = sortFindings(applyOverrides(checkUtm(entries), config.rules));
      result = buildResult({ pages: [], findings, startedAt: new Date(), config, mode: 'utm' });
      result.summary.urls = entries.length;
    } else {
      const targets = await resolveTargets({ config, urls: positionals, listFile: v.list ? path.resolve(cwd, v.list) : undefined, onProgress: progress });
      if (!targets.length) throw fail('No pages to audit. Pass a URL, --list, --sitemap, or set urls in the config.');
      /** @type {string[]} */
      let confirmedDomains = [];
      if (v.simulate) {
        if (command !== 'audit') throw fail('--simulate only works with audit');
        confirmedDomains = await confirmSimulation(
          targets.map(hostOf),
          v['confirm-domain'] || [],
          { stdin, stderr }
        );
      } else if (v['confirm-domain']) {
        throw fail('--confirm-domain only applies together with --simulate');
      }
      result = await audit({ config, targets, confirmedDomains, headed: v.headed, onProgress: progress, hooks: io.hooks });

      const baselinePath = path.resolve(cwd, config.baseline);
      if (command === 'snapshot') {
        const snap = snapshot(result.pages);
        writeFileSync(baselinePath, JSON.stringify(snap, null, 2) + '\n');
        progress(`Saved baseline for ${Object.keys(snap.pages).length} page(s) to ${path.relative(cwd, baselinePath) || baselinePath}`);
        result.mode = 'snapshot';
      } else if (command === 'diff') {
        if (!existsSync(baselinePath)) throw fail(`Baseline not found: ${baselinePath}. Run signalflag snapshot first.`);
        const base = JSON.parse(readFileSync(baselinePath, 'utf8'));
        const urls = Object.fromEntries(result.pages.map((/** @type {any} */ p) => [pageKey(p.finalUrl || p.url), p.url]));
        const findings = sortFindings(applyOverrides(diffBaseline(base, snapshot(result.pages), urls), config.rules));
        const loadFailures = result.findings.filter((/** @type {any} */ f) => f.ruleId.startsWith('page/'));
        result = buildResult({ pages: result.pages, findings: [...loadFailures, ...findings], startedAt: new Date(result.startedAt), config, mode: 'diff', simulated: false });
      }
    }

    if (v.json) emit(v.json === '-' ? '-' : path.resolve(cwd, v.json), renderJson(result), stdout);
    if (v.md) emit(v.md === '-' ? '-' : path.resolve(cwd, v.md), renderMarkdown(result, { expect: config.expect }), stdout);
    if (v.sarif) emit(v.sarif === '-' ? '-' : path.resolve(cwd, v.sarif), renderSarif(result), stdout);
    if (v.html) {
      if (v.html === '-') throw fail('--html needs a file name');
      emit(path.resolve(cwd, v.html), renderHtml(result, { expect: config.expect }), stdout);
      progress(`HTML report: ${path.resolve(cwd, v.html)}`);
    }
    if (!toStdout) stdout.write(renderTerminal(result, { color, verbose: v.verbose }) + '\n');

    if (command === 'snapshot') return 0;
    return exitCodeFor(result, config.failOn);
  } catch (err) {
    const e = /** @type {any} */ (err);
    stderr.write(`signalflag: ${e?.message || e}\n`);
    if (process.env.SIGNALFLAG_DEBUG && e?.stack) stderr.write(e.stack + '\n');
    return e?.exitCode === 1 ? 1 : 2;
  }
}
