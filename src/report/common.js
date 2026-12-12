import { detectorsById } from '../detectors/index.js';
import { firedHits } from '../checks/presence.js';

/** @param {any} s */
export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** @param {string} v */
export const vendorName = (v) => detectorsById[v]?.name || v;

export const VENDOR_COLORS = /** @type {Record<string, string>} */ ({
  meta: '#4263eb',
  ga4: '#e8590c',
  gtm: '#0c8599',
  'google-ads': '#2b8a3e',
  tiktok: '#d6336c',
  linkedin: '#1864ab',
  snap: '#e0a800',
  x: '#495057',
  clarity: '#7048e8',
  hotjar: '#f76707',
  yandex: '#c92a2a',
});

/**
 * Tags per page, for the matrix: vendor:id -> {events: Map<event, count>, library: bool}.
 * @param {any} page
 */
export function tagsOnPage(page) {
  /** @type {Map<string, {vendor: string, tagId: string, events: Map<string, number>, library: boolean}>} */
  const m = new Map();
  // Count per page load (load, accept, accept-reload are separate loads) and
  // keep the highest count, so "x2" always means twice in one load.
  /** @type {Map<string, Map<string, number>>} */
  const perPhase = new Map();
  for (const h of firedHits(page)) {
    if (h.kind === 'echo' || !h.tagId) continue;
    if (h.vendor === 'ga4' && /^GT-/.test(h.tagId)) continue;
    const k = h.vendor + ':' + h.tagId;
    if (!m.has(k)) m.set(k, { vendor: h.vendor, tagId: h.tagId, events: new Map(), library: false });
    const t = /** @type {any} */ (m.get(k));
    if (h.kind !== 'event') {
      t.library = true;
      continue;
    }
    const pk = k + '|' + h.event;
    if (!perPhase.has(pk)) perPhase.set(pk, new Map());
    const ph = /** @type {Map<string, number>} */ (perPhase.get(pk));
    ph.set(h.phase, (ph.get(h.phase) || 0) + 1);
    t.events.set(h.event, Math.max(t.events.get(h.event) || 0, /** @type {number} */ (ph.get(h.phase))));
  }
  return m;
}

/**
 * Columns for the page-by-tag matrix: every tag seen plus expected tags.
 * @param {any[]} pages
 * @param {any[]} expect
 */
export function matrixColumns(pages, expect = []) {
  /** @type {Map<string, {vendor: string, tagId: string}>} */
  const cols = new Map();
  for (const p of pages) for (const [k, t] of tagsOnPage(p)) cols.set(k, { vendor: t.vendor, tagId: t.tagId });
  for (const e of expect) if (e.id) cols.set(e.vendor + ':' + e.id, { vendor: e.vendor, tagId: e.id });
  return [...cols.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * @param {import('../rules.js').Finding[]} findings
 */
export function groupByPage(findings) {
  /** @type {Map<string, import('../rules.js').Finding[]>} */
  const m = new Map();
  for (const f of findings) {
    const k = f.page || '(run)';
    if (!m.has(k)) m.set(k, []);
    /** @type {any[]} */ (m.get(k)).push(f);
  }
  return m;
}

/** @param {{summary: {error: number, warning: number, info: number}}} r @param {string} failOn */
export function verdict(r, failOn) {
  if (failOn === 'none') return 'pass';
  if (r.summary.error) return failOn === 'error' || failOn === 'warning' || failOn === 'info' ? 'fail' : 'pass';
  if (r.summary.warning && (failOn === 'warning' || failOn === 'info')) return 'fail';
  if (r.summary.info && failOn === 'info') return 'fail';
  return 'pass';
}
