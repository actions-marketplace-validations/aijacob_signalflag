/**
 * Consent management platforms signalflag knows how to find, and the
 * platform's own accept and reject buttons. signalflag only clicks these
 * buttons the way a visitor would. It never edits consent cookies, calls a
 * CMP's API, or removes a banner.
 *
 * @typedef {object} CmpDefinition
 * @property {string} id
 * @property {string} name
 * @property {string[]} banner   selectors for the banner container
 * @property {string[]} globals  window properties set by the CMP script
 * @property {string[]} accept   selectors for "accept all"
 * @property {string[]} reject   selectors for "reject all" / "necessary only"
 */

/** @type {CmpDefinition[]} */
export const cmps = [
  {
    id: 'cookiebot',
    name: 'Cookiebot',
    banner: ['#CybotCookiebotDialog'],
    globals: ['Cookiebot', 'CookieConsent'],
    accept: [
      '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
      '#CybotCookiebotDialogBodyButtonAccept',
      '#CybotCookiebotDialogBodyLevelButtonAccept',
    ],
    reject: ['#CybotCookiebotDialogBodyButtonDecline'],
  },
  {
    id: 'onetrust',
    name: 'OneTrust',
    banner: ['#onetrust-banner-sdk', '#onetrust-consent-sdk'],
    globals: ['OneTrust', 'OptanonWrapper'],
    accept: ['#onetrust-accept-btn-handler', '#accept-recommended-btn-handler'],
    reject: ['#onetrust-reject-all-handler', '.ot-pc-refuse-all-handler'],
  },
  {
    id: 'cookieyes',
    name: 'CookieYes',
    banner: ['.cky-consent-container', '#cookie-law-info-bar'],
    globals: ['getCkyConsent', 'CLI'],
    accept: ['.cky-btn-accept', '#cookie_action_close_header', '#wt-cli-accept-all-btn'],
    reject: ['.cky-btn-reject', '#cookie_action_close_header_reject', '#wt-cli-reject-btn'],
  },
  {
    id: 'complianz',
    name: 'Complianz',
    banner: ['#cmplz-cookiebanner-container', '.cmplz-cookiebanner'],
    globals: ['complianz', 'cmplz_set_cookie'],
    accept: ['.cmplz-accept', '.cmplz-btn.cmplz-accept'],
    reject: ['.cmplz-deny', '.cmplz-btn.cmplz-deny'],
  },
  {
    id: 'termly',
    name: 'Termly',
    banner: ['#termly-code-snippet-support', '[data-tid="banner-container"]', '.t-consentPrompt'],
    globals: ['Termly'],
    accept: ['[data-tid="banner-accept"]', '.t-acceptAllButton'],
    reject: ['[data-tid="banner-decline"]', '.t-declineButton'],
  },
];

export const ACCEPT_TEXT = /^\s*(accept|allow|agree|i agree|ok|okay|got it|yes|continue|accept all|allow all|accept cookies|allow cookies|accept & close|accept and close)\b/i;
export const REJECT_TEXT = /(reject|decline|deny|refuse|necessary only|only necessary|essential only|only essential|disagree|no,? thanks)/i;

/**
 * Runs inside the page. Returns which CMP is present, whether its banner is
 * visible, and the selectors to click. Must stay self-contained.
 * @param {{cmps: CmpDefinition[], acceptSrc: string, rejectSrc: string}} arg
 */
export function detectCmpInPage(arg) {
  const visible = (/** @type {Element|null} */ el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
  };
  const first = (/** @type {string[]} */ sels) => sels.find((s) => visible(document.querySelector(s))) || null;
  const anyOf = (/** @type {string[]} */ sels) => sels.find((s) => document.querySelector(s)) || null;

  for (const c of arg.cmps) {
    const bannerSel = anyOf(c.banner);
    const hasGlobal = c.globals.some((g) => /** @type {any} */ (window)[g] !== undefined);
    if (bannerSel || hasGlobal) {
      return {
        id: c.id,
        name: c.name,
        bannerSelector: bannerSel,
        visible: bannerSel ? visible(document.querySelector(bannerSel)) : false,
        acceptSelector: first(c.accept),
        rejectSelector: first(c.reject),
        generic: false,
      };
    }
  }

  // Generic heuristic: a visible element that looks like a cookie banner and
  // contains an accept-style button.
  const acceptRe = new RegExp(arg.acceptSrc, 'i');
  const rejectRe = new RegExp(arg.rejectSrc, 'i');
  const candidates = Array.from(
    document.querySelectorAll('[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="gdpr" i],[class*="gdpr" i],[aria-label*="cookie" i],[aria-label*="consent" i]')
  ).filter((el) => visible(el) && el.querySelector('button,a,[role="button"],input[type="button"],input[type="submit"]'));
  // Prefer the outermost candidate.
  const banner = candidates.find((el) => !candidates.some((o) => o !== el && o.contains(el)));
  if (!banner) return null;
  const buttons = Array.from(banner.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"]')).filter(visible);
  const label = (/** @type {Element} */ b) => ((b instanceof HTMLInputElement ? b.value : b.textContent) || '').trim();
  const cssPath = (/** @type {Element} */ el) => {
    if (el.id) return '#' + CSS.escape(el.id);
    const parts = [];
    /** @type {Element|null} */
    let cur = el;
    while (cur && cur !== document.body && parts.length < 6) {
      if (cur.id) {
        parts.unshift('#' + CSS.escape(cur.id));
        break;
      }
      const parent = cur.parentElement;
      if (!parent) break;
      const idx = Array.from(parent.children).indexOf(cur) + 1;
      parts.unshift(cur.tagName.toLowerCase() + ':nth-child(' + idx + ')');
      cur = parent;
    }
    return parts.join(' > ');
  };
  const acc = buttons.find((b) => acceptRe.test(label(b)));
  const rej = buttons.find((b) => rejectRe.test(label(b)));
  if (!acc && !rej) return null;
  return {
    id: 'generic',
    name: 'Cookie banner (generic match)',
    bannerSelector: cssPath(banner),
    visible: true,
    acceptSelector: acc ? cssPath(acc) : null,
    rejectSelector: rej ? cssPath(rej) : null,
    generic: true,
  };
}
