import { launchBrowser, capturePage, runConsentFlow, runAttribution, runSimulation, simulationTargets } from './browser.js';
import { runChecks } from './checks/index.js';
import { consentDefaults } from './checks/consent.js';
import { RateLimiter, matchesPage, pkg, hostOf, TOOL_UA } from './util/misc.js';
import { SEVERITY_ORDER } from './rules.js';
import { urlsFromSitemap, readUrlList, normaliseUrl } from './targets.js';

/**
 * @typedef {object} AuditOptions
 * @property {any} config                  resolved config (see config.js)
 * @property {string[]} [urls]             URLs from the command line
 * @property {string} [listFile]           file with one URL per line
 * @property {string[]} [targets]          already resolved page list (skips url, list and sitemap)
 * @property {string[]} [confirmedDomains] domains the user confirmed for --simulate; empty means no simulation
 * @property {boolean} [headed]
 * @property {(msg: string) => void} [onProgress]
 * @property {{context?: (ctx: import('playwright').BrowserContext) => any}} [hooks]
 */

/**
 * True if host is the confirmed domain or a subdomain of it.
 * @param {string} host
 * @param {string[]} domains
 */
export function domainConfirmed(host, domains) {
  const h = host.toLowerCase().replace(/^www\./, '');
  return domains.some((d) => {
    const dd = d.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
    return h === dd || h.endsWith('.' + dd);
  });
}

/**
 * Work out which pages to audit: CLI URLs, list file, config urls, sitemap.
 * @param {AuditOptions} opts
 */
export async function resolveTargets(opts) {
  if (opts.targets) return opts.targets;
  const c = opts.config;
  const urls = [...(opts.urls || [])];
  if (opts.listFile) urls.push(...readUrlList(opts.listFile));
  if (!urls.length) urls.push(...(c.urls || []));
  if (c.sitemap) {
    opts.onProgress?.(`Reading sitemap ${c.sitemap}`);
    urls.push(...(await urlsFromSitemap(c.sitemap, c.maxPages, TOOL_UA)));
  }
  const unique = [...new Set(urls.map(normaliseUrl))];
  return unique.slice(0, c.maxPages);
}

/**
 * Run a full audit.
 * @param {AuditOptions} opts
 */
export async function audit(opts) {
  const c = opts.config;
  const startedAt = new Date();
  const targets = await resolveTargets(opts);
  if (!targets.length) {
    const e = new Error('No pages to audit. Pass a URL, --list, --sitemap, or set urls in signalflag.config.json');
    /** @type {any} */ (e).code = 'USAGE';
    throw e;
  }
  const limiter = new RateLimiter(c.crawl.delayMs);
  const base = { waitMs: c.crawl.waitMs, timeoutMs: c.crawl.timeoutMs, userAgent: c.crawl.userAgent || undefined, limiter, hooks: opts.hooks };
  const browser = await launchBrowser({ headed: opts.headed });
  /** @type {any[]} */
  const pages = [];
  try {
    for (const [i, url] of targets.entries()) {
      opts.onProgress?.(`[${i + 1}/${targets.length}] ${url}`);
      pages.push(await capturePage(browser, url, base));
    }

    if (c.consent.flows !== 'off') {
      const withCmp = pages.filter((p) => !p.error && p.cmp && p.cmp.visible);
      for (const page of c.consent.flows === 'all' ? withCmp : withCmp.slice(0, 1)) {
        opts.onProgress?.(`Consent: accept and reject on ${page.url}`);
        page.consent = {
          accept: await runConsentFlow(browser, page.url, 'accept', base),
          reject: await runConsentFlow(browser, page.url, 'reject', base),
        };
      }
    }

    if (c.attribution.check !== 'off') {
      const ok = pages.filter((p) => !p.error);
      for (const page of c.attribution.check === 'all' ? ok : ok.slice(0, 1)) {
        opts.onProgress?.(`Attribution: landing with test UTMs and click IDs on ${page.url}`);
        page.attribution = await runAttribution(browser, page.url, base);
      }
    }

    const domains = opts.confirmedDomains || [];
    if (domains.length) {
      for (const page of pages) {
        if (page.error) continue;
        if (!domainConfirmed(hostOf(page.url), domains)) continue;
        if (!(c.simulate.pages || ['*']).some((/** @type {string} */ p) => matchesPage(p, page.url))) continue;
        const targetsOnPage = simulationTargets(page);
        if (!targetsOnPage.length) {
          page.simulation = { results: [], blocked: [], note: 'No forms, WhatsApp or phone links, or CTAs found' };
          continue;
        }
        opts.onProgress?.(`Simulate: ${Math.min(targetsOnPage.length, c.simulate.maxTargets)} interaction(s) on ${page.url}`);
        page.simulation = await runSimulation(browser, page.url, { ...base, respond: c.simulate.respond, maxTargets: c.simulate.maxTargets, targets: targetsOnPage });
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }

  for (const p of pages) p.consentDefaults = consentDefaults(p.hits || []);
  const findings = runChecks(pages, c);
  return buildResult({ pages, findings, startedAt, config: c, simulated: (opts.confirmedDomains || []).length > 0 });
}

/**
 * @param {{pages: any[], findings: import('./rules.js').Finding[], startedAt: Date, config: any, simulated?: boolean, mode?: string}} p
 */
export function buildResult({ pages, findings, startedAt, config, simulated = false, mode = 'audit' }) {
  const counts = { error: 0, warning: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return {
    tool: 'signalflag',
    version: pkg.version,
    mode,
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    simulated,
    failOn: config.failOn,
    summary: { pages: pages.length, ...counts },
    findings,
    pages,
  };
}

/**
 * Exit code for a result: 1 when any finding reaches failOn.
 * @param {{findings: import('./rules.js').Finding[]}} result
 * @param {string} failOn
 */
export function exitCodeFor(result, failOn) {
  if (failOn === 'none') return 0;
  const threshold = SEVERITY_ORDER[/** @type {'error'|'warning'|'info'} */ (failOn)];
  return result.findings.some((f) => SEVERITY_ORDER[f.severity] >= threshold) ? 1 : 0;
}
