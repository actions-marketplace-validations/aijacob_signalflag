import { finding } from '../rules.js';
import { truncate } from '../util/misc.js';

/**
 * Small CSV parser: commas, quoted fields, doubled quotes, CRLF.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsv(text) {
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/**
 * Extract campaign URLs from CSV rows. Uses a column named url (or link,
 * landing_page, final_url); otherwise any cell that starts with http.
 * @param {string[][]} rows
 * @returns {{row: number, url: string}[]}
 */
export function urlsFromCsv(rows) {
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = header.findIndex((h) => ['url', 'link', 'landing_page', 'landing page', 'final_url', 'final url', 'destination', 'campaign_url', 'campaign url'].includes(h));
  const hasHeader = col >= 0 || !header.some((h) => /^https?:\/\//.test(h));
  /** @type {{row: number, url: string}[]} */
  const out = [];
  rows.forEach((r, i) => {
    if (hasHeader && i === 0) return;
    const cell = col >= 0 ? r[col] : r.find((c) => /^\s*https?:\/\//i.test(c));
    if (cell && cell.trim()) out.push({ row: i + 1, url: cell.trim() });
  });
  return out;
}

const SOURCE_SYNONYMS = /** @type {Record<string, string>} */ ({
  fb: 'facebook',
  facebook: 'facebook',
  ig: 'instagram',
  insta: 'instagram',
  instagram: 'instagram',
  tt: 'tiktok',
  tiktok: 'tiktok',
  li: 'linkedin',
  linkedin: 'linkedin',
  x: 'twitter',
  twitter: 'twitter',
  yt: 'youtube',
  youtube: 'youtube',
  gads: 'googleads',
  adwords: 'googleads',
  googleads: 'googleads',
  snap: 'snapchat',
  snapchat: 'snapchat',
});
const MEDIUM_SYNONYMS = /** @type {Record<string, string>} */ ({ ppc: 'cpc', cpc: 'cpc', paidsearch: 'cpc', email: 'email', mail: 'email', newsletter: 'email' });

/**
 * @param {string} field
 * @param {string} value
 */
function normalise(field, value) {
  const base = value.toLowerCase().replace(/%20/g, '').replace(/[\s_\-.+]+/g, '');
  if (field === 'utm_source') return SOURCE_SYNONYMS[base] || base;
  if (field === 'utm_medium') return MEDIUM_SYNONYMS[base] || base;
  return base;
}

/**
 * Check 5: UTM hygiene for a list of campaign URLs.
 * @param {{row: number, url: string}[]} entries
 * @returns {import('../rules.js').Finding[]}
 */
export function checkUtm(entries) {
  /** @type {import('../rules.js').Finding[]} */
  const out = [];
  /** @type {Record<string, Map<string, {raw: Set<string>, rows: number[]}>>} */
  const groups = { utm_source: new Map(), utm_medium: new Map(), utm_campaign: new Map() };

  for (const { row, url } of entries) {
    const where = `row ${row}: ${truncate(url, 90)}`;
    let u;
    try {
      u = new URL(url);
    } catch {
      out.push(finding('utm/invalid-url', 'Not a valid URL', { page: where }));
      continue;
    }
    // Look at the raw query so encoded spaces and duplicates are visible.
    const rawPairs = u.search
      .replace(/^\?/, '')
      .split('&')
      .filter(Boolean)
      .map((p) => {
        const i = p.indexOf('=');
        return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)];
      });
    const keys = rawPairs.map(([k]) => decodeURIComponentSafe(k).toLowerCase());
    if (!keys.includes('utm_source')) out.push(finding('utm/missing-source', 'utm_source is missing', { page: where }));
    if (!keys.includes('utm_medium')) out.push(finding('utm/missing-medium', 'utm_medium is missing', { page: where }));
    if (!keys.includes('utm_campaign')) out.push(finding('utm/missing-campaign', 'utm_campaign is missing', { page: where }));

    const seenKeys = new Set();
    for (const [rawK, rawV] of rawPairs) {
      const k = decodeURIComponentSafe(rawK).toLowerCase();
      if (['fbclid', 'gclid', 'ttclid', 'msclkid', 'li_fat_id'].includes(k)) {
        out.push(finding('utm/click-id', `Contains ${k}, which belongs to a single click`, { page: where }));
      }
      if (!k.startsWith('utm_')) continue;
      if (seenKeys.has(k)) out.push(finding('utm/duplicate-param', `${k} appears more than once`, { page: where }));
      seenKeys.add(k);
      const v = decodeURIComponentSafe(rawV.replace(/\+/g, ' '));
      if (/\s/.test(v) || /%20|\+/.test(rawV)) out.push(finding('utm/whitespace', `${k}="${v}" contains spaces`, { page: where }));
      if (v !== v.toLowerCase()) out.push(finding('utm/uppercase', `${k}="${v}" has capital letters`, { page: where }));
      if (groups[k] && v) {
        const n = normalise(k, v);
        if (!groups[k].has(n)) groups[k].set(n, { raw: new Set(), rows: [] });
        const g = /** @type {{raw: Set<string>, rows: number[]}} */ (groups[k].get(n));
        g.raw.add(v);
        g.rows.push(row);
      }
    }
  }

  for (const [field, map] of Object.entries(groups)) {
    for (const g of map.values()) {
      if (g.raw.size < 2) continue;
      const values = [...g.raw];
      out.push(
        finding('utm/naming-drift', `${field} written ${values.length} ways: ${values.map((v) => '"' + v + '"').join(', ')}`, {
          page: `rows ${[...new Set(g.rows)].slice(0, 12).join(', ')}`,
          details: { field, values, rows: g.rows },
        })
      );
    }
  }
  return out;
}

/** @param {string} s */
function decodeURIComponentSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
