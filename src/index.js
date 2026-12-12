/**
 * Programmatic API. The CLI, the agent skill and the GitHub Action all sit
 * on top of these functions.
 */
export { audit, exitCodeFor, resolveTargets, domainConfirmed, buildResult } from './audit.js';
export { resolveConfig, loadConfigFile, DEFAULTS, CONFIG_FILE } from './config.js';
export { snapshot, diffBaseline } from './baseline.js';
export { runChecks, checkUtm, parseCsv, urlsFromCsv } from './checks/index.js';
export { detectors, detectorsById, classifyRequest } from './detectors/index.js';
export { rules, rulesById } from './rules.js';
export { renderTerminal } from './report/terminal.js';
export { renderJson } from './report/json.js';
export { renderMarkdown } from './report/markdown.js';
export { renderHtml } from './report/html.js';
export { renderSarif } from './report/sarif.js';
