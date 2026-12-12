import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { vendorIds } from './detectors/index.js';
import { rulesById } from './rules.js';

export const CONFIG_FILE = 'signalflag.config.json';

export const DEFAULTS = Object.freeze({
  urls: /** @type {string[]} */ ([]),
  sitemap: /** @type {string|null} */ (null),
  maxPages: 25,
  expect: /** @type {{vendor: string, id?: string, pages?: string[]}[]} */ ([]),
  failOn: /** @type {'error'|'warning'|'info'|'none'} */ ('error'),
  rules: /** @type {Record<string, string>} */ ({}),
  consent: { flows: /** @type {'first'|'all'|'off'} */ ('first') },
  attribution: { check: /** @type {'first'|'all'|'off'} */ ('first') },
  simulate: { respond: /** @type {'abort'|'success'} */ ('abort'), pages: /** @type {string[]} */ (['*']), maxTargets: 6 },
  meta: { capi: false },
  events: { requireValue: ['Purchase', 'purchase', 'CompletePayment', 'PlaceAnOrder'] },
  crawl: { delayMs: 1000, waitMs: 2500, timeoutMs: 30000, userAgent: /** @type {string|null} */ (null) },
  baseline: 'signalflag.baseline.json',
});

const TOP_KEYS = new Set(['$schema', ...Object.keys(DEFAULTS)]);

/**
 * Accept "meta:123", {"vendor":"meta","id":"123"} or {"tag":"meta",...}.
 * @param {any} e
 */
export function normaliseExpectation(e) {
  if (typeof e === 'string') {
    const [vendor, ...rest] = e.split(':');
    return { vendor: vendor.trim().toLowerCase(), id: rest.join(':').trim() || undefined, pages: ['*'] };
  }
  const vendor = String(e.vendor || e.tag || '').toLowerCase();
  const pages = e.pages == null ? ['*'] : Array.isArray(e.pages) ? e.pages.map(String) : [String(e.pages)];
  return { vendor, id: e.id != null ? String(e.id) : undefined, pages };
}

/**
 * Load signalflag.config.json from cwd or an explicit path.
 * @param {string|undefined} file
 * @param {string} cwd
 * @returns {{config: any, path: string|null}}
 */
export function loadConfigFile(file, cwd) {
  const p = file ? path.resolve(cwd, file) : path.join(cwd, CONFIG_FILE);
  if (!existsSync(p)) {
    if (file) throw configError(`Config file not found: ${p}`);
    return { config: {}, path: null };
  }
  try {
    return { config: JSON.parse(readFileSync(p, 'utf8')), path: p };
  } catch (err) {
    throw configError(`Could not parse ${p}: ${err instanceof Error ? err.message : err}`);
  }
}

/** @param {string} msg */
function configError(msg) {
  const e = new Error(msg);
  /** @type {any} */ (e).code = 'CONFIG';
  return e;
}

/**
 * Merge defaults, file config and CLI overrides, and validate.
 * @param {any} fileConfig
 * @param {any} overrides values from CLI flags (undefined means not given)
 */
export function resolveConfig(fileConfig = {}, overrides = {}) {
  for (const k of Object.keys(fileConfig)) {
    if (!TOP_KEYS.has(k)) throw configError(`Unknown config key "${k}". See schema/signalflag.config.schema.json`);
  }
  /** @type {any} */
  const c = structuredClone({ ...DEFAULTS });
  const merge = (/** @type {any} */ src) => {
    for (const [k, v] of Object.entries(src || {})) {
      if (v === undefined || k === '$schema') continue;
      if (v && typeof v === 'object' && !Array.isArray(v) && c[k] && typeof c[k] === 'object' && !Array.isArray(c[k])) c[k] = { ...c[k], ...v };
      else c[k] = v;
    }
  };
  merge(fileConfig);
  merge(overrides);

  c.expect = (c.expect || []).map(normaliseExpectation);
  for (const e of c.expect) {
    if (!vendorIds.includes(e.vendor)) throw configError(`Unknown tag "${e.vendor}" in expect. Known: ${vendorIds.join(', ')}`);
  }
  for (const [id, sev] of Object.entries(c.rules || {})) {
    if (!rulesById[id]) throw configError(`Unknown rule "${id}" in rules`);
    if (!['error', 'warning', 'info', 'off'].includes(String(sev))) throw configError(`Rule "${id}" must be error, warning, info or off`);
  }
  if (!['error', 'warning', 'info', 'none'].includes(c.failOn)) throw configError('failOn must be error, warning, info or none');
  if (!['first', 'all', 'off'].includes(c.consent.flows)) throw configError('consent.flows must be first, all or off');
  if (!['first', 'all', 'off'].includes(c.attribution.check)) throw configError('attribution.check must be first, all or off');
  if (!['abort', 'success'].includes(c.simulate.respond)) throw configError('simulate.respond must be abort or success');
  c.maxPages = Number(c.maxPages);
  if (!Number.isInteger(c.maxPages) || c.maxPages < 1) throw configError('maxPages must be a positive integer');
  for (const k of ['delayMs', 'waitMs', 'timeoutMs']) {
    c.crawl[k] = Number(c.crawl[k]);
    if (!Number.isFinite(c.crawl[k]) || c.crawl[k] < 0) throw configError(`crawl.${k} must be a number of milliseconds`);
  }
  return c;
}
