import { esc, matrixColumns, tagsOnPage, vendorName, VENDOR_COLORS, verdict, groupByPage } from './common.js';
import { rulesById } from '../rules.js';
import { pageKey, hostOf } from '../util/misc.js';
import { parseGcd } from '../util/consent.js';

const LOGO = `<svg viewBox="0 0 64 64" width="30" height="30" aria-hidden="true"><rect x="10" y="6" width="4" height="54" rx="2" fill="currentColor"/><path d="M14 9h38l-9 12 9 12H14z" fill="#d9480f"/><path d="M14 9h38l-9 12H14z" fill="#f2b705"/><circle cx="24" cy="21" r="3.2" fill="#fff"/></svg>`;

/** @param {number} n @param {string} word */
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Set per render: when a run spans several hosts, label pages host + path.
let multiHost = false;
/** @param {string} url */
const label = (url) => (multiHost ? hostOf(url) + pageKey(url) : pageKey(url));
/** @param {string} url */
const shortUrl = (url) => (/^https?:/.test(url) ? label(url) : url);

/**
 * @param {any} f
 */
function findingCard(f) {
  const r = rulesById[f.ruleId];
  const where = (f.pages || [f.page]).filter(Boolean);
  const whereHtml = where.length
    ? `<span class="where" title="${esc(where.join('\n'))}">${esc(where.slice(0, 4).map(shortUrl).join(', '))}${where.length > 4 ? ` +${where.length - 4}` : ''}</span>`
    : '';
  return `<article class="finding sev-${f.severity}">
  <div class="f-head"><span class="pill pill-${f.severity}">${f.severity}</span><code class="rule">${esc(f.ruleId)}</code>${where.length > 1 ? `<span class="count">${where.length} pages</span>` : ''}${whereHtml}</div>
  <p class="msg">${esc(f.message)}</p>
  ${
    r
      ? `<details class="fix"><summary>Why it matters and how to fix</summary>
    <p class="why">${esc(r.why)}</p>
    <div class="fixes"><div><h4>GTM setup</h4><p>${esc(r.fix.gtm)}</p></div><div><h4>Hard-coded install</h4><p>${esc(r.fix.code)}</p></div><div><h4>WordPress and Elementor</h4><p>${esc(r.fix.wordpress)}</p></div></div>
  </details>`
      : ''
  }
</article>`;
}

/**
 * @param {any[]} pages
 * @param {any[]} findings
 * @param {any[]} expect
 */
function matrix(pages, findings, expect) {
  const ok = pages.filter((p) => !p.error);
  const cols = matrixColumns(ok, expect);
  if (!cols.length) return '<p class="muted">No tags found on any page.</p>';
  const dupKeys = new Set(findings.filter((f) => f.ruleId === 'duplicate/pageview').map((f) => f.page + '|' + f.vendor + ':' + f.tagId));
  const missKeys = new Set(findings.filter((f) => f.ruleId === 'presence/missing-tag').map((f) => f.page + '|' + f.vendor + ':' + f.tagId));
  const head = cols
    .map(([, c]) => `<th><span class="dot" style="background:${VENDOR_COLORS[c.vendor] || '#868e96'}"></span>${esc(vendorName(c.vendor))}<br><code>${esc(c.tagId)}</code></th>`)
    .join('');
  const rows = ok
    .map((p) => {
      const tags = tagsOnPage(p);
      const cells = cols
        .map(([k]) => {
          const t = tags.get(k);
          if (!t) {
            return missKeys.has(p.url + '|' + k) ? '<td class="miss"><span class="chip chip-miss">missing</span></td>' : '<td class="empty">&middot;</td>';
          }
          if (!t.events.size) {
            return t.vendor === 'gtm' ? '<td><span class="chip chip-ok">container loaded</span></td>' : '<td><span class="chip chip-lib">loaded, no events</span></td>';
          }
          const chips = [...t.events.entries()]
            .slice(0, 6)
            .map(([e, n]) => {
              const dup = n > 1 && dupKeys.has(p.url + '|' + k) && /page_?view|pageview/i.test(e);
              return `<span class="chip${dup ? ' chip-dup' : ''}">${esc(e)}${n > 1 ? ` &times;${n}` : ''}</span>`;
            })
            .join('');
          return `<td>${chips}</td>`;
        })
        .join('');
      const from = label(p.url);
      const to = label(p.finalUrl || p.url);
      const rowLabel = from === to ? esc(from) : `${esc(from)} <span class="muted">&rarr; ${esc(to)}</span>`;
      return `<tr><th class="rowh" title="${esc(p.url)}">${rowLabel}</th>${cells}</tr>`;
    })
    .join('');
  return `<div class="scroll"><table class="matrix"><thead><tr><th>Page</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

/**
 * @param {any[]} hits
 */
function hitList(hits) {
  const ev = hits.filter((h) => h.kind === 'event');
  if (!ev.length) return '<span class="muted">nothing</span>';
  /** @type {Map<string, number>} */
  const m = new Map();
  for (const h of ev) {
    const k = `${vendorName(h.vendor)} ${h.event}`;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].map(([k, n]) => `<span class="chip">${esc(k)}${n > 1 ? ` &times;${n}` : ''}</span>`).join(' ');
}

/** @param {any[]} pages */
function consentSection(pages) {
  const withCmp = pages.filter((p) => p.cmp);
  if (!withCmp.length) return '<p class="muted">No consent banner detected on the audited pages.</p>';
  return withCmp
    .map((p) => {
      const defaults = p.consentDefaults
        ? Object.entries(p.consentDefaults)
            .map(([k, v]) => `<span class="chip ${v === 'denied' ? 'chip-ok' : v === 'granted' ? 'chip-dup' : ''}">${esc(k)}: ${esc(v)}</span>`)
            .join(' ')
        : '<span class="muted">no Consent Mode signals</span>';
      const flow = (/** @type {any} */ f, /** @type {string} */ name) => {
        if (!f) return '';
        if (!f.clicked) return `<tr><th>After ${name}</th><td><span class="muted">${esc(f.error || 'not clicked')}</span></td></tr>`;
        const now = f.hits.filter((/** @type {any} */ h) => h.phase === name);
        const next = f.hits.filter((/** @type {any} */ h) => h.phase === name + '-reload');
        return `<tr><th>After clicking ${name}</th><td>${hitList(now)}</td></tr><tr><th>Next page view</th><td>${hitList(next)}</td></tr>`;
      };
      return `<div class="card"><h3>${esc(p.cmp.name)} <span class="muted">on ${esc(label(p.url))}</span></h3>
      <table class="kv"><tr><th>Banner</th><td>${p.cmp.visible ? 'shown on first load' : 'script present, banner not shown from this location'}</td></tr>
      <tr><th>Consent Mode default</th><td>${defaults}</td></tr>
      <tr><th>Before any choice</th><td>${hitList(p.hits || [])}</td></tr>
      ${flow(p.consent?.accept, 'accept')}${flow(p.consent?.reject, 'reject')}</table></div>`;
    })
    .join('');
}

/** @param {any[]} pages */
function attributionSection(pages) {
  const list = pages.filter((p) => p.attribution);
  if (!list.length) return '<p class="muted">Not run.</p>';
  return list
    .map((p) => {
      const a = p.attribution;
      if (a.error) return `<div class="card"><p>${esc(label(p.url))}: <span class="muted">${esc(a.error)}</span></p></div>`;
      const hops = a.hops
        .map(
          (/** @type {any} */ h, /** @type {number} */ i) =>
            `<tr><td>${i === 0 ? 'landing' : h.kind === 'client' ? 'client redirect' : 'redirect'}</td><td>${h.status ?? ''}</td><td class="url">${esc(h.url)}</td><td>${h.lost.length ? `<span class="chip chip-dup">lost ${esc(h.lost.join(', '))}</span>` : '<span class="chip chip-ok">all kept</span>'}</td></tr>`
        )
        .join('');
      const cookies = Object.entries(a.cookies || {})
        .map(([k, v]) => `<span class="chip ${v ? 'chip-ok' : ''}">${esc(k)} ${v ? 'set' : 'not set'}</span>`)
        .join(' ');
      return `<div class="card"><h3>${esc(label(p.url))}</h3><div class="scroll"><table class="hops"><thead><tr><th>Step</th><th>Status</th><th>URL</th><th>Test parameters</th></tr></thead><tbody>${hops}</tbody></table></div><p class="cookies">${cookies}</p></div>`;
    })
    .join('');
}

/** @param {any[]} pages */
function simulationSection(pages) {
  const list = pages.filter((p) => p.simulation);
  if (!list.length) return '';
  const body = list
    .map((p) => {
      const s = p.simulation;
      const rows = (s.results || [])
        .map(
          (/** @type {any} */ r) =>
            `<tr><td><code>${esc(r.target.label)}</code></td><td>${r.ok ? hitList((r.hits || []).filter((/** @type {any} */ h) => !h.isPageView)) : `<span class="muted">${esc(r.error)}</span>`}</td><td>${esc((r.dataLayerEvents || []).join(', '))}</td></tr>`
        )
        .join('');
      return `<div class="card"><h3>${esc(label(p.url))}</h3>${s.note ? `<p class="muted">${esc(s.note)}</p>` : `<div class="scroll"><table class="hops"><thead><tr><th>Action</th><th>Events fired</th><th>dataLayer</th></tr></thead><tbody>${rows}</tbody></table></div><p class="muted">${plural((s.blocked || []).length, 'outgoing request')} intercepted. Submissions and test events never left the browser.</p>`}</div>`;
    })
    .join('');
  return `<section><h2>Conversion events (simulated)</h2>${body}</section>`;
}

/** @param {any} p */
function timeline(p) {
  const hits = [
    ...(p.hits || []),
    ...(p.consent?.accept?.hits || []),
    ...(p.consent?.reject?.hits || []),
  ].filter((h) => h.kind !== 'echo');
  if (!hits.length) return '<p class="muted">No tracking calls.</p>';
  const phases = [...new Set(hits.map((h) => h.phase))];
  return phases
    .map((ph) => {
      const hs = hits.filter((h) => h.phase === ph).sort((a, b) => a.time - b.time);
      const max = Math.max(1000, ...hs.map((h) => h.time));
      const rows = hs
        .map((h) => {
          const color = VENDOR_COLORS[h.vendor] || '#868e96';
          const left = ((h.time / max) * 100).toFixed(1);
          const consent = h.consent?.gcs ? ` gcs=${h.consent.gcs}` : '';
          const gcd = h.consent?.gcd ? parseGcd(h.consent.gcd) : null;
          const title = `${h.url}${gcd ? '\nad_storage=' + gcd.ad_storage?.current + ' analytics_storage=' + gcd.analytics_storage?.current : ''}`;
          return `<li title="${esc(title)}"><span class="t">${h.time} ms</span><span class="track"><span class="mark" style="left:${left}%;background:${color}"></span></span><span class="dot" style="background:${color}"></span><span class="v">${esc(vendorName(h.vendor))}</span><code>${esc(h.tagId ?? '')}</code><span class="e">${esc(h.kind === 'event' ? h.event : h.kind)}${h.eventId ? ` <span class="muted">eid ${esc(h.eventId)}</span>` : ''}${esc(consent)}</span></li>`;
        })
        .join('');
      return `<h4 class="phase">${esc(ph === 'load' ? 'Page load, no interaction' : ph)}</h4><ol class="timeline">${rows}</ol>`;
    })
    .join('');
}

/**
 * Single self-contained HTML report.
 * @param {any} result
 * @param {{expect?: any[]}} [opts]
 */
export function renderHtml(result, opts = {}) {
  const s = result.summary;
  const v = verdict(result, result.failOn);
  const pages = result.pages || [];
  const hosts = [...new Set(pages.map((/** @type {any} */ p) => hostOf(p.url)))];
  multiHost = hosts.length > 1;
  const host = hosts.length > 1 ? `${hosts[0]} and ${hosts.length - 1} more site${hosts.length > 2 ? 's' : ''}` : hosts[0] || '';
  const findings = result.findings || [];
  // The same finding on several pages becomes one card listing the pages.
  /** @type {Map<string, any>} */
  const grouped = new Map();
  for (const f of findings) {
    const k = f.severity + '|' + f.ruleId + '|' + f.message;
    if (!grouped.has(k)) grouped.set(k, { ...f, pages: [] });
    if (f.page) grouped.get(k).pages.push(f.page);
  }
  const cards = [...grouped.values()];
  const bySev = (/** @type {string} */ sev) => cards.filter((/** @type {any} */ f) => f.severity === sev);
  const countSev = (/** @type {string} */ sev) => findings.filter((/** @type {any} */ f) => f.severity === sev).length;
  const findingsHtml = findings.length
    ? ['error', 'warning', 'info']
        .filter((sev) => bySev(sev).length)
        .map((sev) => `<h3 class="sevh">${esc(sev === 'info' ? 'Info' : sev === 'error' ? 'Errors' : 'Warnings')} <span class="muted">${countSev(sev)}</span></h3>${bySev(sev).map(findingCard).join('')}`)
        .join('')
    : '<p class="clean">No findings. Every check passed.</p>';
  const tagCount = new Set(pages.flatMap((/** @type {any} */ p) => [...tagsOnPage(p).keys()])).size;
  const timelines = pages
    .filter((/** @type {any} */ p) => !p.error)
    .map((/** @type {any} */ p, /** @type {number} */ i) => `<details class="tl"${i === 0 ? ' open' : ''}><summary>${esc(label(p.url))} <span class="muted">${esc(p.title || '')}</span></summary>${timeline(p)}</details>`)
    .join('');
  const failedPages = pages.filter((/** @type {any} */ p) => p.error);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>signalflag report${host ? ' for ' + esc(host) : ''}</title>
<style>
:root{--bg:#f7f5f0;--paper:#fffdf8;--ink:#1d1f21;--muted:#6b6f76;--line:#e3ded3;--accent:#d9480f;--err:#c92a2a;--errbg:#fdecec;--warn:#a86400;--warnbg:#fff4db;--info:#1864ab;--infobg:#e7f1fb;--ok:#2b8a3e;--okbg:#e6f4ea;--chip:#efebe2}
@media (prefers-color-scheme:dark){:root{--bg:#141517;--paper:#1b1d20;--ink:#e9e7e2;--muted:#9a9ea6;--line:#2c2f34;--chip:#262a2f;--errbg:#3a1d1d;--warnbg:#3a2e14;--infobg:#16283b;--okbg:#17301f;--err:#ff8787;--warn:#ffc078;--info:#74c0fc;--ok:#8ce99a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
code{font:12.5px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.wrap{max-width:1180px;margin:0 auto;padding:28px 20px 60px}
header{display:flex;align-items:center;gap:14px;flex-wrap:wrap;border-bottom:2px solid var(--ink);padding-bottom:16px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;letter-spacing:-.01em}
.site{font-size:15px;color:var(--muted)}.site b{color:var(--ink)}
.verdict{margin-left:auto;font-weight:700;font-size:13px;letter-spacing:.06em;padding:6px 12px;border-radius:4px;border:2px solid currentColor}
.verdict.fail{color:var(--err)}.verdict.pass{color:var(--ok)}
.stats{display:grid;grid-template-columns:repeat(5,1fr);gap:0;margin:20px 0 8px;border:1px solid var(--line);background:var(--paper);border-radius:6px;overflow:hidden}
.stat{padding:14px 16px;border-right:1px solid var(--line)}.stat:last-child{border-right:0}
.stat b{display:block;font-size:26px;line-height:1.1;font-variant-numeric:tabular-nums}.stat span{color:var(--muted);font-size:13px}
.stat.e b{color:var(--err)}.stat.w b{color:var(--warn)}.stat.i b{color:var(--info)}
.meta{color:var(--muted);font-size:13px;margin:0 0 8px}
section{margin-top:34px}h2{font-size:18px;margin:0 0 12px;padding-bottom:6px;border-bottom:1px solid var(--line)}h3{font-size:15px;margin:18px 0 8px}h4{margin:0 0 4px;font-size:13px}
.sevh{margin-top:20px}.muted{color:var(--muted);font-weight:400}
.finding{background:var(--paper);border:1px solid var(--line);border-left:4px solid var(--line);border-radius:6px;padding:12px 14px;margin:8px 0}
.finding.sev-error{border-left-color:var(--err)}.finding.sev-warning{border-left-color:var(--warn)}.finding.sev-info{border-left-color:var(--info)}
.f-head{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.rule{color:var(--muted)}.count{font-size:12px;color:var(--muted);background:var(--chip);border-radius:3px;padding:1px 7px}.where{margin-left:auto;color:var(--muted);font-size:13px;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.msg{margin:6px 0 0}
.pill{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;padding:2px 8px;border-radius:3px}
.pill-error{background:var(--errbg);color:var(--err)}.pill-warning{background:var(--warnbg);color:var(--warn)}.pill-info{background:var(--infobg);color:var(--info)}
details.fix{margin-top:8px}details.fix summary{cursor:pointer;color:var(--accent);font-size:13px;font-weight:600}
.why{margin:8px 0;color:var(--ink)}.fixes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.fixes>div{background:var(--bg);border-radius:4px;padding:10px 12px;font-size:13.5px}.fixes p{margin:0}
.scroll{overflow-x:auto;border:1px solid var(--line);border-radius:6px;background:var(--paper)}
table{border-collapse:collapse;width:100%;font-size:13.5px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
thead th{font-size:12.5px;background:var(--bg);font-weight:600;white-space:nowrap}tbody tr:last-child>*{border-bottom:0}
.matrix td{min-width:120px}.rowh{font-weight:500;white-space:nowrap;max-width:280px;overflow:hidden;text-overflow:ellipsis}
.empty{color:var(--muted);text-align:center}
.chip{display:inline-block;background:var(--chip);border-radius:3px;padding:1px 7px;margin:1px 3px 1px 0;font-size:12.5px;white-space:nowrap}
.chip-dup{background:var(--errbg);color:var(--err);font-weight:600}.chip-miss{background:var(--errbg);color:var(--err);font-weight:600}.chip-ok{background:var(--okbg);color:var(--ok)}.chip-lib{background:var(--warnbg);color:var(--warn)}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;vertical-align:baseline}
.card{background:var(--paper);border:1px solid var(--line);border-radius:6px;padding:12px 14px;margin:10px 0}.card h3{margin:0 0 8px}
.kv th{width:190px;color:var(--muted);font-weight:500}.hops .url{word-break:break-all;font-size:12.5px}.cookies{margin:10px 0 0}
details.tl{background:var(--paper);border:1px solid var(--line);border-radius:6px;margin:8px 0;padding:10px 14px}details.tl summary{cursor:pointer;font-weight:600}
.phase{margin:14px 0 6px;color:var(--muted);font-weight:600}
.timeline{list-style:none;margin:0;padding:0}.timeline li{display:grid;grid-template-columns:70px minmax(80px,1fr) 14px 150px 150px 2fr;align-items:center;gap:8px;padding:4px 0;border-bottom:1px dashed var(--line);font-size:13px}
.timeline .t{color:var(--muted);font-variant-numeric:tabular-nums;text-align:right}.track{position:relative;height:6px;background:var(--chip);border-radius:3px}.mark{position:absolute;top:-2px;width:10px;height:10px;border-radius:50%;margin-left:-5px}
.timeline .dot{margin:0}.timeline code{color:var(--muted);overflow:hidden;text-overflow:ellipsis}
.clean{background:var(--okbg);color:var(--ok);padding:12px 14px;border-radius:6px;font-weight:600}
footer{margin-top:44px;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:13px}
@media (max-width:760px){.stats{grid-template-columns:repeat(2,1fr)}.fixes{grid-template-columns:1fr}.timeline li{grid-template-columns:60px 1fr 12px 1fr}.timeline li code,.track{display:none}.where{max-width:100%;margin-left:0}}
</style>
</head>
<body><div class="wrap">
<header><div class="brand">${LOGO}<span>signalflag</span></div><div class="site">Tracking audit for <b>${esc(host)}</b></div><div class="verdict ${v}">${v === 'fail' ? 'FAIL' : 'PASS'}</div></header>
<div class="stats"><div class="stat"><b>${s.pages}</b><span>pages</span></div><div class="stat"><b>${tagCount}</b><span>tags found</span></div><div class="stat e"><b>${s.error}</b><span>errors</span></div><div class="stat w"><b>${s.warning}</b><span>warnings</span></div><div class="stat i"><b>${s.info}</b><span>info</span></div></div>
<p class="meta">${esc(new Date(result.finishedAt).toUTCString())}. Fails on ${esc(result.failOn)}.${result.simulated ? ' Conversion simulation was on; all submissions and test events were intercepted.' : ''}</p>
${failedPages.length ? `<p class="meta">Could not load: ${failedPages.map((/** @type {any} */ p) => esc(p.url)).join(', ')}</p>` : ''}
<section><h2>Findings</h2>${findingsHtml}</section>
<section><h2>Tags by page</h2>${matrix(pages, findings, opts.expect || [])}</section>
<section><h2>Consent</h2>${consentSection(pages)}</section>
<section><h2>Landing redirects and click IDs</h2>${attributionSection(pages)}</section>
${simulationSection(pages)}
<section><h2>Tracking timeline</h2>${timelines || '<p class="muted">No pages loaded.</p>'}</section>
<footer>Generated by signalflag ${esc(result.version)}. signalflag sees what the browser sends. The server side of the Meta Conversions API cannot be seen from a browser; signalflag checks the browser half (event_id present for deduplication).</footer>
</div></body></html>
`;
}

export { groupByPage };
