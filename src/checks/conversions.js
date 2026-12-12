import { finding } from '../rules.js';
import { detectorsById } from '../detectors/index.js';
import { isConversionEvent } from '../util/events.js';

/**
 * Check 6: what fires when forms, WhatsApp and phone links and CTAs are used.
 * Only has data when --simulate ran.
 * @param {any[]} pages
 * @returns {import('../rules.js').Finding[]}
 */
export function checkConversions(pages) {
  /** @type {import('../rules.js').Finding[]} */
  const out = [];
  for (const page of pages) {
    for (const r of page.simulation?.results || []) {
      if (!r.ok) {
        out.push(finding('conversion/simulate-failed', `Could not exercise ${r.target.label}: ${r.error}`, { page: page.url, details: { target: r.target } }));
        continue;
      }
      const conv = (r.hits || []).filter(isConversionEvent);
      const fired = [...new Set(conv.map((/** @type {any} */ h) => `${detectorsById[h.vendor]?.name || h.vendor} ${h.event}`))];
      r.conversions = fired;
      if (fired.length) continue;
      const dl = r.dataLayerEvents?.length ? ` (dataLayer got: ${r.dataLayerEvents.slice(0, 5).join(', ')})` : '';
      if (r.target.type === 'form') {
        out.push(
          finding('conversion/no-event-on-submit', `Submitting ${r.target.label} fired no conversion event${dl}`, {
            page: page.url,
            details: { target: r.target, dataLayerEvents: r.dataLayerEvents },
          })
        );
      } else if (r.target.type === 'link') {
        const what = r.target.kind === 'whatsapp' ? 'WhatsApp' : 'phone';
        out.push(
          finding('conversion/no-event-on-click', `Clicking the ${what} link ${r.target.href} fired no event${dl}`, {
            page: page.url,
            details: { target: r.target, dataLayerEvents: r.dataLayerEvents },
          })
        );
      }
    }
  }
  return out;
}
