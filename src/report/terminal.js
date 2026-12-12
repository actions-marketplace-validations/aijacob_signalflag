import { groupByPage, tagsOnPage, vendorName, verdict } from './common.js';
import { rulesById } from '../rules.js';

/**
 * Plain terminal report. Colour only when asked (TTY and no NO_COLOR).
 * @param {any} result
 * @param {{color?: boolean, verbose?: boolean}} [opts]
 */
export function renderTerminal(result, opts = {}) {
  const on = opts.color !== false;
  const c = (/** @type {string} */ code, /** @type {string} */ s) => (on ? `\x1b[${code}m${s}\x1b[0m` : s);
  const red = (/** @type {string} */ s) => c('31', s);
  const yellow = (/** @type {string} */ s) => c('33', s);
  const blue = (/** @type {string} */ s) => c('36', s);
  const dim = (/** @type {string} */ s) => c('2', s);
  const bold = (/** @type {string} */ s) => c('1', s);
  const label = { error: red('ERROR'), warning: yellow('WARN '), info: blue('INFO ') };

  const lines = [];
  const s = result.summary;
  const v = verdict(result, result.failOn);
  lines.push(
    `${bold('signalflag')} ${result.version}  ${s.pages} page${s.pages === 1 ? '' : 's'}  ${red(s.error + ' error' + (s.error === 1 ? '' : 's'))}  ${yellow(s.warning + ' warning' + (s.warning === 1 ? '' : 's'))}  ${blue(s.info + ' info')}  ${v === 'fail' ? red(bold('FAIL')) : c('32', bold('PASS'))}`
  );
  lines.push('');

  const byPage = groupByPage(result.findings);
  const pages = result.pages || [];
  const keys = pages.length ? pages.map((/** @type {any} */ p) => p.url) : [...byPage.keys()];
  for (const k of [...byPage.keys()]) if (!keys.includes(k)) keys.push(k);

  for (const key of keys) {
    const page = pages.find((/** @type {any} */ p) => p.url === key);
    const fs = byPage.get(key) || [];
    lines.push(bold(key));
    if (page && !page.error) {
      const tags = [...tagsOnPage(page).values()].map((t) => {
        const ev = [...t.events.entries()].slice(0, 4).map(([e, n]) => (n > 1 ? `${e} x${n}` : e));
        return `${vendorName(t.vendor)} ${t.tagId}${ev.length ? ' (' + ev.join(', ') + ')' : ''}`;
      });
      lines.push(`  ${dim('tags')}     ${tags.length ? tags.join('; ') : 'none'}`);
      if (page.cmp) {
        const flows = page.consent
          ? `, accept ${page.consent.accept?.clicked ? 'clicked' : 'not clicked'}, reject ${page.consent.reject?.clicked ? 'clicked' : 'not clicked'}`
          : '';
        lines.push(`  ${dim('consent')}  ${page.cmp.name}${page.cmp.visible ? '' : ' (banner not shown)'}${flows}`);
      }
      if (page.attribution && !page.attribution.error) {
        const n = page.attribution.hops.length - 1;
        lines.push(`  ${dim('landing')}  ${page.attribution.lost.length ? red('lost ' + page.attribution.lost.join(', ')) : 'UTMs and click IDs kept'}${n ? ` after ${n} redirect${n > 1 ? 's' : ''}` : ', no redirects'}`);
      }
      if (page.simulation?.results?.length) {
        for (const r of page.simulation.results) {
          lines.push(`  ${dim('simulate')} ${r.target.label}: ${r.ok ? (r.conversions?.length ? r.conversions.join(', ') : 'no conversion event') : 'failed'}`);
        }
        const blocked = page.simulation.blocked?.length || 0;
        lines.push(`  ${dim('         ')} ${blocked} outgoing request(s) intercepted, nothing was sent`);
      }
    }
    if (!fs.length) lines.push(`  ${c('32', 'ok')}`);
    for (const f of fs) {
      lines.push(`  ${label[f.severity]} ${dim(f.ruleId.padEnd(34))} ${f.message}`);
      if (opts.verbose) lines.push(`        ${dim(rulesById[f.ruleId]?.why || '')}`);
    }
    lines.push('');
  }
  if (!opts.verbose && result.findings.length) lines.push(dim('Fixes for each rule: add --html report.html, or see docs/rules.md'));
  return lines.join('\n');
}
