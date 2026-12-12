import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {{version: string, name: string}} */
export const pkg = JSON.parse(readFileSync(path.join(here, '..', '..', 'package.json'), 'utf8'));

export const TOOL_UA = `signalflag/${pkg.version} (+https://github.com/aijacob/signalflag)`;

/** @param {number} ms */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Spaces out page loads so signalflag never hammers a site.
 */
export class RateLimiter {
  /** @param {number} delayMs */
  constructor(delayMs) {
    this.delayMs = Math.max(0, delayMs || 0);
    this.last = 0;
  }
  async wait() {
    const due = this.last + this.delayMs - Date.now();
    if (this.last && due > 0) await sleep(due);
    this.last = Date.now();
  }
}

/**
 * Stable key for a page across hosts, so a staging run can be compared with a
 * production baseline: path plus query, without tracking test parameters.
 * @param {string} url
 */
export function pageKey(url) {
  try {
    const u = new URL(url);
    const sp = new URLSearchParams(u.search);
    for (const k of [...sp.keys()]) {
      if (/^(utm_|fbclid|gclid|ttclid|_gl$)/.test(k)) sp.delete(k);
    }
    const q = sp.toString();
    return (u.pathname || '/') + (q ? '?' + q : '');
  } catch {
    return url;
  }
}

/**
 * Minimal glob for page patterns: * matches anything except nothing special,
 * ** is the same as *. Patterns are matched against the page key (path+query)
 * and against the full URL.
 * @param {string} pattern
 * @param {string} url
 */
export function matchesPage(pattern, url) {
  if (!pattern || pattern === '*' || pattern === '**') return true;
  const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*') + '$');
  return re.test(pageKey(url)) || re.test(url);
}

/**
 * @param {string} s
 * @param {number} n
 */
export function truncate(s, n) {
  if (typeof s !== 'string') return s;
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** @param {string} url */
export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Registrable-ish site: last two labels, or three for common second-level
 * country domains (co.uk, com.au, ae and similar).
 * @param {string} host
 */
export function siteOf(host) {
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const sld = parts[parts.length - 2];
  if (/^(co|com|net|org|gov|ac|edu)$/.test(sld) && parts[parts.length - 1].length === 2) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}
