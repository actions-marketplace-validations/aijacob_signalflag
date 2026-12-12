import { matrixColumns, tagsOnPage, vendorName, verdict } from './common.js';
import { pageKey, hostOf } from '../util/misc.js';

/** @param {string} s */
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/**
 * Markdown report, also used for the GitHub pull request comment.
 * @param {any} result
 * @param {{maxFindings?: number, marker?: string, expect?: any[]}} [opts]
 */
export function renderMarkdown(result, opts = {}) {
  const max = opts.maxFindings ?? 50;
  const s = result.summary;
  const v = verdict(result, result.failOn);
  const multi = new Set((result.pages || []).map((/** @type {any} */ p) => hostOf(p.url))).size > 1;
  const label = (/** @type {string} */ u) => (multi ? hostOf(u) + pageKey(u) : pageKey(u));
  const out = [];
  if (opts.marker) out.push(opts.marker);
  out.push(`## signalflag ${v === 'fail' ? 'found problems' : 'passed'}`);
  out.push('');
  out.push(`${s.pages} page(s) audited: **${s.error} error(s)**, ${s.warning} warning(s), ${s.info} info. Fails on: ${result.failOn}.`);
  out.push('');
  if (result.findings.length) {
    out.push('| Severity | Rule | Page | Finding |');
    out.push('| --- | --- | --- | --- |');
    for (const f of result.findings.slice(0, max)) {
      const page = f.page && /^https?:/.test(f.page) ? label(f.page) : f.page || '';
      out.push(`| ${f.severity} | \`${f.ruleId}\` | ${cell(page)} | ${cell(f.message)} |`);
    }
    if (result.findings.length > max) out.push(`\n${result.findings.length - max} more in the full report.`);
    out.push('');
  }
  const pages = (result.pages || []).filter((/** @type {any} */ p) => !p.error);
  const cols = matrixColumns(pages, opts.expect);
  if (pages.length && cols.length) {
    out.push('<details><summary>Tags by page</summary>');
    out.push('');
    out.push(`| Page | ${cols.map(([, c]) => cell(vendorName(c.vendor) + ' ' + c.tagId)).join(' | ')} |`);
    out.push(`| --- | ${cols.map(() => '---').join(' | ')} |`);
    for (const p of pages) {
      const tags = tagsOnPage(p);
      out.push(
        `| ${cell(label(p.url))} | ${cols
          .map(([k]) => {
            const t = tags.get(k);
            if (!t) return '';
            const n = [...t.events.values()].reduce((a, b) => a + b, 0);
            return n ? `${n} event${n > 1 ? 's' : ''}` : 'loaded';
          })
          .join(' | ')} |`
      );
    }
    out.push('');
    out.push('</details>');
    out.push('');
  }
  out.push(`<sub>signalflag ${result.version}. The server side of Meta CAPI cannot be seen from a browser; signalflag checks the browser half.</sub>`);
  return out.join('\n') + '\n';
}
