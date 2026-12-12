/**
 * JSON output. Stable top-level shape: tool, version, mode, summary,
 * findings[], pages[]. Agents should read summary and findings.
 * @param {any} result
 */
export function renderJson(result) {
  return JSON.stringify(result, null, 2) + '\n';
}
