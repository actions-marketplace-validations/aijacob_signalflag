import { checkPresence } from './presence.js';
import { checkDuplicates } from './duplicates.js';
import { checkConsent } from './consent.js';
import { checkAttribution } from './attribution.js';
import { checkConversions } from './conversions.js';
import { checkQuality } from './quality.js';
import { applyOverrides, SEVERITY_ORDER } from '../rules.js';

/**
 * Run every page-level check and apply rule overrides from config.
 * @param {any[]} pages
 * @param {any} config resolved config
 * @returns {import('../rules.js').Finding[]}
 */
export function runChecks(pages, config) {
  const all = [
    ...checkPresence(pages, config),
    ...checkDuplicates(pages, config),
    ...checkConsent(pages, config),
    ...checkAttribution(pages),
    ...checkConversions(pages),
    ...checkQuality(pages, config),
  ];
  return sortFindings(dedupe(applyOverrides(all, config.rules)));
}

/**
 * @param {import('../rules.js').Finding[]} findings
 */
export function dedupe(findings) {
  const seen = new Set();
  return findings.filter((f) => {
    const k = f.ruleId + '|' + f.page + '|' + f.message;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Most severe first, then by page.
 * @param {import('../rules.js').Finding[]} findings
 */
export function sortFindings(findings) {
  return [...findings].sort((a, b) => SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity] || String(a.page).localeCompare(String(b.page)) || a.ruleId.localeCompare(b.ruleId));
}

export { checkPresence, checkDuplicates, checkConsent, checkAttribution, checkConversions, checkQuality };
export { checkUtm, parseCsv, urlsFromCsv } from './utm.js';
