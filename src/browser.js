/**
 * Everything that drives Chromium lives here. The checks in src/checks are
 * pure functions over the results this module produces.
 */
import { classifyRequest } from './detectors/index.js';
import { detectors } from './detectors/index.js';
import { cmps, detectCmpInPage, ACCEPT_TEXT, REJECT_TEXT } from './cmp/index.js';
import { TOOL_UA, truncate, hostOf, siteOf } from './util/misc.js';

/**
 * @typedef {import('./detectors/types.js').Hit & {time: number, phase: string, url: string}} TimedHit
 *
 * @typedef {object} CaptureOptions
 * @property {number} waitMs
 * @property {number} timeoutMs
 * @property {string} [userAgent]
 * @property {import('./util/misc.js').RateLimiter} limiter
 * @property {{context?: (ctx: import('playwright').BrowserContext) => Promise<void>|void}} [hooks]
 */

/**
 * Launch Chromium. Uses HTTPS_PROXY / HTTP_PROXY when set, so corporate
 * networks work the same way as for npm.
 * @param {{headed?: boolean}} [opts]
 */
export async function launchBrowser(opts = {}) {
  const { chromium } = await import('playwright');
  const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  /** @type {import('playwright').LaunchOptions} */
  const launch = { headless: !opts.headed };
  if (proxyUrl) {
    const bypass = process.env.NO_PROXY || process.env.no_proxy || '';
    launch.proxy = { server: proxyUrl, bypass: ['localhost', '127.0.0.1', '::1', ...bypass.split(',').map((s) => s.trim()).filter(Boolean)].join(',') };
  }
  try {
    return await chromium.launch(launch);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/Executable doesn't exist|browserType\.launch/.test(msg)) {
      const e = new Error('Chromium is not installed for Playwright. Run: npx playwright install chromium');
      /** @type {any} */ (e).code = 'NO_BROWSER';
      throw e;
    }
    throw err;
  }
}

/**
 * A browser context that records every tracking call it sees, tagged with the
 * current phase.
 * @param {import('playwright').Browser} browser
 * @param {CaptureOptions} opts
 */
export async function openSession(browser, opts) {
  const base = browser.version();
  const ua = opts.userAgent || `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/${base} Safari/537.36 ${TOOL_UA}`;
  const context = await browser.newContext({
    userAgent: ua,
    viewport: { width: 1366, height: 900 },
    ignoreHTTPSErrors: false,
    serviceWorkers: 'block',
  });
  if (opts.hooks?.context) await opts.hooks.context(context);

  const state = {
    phase: 'load',
    t0: Date.now(),
    /** @type {TimedHit[]} */
    hits: [],
    requestCount: 0,
  };

  context.on('request', (req) => {
    state.requestCount++;
    let postData = null;
    try {
      postData = req.postData();
    } catch {
      postData = null;
    }
    const captured = {
      url: req.url(),
      method: req.method(),
      postData,
      resourceType: req.resourceType(),
      time: Date.now() - state.t0,
      phase: state.phase,
    };
    // A redirect hop of a tracking call (cookie sync, 1p redirects) reports
    // the same event again; keep it as an echo so it is not counted twice.
    const redirectHop = Boolean(req.redirectedFrom());
    for (const h of classifyRequest(captured)) {
      const kind = redirectHop && h.kind === 'event' ? 'echo' : h.kind;
      state.hits.push({ ...h, kind, time: captured.time, phase: captured.phase, url: truncate(captured.url, 600) });
    }
  });

  return {
    context,
    state,
    /** @param {string} phase */
    setPhase(phase) {
      state.phase = phase;
    },
    resetClock() {
      state.t0 = Date.now();
    },
    async close() {
      await context.close().catch(() => {});
    },
  };
}

/**
 * Wait for the page to settle: load event, a short network-idle window, then
 * extra time because many pixels fire on a timer.
 * @param {import('playwright').Page} page
 * @param {number} waitMs
 */
export async function settle(page, waitMs) {
  await page.waitForLoadState('networkidle', { timeout: Math.max(1500, Math.min(6000, waitMs * 2)) }).catch(() => {});
  if (waitMs > 0) await page.waitForTimeout(waitMs);
}

/**
 * Collect what we need from the DOM after load.
 * @param {import('playwright').Page} page
 */
async function inspectPage(page) {
  const globals = detectors.map((d) => ({ id: d.id, names: d.globals }));
  return page
    .evaluate(
      ({ globals }) => {
        const safe = (/** @type {any} */ v, depth = 0) => {
          if (v === null || typeof v !== 'object') return typeof v === 'function' ? '[function]' : v;
          if (depth > 3) return '[…]';
          if (v instanceof Element) return '[element]';
          const isArgs = Object.prototype.toString.call(v) === '[object Arguments]';
          if (Array.isArray(v) || isArgs) return Array.from(v).slice(0, 20).map((x) => safe(x, depth + 1));
          /** @type {Record<string, any>} */
          const out = {};
          for (const k of Object.keys(v).slice(0, 40)) {
            try {
              out[k] = safe(v[k], depth + 1);
            } catch {
              out[k] = '[unreadable]';
            }
          }
          return out;
        };
        const w = /** @type {any} */ (window);
        const dl = Array.isArray(w.dataLayer) ? w.dataLayer.slice(0, 200).map((e) => safe(e)) : null;

        /** @type {Record<string, boolean>} */
        const present = {};
        for (const g of globals) present[g.id] = g.names.some((n) => w[n] !== undefined);

        const gtmKeys = w.google_tag_manager ? Object.keys(w.google_tag_manager).filter((k) => /^(GTM|G|AW|GT)-/.test(k)) : [];

        const scripts = Array.from(document.scripts).map((s) => s.src).filter(Boolean).slice(0, 300);

        // Count init calls written into inline scripts.
        /** @type {{vendor: string, id: string}[]} */
        const inlineInits = [];
        for (const s of Array.from(document.scripts)) {
          if (s.src) continue;
          const t = s.textContent || '';
          for (const m of t.matchAll(/fbq\(\s*['"]init['"]\s*,\s*['"]?(\d{6,20})/g)) inlineInits.push({ vendor: 'meta', id: m[1] });
          for (const m of t.matchAll(/gtag\(\s*['"]config['"]\s*,\s*['"]((?:G|AW)-[A-Z0-9-]+)/gi)) {
            inlineInits.push({ vendor: m[1].startsWith('AW-') ? 'google-ads' : 'ga4', id: m[1] });
          }
          for (const m of t.matchAll(/ttq\.load\(\s*['"]([A-Z0-9]+)/gi)) inlineInits.push({ vendor: 'tiktok', id: m[1] });
          if (/googletagmanager\.com\/gtm\.js/.test(t)) {
            for (const m of t.matchAll(/['"](GTM-[A-Z0-9]+)['"]/gi)) inlineInits.push({ vendor: 'gtm', id: m[1].toUpperCase() });
          }
        }

        const visible = (/** @type {Element} */ el) => {
          const r = el.getBoundingClientRect();
          const st = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
        };

        const links = Array.from(document.querySelectorAll('a[href]'))
          .slice(0, 1500)
          .map((a) => ({ href: /** @type {HTMLAnchorElement} */ (a).href, text: (a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80) }))
          .filter((l) => l.href);

        const forms = Array.from(document.forms).map((f, index) => {
          const fields = Array.from(f.elements).filter((e) => e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement);
          const inputs = fields.filter((e) => !(e instanceof HTMLInputElement) || !['hidden', 'submit', 'button', 'reset', 'image'].includes(e.type));
          const isSearch =
            f.getAttribute('role') === 'search' ||
            (inputs.length <= 2 && inputs.some((e) => e instanceof HTMLInputElement && (e.type === 'search' || ['s', 'q', 'search', 'query'].includes(e.name))));
          return {
            index,
            id: f.id || null,
            name: f.getAttribute('name') || null,
            action: f.action || null,
            method: (f.getAttribute('method') || 'get').toLowerCase(),
            fieldCount: inputs.length,
            hasPassword: fields.some((e) => e instanceof HTMLInputElement && e.type === 'password'),
            isSearch,
            visible: visible(f),
          };
        });

        const ctaRe = /\b(book|get started|start|sign ?up|register|enrol|enroll|contact|enquire|inquire|buy|order|shop now|add to cart|checkout|demo|quote|subscribe|join|apply|download|call us|whatsapp|talk to|get in touch)\b/i;
        const ctas = Array.from(document.querySelectorAll('a[href],button,[role="button"],input[type="submit"]'))
          .filter((el) => visible(el))
          .map((el) => ({
            tag: el.tagName.toLowerCase(),
            text: ((el instanceof HTMLInputElement ? el.value : el.textContent) || '').trim().replace(/\s+/g, ' ').slice(0, 60),
            href: el instanceof HTMLAnchorElement ? el.href : null,
          }))
          .filter((c) => c.text && c.text.length <= 40 && ctaRe.test(c.text))
          .slice(0, 15);

        return { dataLayer: dl, globals: present, gtmKeys, scripts, inlineInits, links, forms, ctas, title: document.title };
      },
      { globals }
    )
    .catch((err) => ({
      dataLayer: null,
      globals: {},
      gtmKeys: [],
      scripts: [],
      inlineInits: [],
      links: [],
      forms: [],
      ctas: [],
      title: '',
      inspectError: String(err?.message || err),
    }));
}

/**
 * @param {import('playwright').Page} page
 */
export async function detectCmp(page) {
  return page
    .evaluate(detectCmpInPage, { cmps, acceptSrc: ACCEPT_TEXT.source, rejectSrc: REJECT_TEXT.source })
    .catch(() => null);
}

/**
 * Redirect chain of a navigation response, oldest first.
 * @param {import('playwright').Response|null} response
 */
function redirectChain(response) {
  /** @type {{url: string, status: number|null}[]} */
  const chain = [];
  if (!response) return chain;
  let req = response.request();
  /** @type {import('playwright').Request[]} */
  const reqs = [];
  while (req) {
    reqs.unshift(req);
    const prev = req.redirectedFrom();
    if (!prev) break;
    req = prev;
  }
  for (let i = 0; i < reqs.length; i++) {
    const r = reqs[i];
    chain.push({ url: r.url(), status: i < reqs.length - 1 ? null : response.status() });
  }
  return chain;
}

/**
 * Status codes for redirect hops are not on the Request object; fetch them
 * from each response where available.
 * @param {import('playwright').Response|null} response
 */
async function redirectHops(response) {
  const chain = redirectChain(response);
  if (!response) return chain;
  let req = response.request().redirectedFrom();
  const statuses = [];
  while (req) {
    const res = await req.response().catch(() => null);
    statuses.unshift(res ? res.status() : null);
    req = req.redirectedFrom();
  }
  for (let i = 0; i < statuses.length; i++) chain[i].status = statuses[i];
  return chain;
}

/**
 * Load a page with no interaction and record everything.
 * @param {import('playwright').Browser} browser
 * @param {string} url
 * @param {CaptureOptions} opts
 */
export async function capturePage(browser, url, opts) {
  const session = await openSession(browser, opts);
  const page = await session.context.newPage();
  /** @type {any} */
  const result = { url, finalUrl: url, status: null, redirects: [], error: null, cmp: null, hits: [] };
  try {
    await opts.limiter.wait();
    session.resetClock();
    const response = await page.goto(url, { waitUntil: 'load', timeout: opts.timeoutMs });
    result.status = response ? response.status() : null;
    result.redirects = await redirectHops(response);
    await settle(page, opts.waitMs);
    result.finalUrl = page.url();
    Object.assign(result, await inspectPage(page));
    result.cmp = await detectCmp(page);
  } catch (err) {
    result.error = err instanceof Error ? err.message.split('\n')[0] : String(err);
  }
  result.hits = fillMissingIds(session.state.hits);
  result.requestCount = session.state.requestCount;
  await session.close();
  return result;
}

/**
 * Some endpoints (Clarity collect, LinkedIn library) carry no ID. If the page
 * has exactly one ID for that vendor from another call, use it.
 * @param {TimedHit[]} hits
 */
export function fillMissingIds(hits) {
  /** @type {Record<string, Set<string>>} */
  const ids = {};
  for (const h of hits) {
    if (h.tagId) (ids[h.vendor] ||= new Set()).add(h.tagId);
  }
  return hits.map((h) => {
    if (h.tagId || !ids[h.vendor] || ids[h.vendor].size !== 1) return h;
    return { ...h, tagId: [...ids[h.vendor]][0] };
  });
}

/**
 * Load the page fresh, click the CMP's own accept or reject button, then
 * reload once so tags that only start on the next page view are seen too.
 * @param {import('playwright').Browser} browser
 * @param {string} url
 * @param {'accept'|'reject'} action
 * @param {CaptureOptions} opts
 */
export async function runConsentFlow(browser, url, action, opts) {
  const session = await openSession(browser, opts);
  const page = await session.context.newPage();
  /** @type {any} */
  const out = { action, clicked: false, selector: null, error: null, hits: [], cmp: null };
  try {
    await opts.limiter.wait();
    session.setPhase('pre-' + action);
    session.resetClock();
    await page.goto(url, { waitUntil: 'load', timeout: opts.timeoutMs });
    await settle(page, opts.waitMs);
    const cmp = await detectCmp(page);
    out.cmp = cmp;
    const selector = cmp ? (action === 'accept' ? cmp.acceptSelector : cmp.rejectSelector) : null;
    out.selector = selector;
    let locator = selector ? page.locator(selector).first() : null;
    if (!locator && cmp?.bannerSelector) {
      const re = action === 'accept' ? ACCEPT_TEXT : REJECT_TEXT;
      const scoped = page.locator(cmp.bannerSelector).first();
      const cand = scoped.getByRole('button', { name: re }).or(scoped.getByRole('link', { name: re })).first();
      if ((await cand.count().catch(() => 0)) > 0) locator = cand;
    }
    if (!locator) {
      out.error = `No ${action} button found`;
    } else {
      session.setPhase(action);
      await locator.click({ timeout: 5000 });
      out.clicked = true;
      await settle(page, opts.waitMs);
      session.setPhase(action + '-reload');
      await opts.limiter.wait();
      await page.reload({ waitUntil: 'load', timeout: opts.timeoutMs });
      await settle(page, opts.waitMs);
    }
  } catch (err) {
    out.error = err instanceof Error ? err.message.split('\n')[0] : String(err);
  }
  out.hits = fillMissingIds(session.state.hits).filter((h) => h.phase === action || h.phase === action + '-reload');
  await session.close();
  return out;
}

export const TEST_PARAMS = {
  utm_source: 'signalflag_test',
  utm_medium: 'audit',
  utm_campaign: 'signalflag',
  fbclid: 'SIGNALFLAG_TEST_FBCLID',
  gclid: 'SIGNALFLAG_TEST_GCLID',
  ttclid: 'SIGNALFLAG_TEST_TTCLID',
};

/**
 * Land on the page with test UTMs and click IDs, follow server and client
 * redirects, and report which parameters survived each hop.
 * @param {import('playwright').Browser} browser
 * @param {string} url
 * @param {CaptureOptions & {params?: Record<string, string>}} opts
 */
export async function runAttribution(browser, url, opts) {
  const params = opts.params || TEST_PARAMS;
  const start = new URL(url);
  for (const [k, v] of Object.entries(params)) start.searchParams.set(k, v);
  const session = await openSession(browser, opts);
  const page = await session.context.newPage();
  /** @type {any} */
  const out = { startUrl: start.toString(), hops: [], finalUrl: null, lost: [], cookies: {}, error: null };
  const check = (/** @type {string} */ u) => {
    let sp;
    try {
      sp = new URL(u).searchParams;
    } catch {
      sp = new URLSearchParams();
    }
    const kept = Object.keys(params).filter((k) => sp.get(k) === params[k]);
    return { kept, lost: Object.keys(params).filter((k) => !kept.includes(k)) };
  };
  try {
    await opts.limiter.wait();
    session.setPhase('attribution');
    const response = await page.goto(out.startUrl, { waitUntil: 'load', timeout: opts.timeoutMs });
    const hops = await redirectHops(response);
    await settle(page, opts.waitMs);
    const finalUrl = page.url();
    for (const h of hops) out.hops.push({ ...h, kind: 'server', ...check(h.url) });
    if (finalUrl !== (hops[hops.length - 1] || {}).url) out.hops.push({ url: finalUrl, status: null, kind: 'client', ...check(finalUrl) });
    out.finalUrl = finalUrl;
    out.lost = check(finalUrl).lost;
    const cookies = await session.context.cookies();
    for (const name of ['_fbc', '_fbp', '_gcl_aw', '_gcl_au', '_ttp', 'ttclid']) {
      const c = cookies.find((x) => x.name === name);
      out.cookies[name] = c ? truncate(c.value, 80) : null;
    }
  } catch (err) {
    out.error = err instanceof Error ? err.message.split('\n')[0] : String(err);
  }
  out.hits = session.state.hits;
  await session.close();
  return out;
}

export const TEST_DATA = {
  name: 'Signalflag Test',
  firstName: 'Signalflag',
  lastName: 'Test',
  email: 'signalflag.test@example.com',
  phone: '+15555550100',
  company: 'Signalflag Test',
  message: 'Test submission from signalflag. Please ignore.',
  url: 'https://example.com',
};

/**
 * Fill a form with obvious test data. Runs in the page.
 * @param {HTMLFormElement} form
 * @param {typeof TEST_DATA} data
 */
function fillFormInPage(form, data) {
  const visible = (/** @type {Element} */ el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
  };
  const set = (/** @type {HTMLInputElement|HTMLTextAreaElement} */ el, /** @type {string} */ value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  let filled = 0;
  const radiosDone = new Set();
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) continue;
    if (el.disabled || !visible(el)) continue;
    const key = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('autocomplete') || '')).toLowerCase();
    if (el instanceof HTMLSelectElement) {
      const opt = Array.from(el.options).find((o) => o.value && !o.disabled);
      if (opt) {
        el.value = opt.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        filled++;
      }
      continue;
    }
    if (el instanceof HTMLTextAreaElement) {
      set(el, data.message);
      filled++;
      continue;
    }
    const t = el.type;
    if (['hidden', 'submit', 'button', 'reset', 'image', 'file', 'password'].includes(t)) continue;
    if (t === 'checkbox') {
      if (el.required && !el.checked) el.click();
      continue;
    }
    if (t === 'radio') {
      if (el.required && !radiosDone.has(el.name)) {
        el.click();
        radiosDone.add(el.name);
      }
      continue;
    }
    let v = data.name;
    if (t === 'email' || /e-?mail/.test(key)) v = data.email;
    else if (t === 'tel' || /phone|mobile|tel|whatsapp/.test(key)) v = data.phone;
    else if (t === 'url' || /website|url/.test(key)) v = data.url;
    else if (t === 'number') v = '1';
    else if (t === 'date') v = new Date().toISOString().slice(0, 10);
    else if (/first/.test(key)) v = data.firstName;
    else if (/last|surname/.test(key)) v = data.lastName;
    else if (/company|organi[sz]ation|business/.test(key)) v = data.company;
    else if (/message|comment|enquiry|inquiry/.test(key)) v = data.message;
    set(el, v);
    filled++;
  }
  return filled;
}

/**
 * Exercise forms, WhatsApp and phone links and primary CTAs, and record the
 * tracking calls they trigger. Every outgoing submission, navigation and
 * tracking beacon is intercepted after it is recorded, so nothing reaches
 * the site's backend or the ad platforms.
 *
 * @param {import('playwright').Browser} browser
 * @param {string} url
 * @param {CaptureOptions & {respond: 'abort'|'success', maxTargets: number, targets: any}} opts
 */
export async function runSimulation(browser, url, opts) {
  const session = await openSession(browser, opts);
  const { context } = session;
  const origin = new URL(url).origin;
  let interacting = false;
  /** @type {{url: string, method: string, kind: string, phase: string}[]} */
  const blocked = [];

  await context.route('**/*', async (route) => {
    const req = route.request();
    const reqUrl = req.url();
    let postData = null;
    try {
      postData = req.postData();
    } catch {
      postData = null;
    }
    const captured = { url: reqUrl, method: req.method(), postData, resourceType: req.resourceType(), time: 0, phase: session.state.phase };
    const hits = classifyRequest(captured);
    const isBeacon = hits.some((h) => h.kind === 'event' || h.kind === 'echo');
    if (isBeacon) {
      // Recorded by the request listener; never let a test event reach the
      // ad platform, so it can never count as a conversion.
      blocked.push({ url: truncate(reqUrl, 200), method: req.method(), kind: 'tracking', phase: session.state.phase });
      return route.fulfill({ status: 204, body: '' });
    }
    if (!interacting) return route.fallback();
    const type = req.resourceType();
    const isNav = req.isNavigationRequest();
    if (isNav || req.method() !== 'GET' || type === 'xhr' || type === 'fetch' || type === 'ping' || type === 'websocket' || type === 'eventsource' || type === 'other') {
      blocked.push({ url: truncate(reqUrl, 200), method: req.method(), kind: isNav ? 'navigation' : 'request', phase: session.state.phase });
      if (opts.respond === 'success' && !isNav && req.method() !== 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, status: 'mail_sent', message: 'signalflag simulated response', data: {} }),
        });
      }
      return route.abort('blockedbyclient');
    }
    return route.fallback();
  });

  /** @type {any[]} */
  const results = [];
  const load = async () => {
    interacting = false;
    session.setPhase('simulate-load');
    const page = await context.newPage();
    page.on('popup', (pp) => pp.close().catch(() => {}));
    await opts.limiter.wait();
    session.resetClock();
    await page.goto(url, { waitUntil: 'load', timeout: opts.timeoutMs });
    await settle(page, Math.min(opts.waitMs, 2000));
    return page;
  };

  const dataLayerLen = (/** @type {import('playwright').Page} */ page) =>
    page.evaluate(() => (Array.isArray(/** @type {any} */ (window).dataLayer) ? /** @type {any} */ (window).dataLayer.length : 0)).catch(() => 0);
  const dataLayerSince = (/** @type {import('playwright').Page} */ page, /** @type {number} */ n) =>
    page
      .evaluate((n) => {
        const dl = /** @type {any} */ (window).dataLayer;
        if (!Array.isArray(dl)) return [];
        return dl
          .slice(n)
          .map((e) => (e && typeof e === 'object' && 'event' in e ? String(e.event) : null))
          .filter(Boolean);
      }, n)
      .catch(() => []);

  let count = 0;
  for (const target of opts.targets) {
    if (count >= opts.maxTargets) break;
    count++;
    const phase = 'simulate:' + target.label;
    /** @type {any} */
    const r = { target, phase, ok: false, error: null, filled: 0, dataLayerEvents: [] };
    let page;
    try {
      page = await load();
      const before = await dataLayerLen(page);
      interacting = true;
      session.setPhase(phase);
      if (target.type === 'form') {
        const form = page.locator('form').nth(target.index);
        r.filled = await form.evaluate(fillFormInPage, TEST_DATA);
        const submit = form.locator('button[type="submit"], input[type="submit"], button:not([type])').first();
        if ((await submit.count()) > 0 && (await submit.isVisible().catch(() => false))) {
          await submit.click({ timeout: 5000, noWaitAfter: true });
        } else {
          await form.evaluate((f) => /** @type {HTMLFormElement} */ (f).requestSubmit());
        }
      } else if (target.type === 'link') {
        const link = page.locator(`a[href="${target.href.replace(/"/g, '\\"')}"]`).first();
        await link.click({ timeout: 5000, noWaitAfter: true, modifiers: [] });
      } else if (target.type === 'cta') {
        const loc = page
          .getByRole('link', { name: target.text, exact: true })
          .or(page.getByRole('button', { name: target.text, exact: true }))
          .first();
        await loc.click({ timeout: 5000, noWaitAfter: true });
      }
      await page.waitForTimeout(Math.max(1500, Math.min(opts.waitMs, 4000)));
      r.dataLayerEvents = await dataLayerSince(page, before);
      r.ok = true;
    } catch (err) {
      r.error = err instanceof Error ? err.message.split('\n')[0] : String(err);
    }
    interacting = false;
    if (page) await page.close().catch(() => {});
    r.hits = session.state.hits.filter((h) => h.phase === phase);
    results.push(r);
  }
  await session.close();
  return { origin, results, blocked };
}

/**
 * Pick what to exercise in simulate mode from a load-phase capture.
 * @param {any} page
 */
export function simulationTargets(page) {
  /** @type {any[]} */
  const targets = [];
  for (const f of page.forms || []) {
    if (!f.visible || f.hasPassword || f.isSearch || f.fieldCount === 0) continue;
    targets.push({ type: 'form', index: f.index, label: 'form#' + (f.id || f.name || f.index) });
  }
  const seen = new Set();
  for (const l of page.links || []) {
    const kind = /^(https?:\/\/)?(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(l.href) || /^whatsapp:/i.test(l.href) ? 'whatsapp' : /^tel:/i.test(l.href) ? 'tel' : null;
    if (!kind || seen.has(l.href)) continue;
    seen.add(l.href);
    targets.push({ type: 'link', href: l.href, kind, label: kind + ':' + truncate(l.href.replace(/^(https?:\/\/|tel:)/, ''), 40) });
  }
  const host = hostOf(page.finalUrl || page.url);
  for (const c of page.ctas || []) {
    if (c.href && (/^(tel:|mailto:)/.test(c.href) || seen.has(c.href))) continue;
    if (c.href && hostOf(c.href) && siteOf(hostOf(c.href)) !== siteOf(host) && !/whatsapp|wa\.me/.test(c.href)) continue;
    targets.push({ type: 'cta', text: c.text, href: c.href, label: 'cta:' + c.text });
    if (targets.filter((t) => t.type === 'cta').length >= 3) break;
  }
  return targets;
}
