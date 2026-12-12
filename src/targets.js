import { readFileSync } from 'node:fs';

/**
 * Read a list file: one URL per line, # comments and blank lines ignored.
 * @param {string} file
 */
export function readUrlList(file) {
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

/** @param {string} s */
function decodeXml(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

/**
 * Parse a sitemap or sitemap index.
 * @param {string} xml
 * @returns {{index: boolean, locs: string[]}}
 */
export function parseSitemap(xml) {
  const index = /<sitemapindex[\s>]/i.test(xml);
  const locs = [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map((m) => decodeXml(m[1])).filter(Boolean);
  return { index, locs };
}

/**
 * Fetch URLs from a sitemap, following one level of sitemap index, up to max.
 * Uses Playwright's request client so proxy settings match the browser.
 * @param {string} sitemapUrl
 * @param {number} max
 * @param {string} userAgent
 */
export async function urlsFromSitemap(sitemapUrl, max, userAgent) {
  const { request } = await import('playwright');
  const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  const ctx = await request.newContext({ userAgent, ...(proxyUrl ? { proxy: { server: proxyUrl, bypass: 'localhost,127.0.0.1,::1' } } : {}) });
  /** @type {string[]} */
  const out = [];
  try {
    const fetchXml = async (/** @type {string} */ u) => {
      const res = await ctx.get(u, { timeout: 30000 });
      if (!res.ok()) throw new Error(`Sitemap ${u} returned HTTP ${res.status()}`);
      return res.text();
    };
    const root = parseSitemap(await fetchXml(sitemapUrl));
    if (!root.index) {
      out.push(...root.locs);
    } else {
      for (const child of root.locs.slice(0, 10)) {
        if (out.length >= max) break;
        out.push(...parseSitemap(await fetchXml(child)).locs);
      }
    }
  } finally {
    await ctx.dispose();
  }
  return [...new Set(out)].slice(0, max);
}

/**
 * @param {string} u
 */
export function normaliseUrl(u) {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(u);
  const withScheme = /^https?:\/\//i.test(u) ? u : (local ? 'http://' : 'https://') + u;
  const parsed = new URL(withScheme);
  return parsed.toString();
}
