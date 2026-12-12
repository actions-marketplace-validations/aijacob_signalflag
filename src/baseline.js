import { finding } from './rules.js';
import { detectorsById } from './detectors/index.js';
import { isNoiseEvent } from './util/events.js';
import { pageKey, pkg } from './util/misc.js';
import { firedHits } from './checks/presence.js';

/**
 * @typedef {{tags: string[], events: string[], dataLayer: string[]}} PageSignature
 * @typedef {{version: 1, tool: string, createdAt: string, pages: Record<string, PageSignature>}} Baseline
 */

/**
 * What fires on each page, reduced to stable keys.
 * @param {any[]} pages
 * @returns {Baseline}
 */
export function snapshot(pages) {
  /** @type {Record<string, PageSignature>} */
  const out = {};
  for (const page of pages) {
    if (page.error) continue;
    const hits = firedHits(page);
    const tags = new Set();
    const events = new Set();
    for (const h of hits) {
      if (!h.tagId) continue;
      if (h.kind === 'event' || (h.vendor === 'gtm' && h.kind === 'library')) tags.add(`${h.vendor}:${h.tagId}`);
      if (h.kind === 'event' && !isNoiseEvent(h)) events.add(`${h.vendor}:${h.tagId}:${h.event}`);
    }
    const dl = new Set();
    for (const e of page.dataLayer || []) {
      if (e && typeof e === 'object' && !Array.isArray(e) && typeof e.event === 'string' && !e.event.startsWith('gtm.')) dl.add(e.event);
    }
    out[pageKey(page.finalUrl || page.url)] = { tags: [...tags].sort(), events: [...events].sort(), dataLayer: [...dl].sort() };
  }
  return { version: 1, tool: `signalflag ${pkg.version}`, createdAt: new Date().toISOString(), pages: out };
}

/** @param {string} key vendor:id[:event] */
function pretty(key) {
  const [vendor, ...rest] = key.split(':');
  return `${detectorsById[vendor]?.name || vendor} ${rest.join(' ')}`;
}

/**
 * Compare a fresh snapshot with a saved baseline.
 * @param {Baseline} baseline
 * @param {Baseline} current
 * @param {Record<string, string>} [urlsByKey] page key to URL for messages
 * @returns {import('./rules.js').Finding[]}
 */
export function diffBaseline(baseline, current, urlsByKey = {}) {
  /** @type {import('./rules.js').Finding[]} */
  const out = [];
  for (const [key, base] of Object.entries(baseline.pages || {})) {
    const cur = current.pages[key];
    const page = urlsByKey[key] || key;
    if (!cur) {
      out.push(finding('diff/page-missing', `Page ${key} is in the baseline but was not audited`, { page }));
      continue;
    }
    const missingTags = base.tags.filter((t) => !cur.tags.includes(t));
    for (const t of missingTags) out.push(finding('diff/tag-missing', `${pretty(t)} fired in the baseline but not now`, { page, details: { key: t } }));
    for (const e of base.events) {
      if (cur.events.includes(e)) continue;
      // Do not repeat every event of a tag that is already reported missing.
      if (missingTags.some((t) => e.startsWith(t + ':'))) continue;
      out.push(finding('diff/event-missing', `${pretty(e)} fired in the baseline but not now`, { page, details: { key: e } }));
    }
    for (const d of base.dataLayer || []) {
      if (!(cur.dataLayer || []).includes(d)) out.push(finding('diff/datalayer-missing', `dataLayer event "${d}" was pushed in the baseline but not now`, { page }));
    }
    const added = [...cur.tags.filter((t) => !base.tags.includes(t)), ...cur.events.filter((e) => !base.events.includes(e) && !cur.tags.some((t) => !base.tags.includes(t) && e.startsWith(t + ':')))];
    if (added.length) out.push(finding('diff/tag-added', `New since baseline: ${added.map(pretty).join(', ')}`, { page, details: { added } }));
  }
  return out;
}
