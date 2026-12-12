import { rules, rulesById } from '../rules.js';
import { pkg } from '../util/misc.js';

const LEVEL = { error: 'error', warning: 'warning', info: 'note' };

/**
 * SARIF 2.1.0. Locations point at the audited page URL, so code scanning
 * lists them without a file link.
 * @param {any} result
 */
export function renderSarif(result) {
  const used = new Set(result.findings.map((/** @type {any} */ f) => f.ruleId));
  const driverRules = rules
    .filter((r) => used.has(r.id))
    .map((r) => ({
      id: r.id,
      name: r.id.replace(/[/-](.)/g, (_, ch) => ch.toUpperCase()),
      shortDescription: { text: r.title },
      fullDescription: { text: r.why },
      helpUri: `https://github.com/aijacob/signalflag/blob/main/docs/rules.md#${r.id.replace(/\//g, '').toLowerCase()}`,
      help: {
        text: `${r.why}\nGTM: ${r.fix.gtm}\nCode: ${r.fix.code}\nWordPress: ${r.fix.wordpress}`,
        markdown: `${r.why}\n\n**GTM:** ${r.fix.gtm}\n\n**Hard-coded:** ${r.fix.code}\n\n**WordPress and Elementor:** ${r.fix.wordpress}`,
      },
      defaultConfiguration: { level: LEVEL[r.severity] },
    }));
  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'signalflag',
            version: pkg.version,
            semanticVersion: pkg.version,
            informationUri: 'https://github.com/aijacob/signalflag',
            rules: driverRules,
          },
        },
        results: result.findings.map((/** @type {any} */ f) => ({
          ruleId: f.ruleId,
          ruleIndex: driverRules.findIndex((r) => r.id === f.ruleId),
          level: LEVEL[/** @type {'error'|'warning'|'info'} */ (f.severity)],
          message: { text: f.page ? `${f.message} (${f.page})` : f.message },
          locations: [
            {
              physicalLocation: { artifactLocation: { uri: f.page && /^https?:/.test(f.page) ? f.page : 'signalflag.config.json' } },
            },
          ],
          partialFingerprints: { signalflag: `${f.ruleId}|${f.page}|${f.vendor || ''}|${f.tagId || ''}` },
          properties: { rule: rulesById[f.ruleId]?.title },
        })),
      },
    ],
  };
  return JSON.stringify(sarif, null, 2) + '\n';
}
