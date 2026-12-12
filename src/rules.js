/**
 * Every rule signalflag can report. docs/rules.md is generated from this
 * file (node scripts/gen-rules-doc.js), so keep the text plain.
 *
 * @typedef {'error'|'warning'|'info'} Severity
 * @typedef {object} Rule
 * @property {string} id
 * @property {Severity} severity
 * @property {string} title     one-line summary
 * @property {string} why       why it matters
 * @property {{gtm: string, code: string, wordpress: string}} fix
 */

/** @type {Rule[]} */
export const rules = [
  // Page loading
  {
    id: 'page/load-failed',
    severity: 'error',
    title: 'The page did not load',
    why: 'If the page cannot load, no tag on it can fire and nothing else can be checked.',
    fix: {
      gtm: 'Not a tag problem. Check the URL, DNS, TLS and that the site is reachable from where signalflag runs.',
      code: 'Check the URL and server logs. For preview deployments, make sure the URL is public or pass the right auth.',
      wordpress: 'Check maintenance mode, security plugins that block headless browsers, and hosting firewall rules.',
    },
  },
  {
    id: 'page/http-error',
    severity: 'error',
    title: 'The page returned an HTTP error status',
    why: 'Ads that land on an error page waste the click, and the landing page view is often not recorded.',
    fix: {
      gtm: 'Not a tag problem. Fix the page or update the ad and sitemap URLs that point to it.',
      code: 'Fix the route or add a redirect to the right page, keeping the query string.',
      wordpress: 'Check the permalink, the page status (draft or private) and any redirect plugin rules.',
    },
  },

  // 1. Presence
  {
    id: 'presence/missing-tag',
    severity: 'error',
    title: 'An expected tag did not fire',
    why: 'Ad platforms optimise on the events they receive. A missing pixel means lost conversions, broken audiences and wasted spend.',
    fix: {
      gtm: 'Open the container, check the tag has a trigger that covers this page (for example All Pages or Initialization), and that the container is published, not only saved in a workspace.',
      code: 'Add the vendor base snippet to the shared layout or head template so it loads on every page, and confirm the ID matches the one in the config.',
      wordpress: 'Check the header scripts plugin or theme setting holds the snippet, that it is not limited to some page types, and that a caching or optimisation plugin is not stripping or delaying it. In Elementor, use Custom Code set to the whole site, not a single template.',
    },
  },
  {
    id: 'presence/library-no-hits',
    severity: 'warning',
    title: 'A tracking library loaded but sent no events',
    why: 'The script is on the page but nothing reaches the platform, usually because the init call is missing, the ID is wrong, or a consent gate never opens.',
    fix: {
      gtm: 'Use Preview mode and check the tag actually fires, not only the library tag. Check blocking triggers and consent settings on the tag.',
      code: 'Make sure the init call (for example fbq init or gtag config) runs after the library and with the right ID.',
      wordpress: 'If a plugin adds the pixel, check its settings page for the ID. If a script optimiser delays JavaScript, exclude the pixel from it.',
    },
  },
  {
    id: 'presence/no-tracking',
    severity: 'info',
    title: 'No tracking calls on this page',
    why: 'Fine for pages you do not track. If this page should be tracked, nothing here reaches any platform.',
    fix: {
      gtm: 'Check the container snippet is on this page template.',
      code: 'Check the page uses the layout that holds the tracking snippets.',
      wordpress: 'Check the page uses the theme header (some landing page templates skip it).',
    },
  },

  // 2. Duplicates
  {
    id: 'duplicate/pageview',
    severity: 'error',
    title: 'Page view fired more than once in one load',
    why: 'Double page views inflate traffic, halve real conversion rates, and break frequency and audience rules in ad platforms.',
    fix: {
      gtm: 'Look for two tags for the same ID (for example a Google tag plus a GA4 config tag, or a hard-coded snippet plus a GTM tag). Keep one.',
      code: 'Search the codebase for the ID. Remove the second snippet or the second config call. For single-page apps, send one page view per route change.',
      wordpress: 'Common cause: a plugin (Site Kit, PixelYourSite, Facebook for WooCommerce) plus a manual snippet. Turn one off. In Elementor, check Custom Code and the theme header for a second copy.',
    },
  },
  {
    id: 'duplicate/init',
    severity: 'warning',
    title: 'The same tag ID is installed more than once',
    why: 'Two installs of one ID usually send every event twice, or fight over cookies and settings.',
    fix: {
      gtm: 'Remove the hard-coded copy if GTM already loads the tag, or the GTM tag if the site hard-codes it.',
      code: 'Search templates for the ID and keep one install.',
      wordpress: 'Check plugins, theme options and Elementor Custom Code for a second copy of the snippet.',
    },
  },
  {
    id: 'duplicate/multiple-ids',
    severity: 'warning',
    title: 'More than one ID for the same platform',
    why: 'A leftover pixel from an old agency or a test account splits data and can send your customers into someone else\'s audiences.',
    fix: {
      gtm: 'List all tags for the platform and remove IDs you do not own. Add expected IDs to signalflag.config.json if several are intentional.',
      code: 'Remove snippets for IDs you do not own. Add intentional ones to the expect list in signalflag.config.json.',
      wordpress: 'Check every plugin that can add pixels, plus theme options. Remove the unknown ID.',
    },
  },
  {
    id: 'duplicate/conversion',
    severity: 'error',
    title: 'A conversion fired more than once for one action',
    why: 'Double-counted leads or purchases inflate results, mislead bidding and overstate return on ad spend.',
    fix: {
      gtm: 'Check for two triggers on the same action (for example a click trigger and a form submit trigger). Use one, or add a once-per-page firing option.',
      code: 'Fire the event once, on success. Remove duplicate listeners and guard with a flag.',
      wordpress: 'Form plugins and pixel plugins can both send Lead. Keep one source. In Elementor forms, check both the form action and any GTM listener.',
    },
  },

  // 3. Consent
  {
    id: 'consent/no-cmp',
    severity: 'warning',
    title: 'Tracking runs but no consent banner was found',
    why: 'In regions with consent laws (EU, UK and others) tags must wait for consent. signalflag found tracking but no banner it recognises, so consent could not be checked.',
    fix: {
      gtm: 'If you need consent, add a CMP with a GTM template and turn on Consent Mode v2. If you do not, set this rule to off in the config.',
      code: 'Add a CMP and gate tags on its consent state. If the site does not need consent, turn this rule off.',
      wordpress: 'Install a CMP plugin (for example Complianz, CookieYes or Cookiebot) and enable its Consent Mode integration. Or turn this rule off.',
    },
  },
  {
    id: 'consent/ads-before-consent',
    severity: 'error',
    title: 'An advertising pixel fired before consent',
    why: 'Ad pixels that fire before the visitor accepts break consent law where it applies, and are what regulators fine for.',
    fix: {
      gtm: 'Add consent checks to the tag (Additional consent: ad_storage) or a trigger that waits for the CMP accept event.',
      code: 'Load the pixel only after the CMP reports marketing consent, or call the vendor consent API (for example fbq consent revoke, then grant).',
      wordpress: 'Turn on the CMP plugin\'s script blocking for marketing scripts, and make sure the pixel plugin respects it.',
    },
  },
  {
    id: 'consent/analytics-before-consent',
    severity: 'warning',
    title: 'An analytics tag fired before consent',
    why: 'Session recording and analytics tools also set cookies and usually need consent where consent rules apply.',
    fix: {
      gtm: 'Require analytics_storage consent on the tag.',
      code: 'Load the analytics script after the CMP reports statistics consent.',
      wordpress: 'Mark the script as statistics in the CMP plugin so it is blocked until consent.',
    },
  },
  {
    id: 'consent/cookieless-ping',
    severity: 'info',
    title: 'Google tag sent cookieless pings while consent was denied',
    why: 'This is how Consent Mode v2 advanced mode is meant to work: no cookies, modelled conversions later. Listed so you know it is happening.',
    fix: {
      gtm: 'No change needed if you use advanced mode on purpose. For basic mode, block the Google tag until consent.',
      code: 'No change needed if intended.',
      wordpress: 'No change needed if intended.',
    },
  },
  {
    id: 'consent/mode-missing',
    severity: 'warning',
    title: 'Google tags fire without Consent Mode signals',
    why: 'Google needs Consent Mode v2 (ad_user_data, ad_personalization) for EEA traffic. Without it, remarketing and conversion modelling are limited.',
    fix: {
      gtm: 'Use a CMP template that sets a consent default, or add a Consent Initialization tag that calls gtag consent default before other tags.',
      code: 'Call gtag("consent", "default", {...}) before the Google tag loads, and gtag("consent", "update", {...}) from the CMP callback.',
      wordpress: 'Enable Google Consent Mode v2 in the CMP plugin settings.',
    },
  },
  {
    id: 'consent/mode-default-granted',
    severity: 'error',
    title: 'Consent Mode defaults to granted before the visitor chose',
    why: 'A granted default tells Google the visitor agreed when they did not. It defeats the banner.',
    fix: {
      gtm: 'Set the consent default to denied for ad_storage, analytics_storage, ad_user_data and ad_personalization in the region where consent applies.',
      code: 'Change the gtag consent default call to denied and let the CMP send the update.',
      wordpress: 'In the CMP plugin, set the default consent state to denied for the regions that need it.',
    },
  },
  {
    id: 'consent/reject-ignored',
    severity: 'error',
    title: 'Tags still fire after the visitor rejected',
    why: 'Ignoring a rejection is the clearest consent violation, and the platform still receives data you are not allowed to send.',
    fix: {
      gtm: 'Make the tag require consent, and check the CMP pushes the update event that GTM listens to.',
      code: 'Gate the pixel on the CMP state, and stop it when consent is withdrawn.',
      wordpress: 'Check the pixel plugin is not whitelisted in the CMP plugin, and that page caching is not serving a version with the pixel unblocked.',
    },
  },
  {
    id: 'consent/accept-no-tags',
    severity: 'error',
    title: 'Nothing fires even after the visitor accepted',
    why: 'If tags stay blocked after accept, you lose all data from visitors who said yes, and campaigns run blind.',
    fix: {
      gtm: 'Check the consent update reaches GTM (look for a consent update or a CMP event in Preview) and that tags use the right consent type.',
      code: 'Make sure the CMP callback loads or unblocks the scripts after accept.',
      wordpress: 'Check the CMP plugin category for each script. A script marked as the wrong category stays blocked.',
    },
  },
  {
    id: 'consent/button-missing',
    severity: 'warning',
    title: 'Could not find the banner\'s accept or reject button',
    why: 'signalflag only clicks the CMP\'s own buttons. Without them it cannot check that accept and reject work. A missing reject option can also be a compliance problem.',
    fix: {
      gtm: 'Not a GTM problem. Check the banner offers both accept and reject at the first layer.',
      code: 'Give the buttons clear labels ("Accept all", "Reject all") so visitors and tools can find them.',
      wordpress: 'Enable the reject button in the CMP plugin\'s banner settings.',
    },
  },

  // 4. Attribution
  {
    id: 'attribution/params-stripped',
    severity: 'error',
    title: 'A redirect removed UTM or click ID parameters',
    why: 'If fbclid, gclid or ttclid is lost on the landing redirect, the ad platform cannot match the conversion to the click, and UTMs show the visit as direct.',
    fix: {
      gtm: 'Not fixable in GTM. Fix the redirect.',
      code: 'Make redirects keep the query string (for example http to https, trailing slash, or language redirects). In Nginx use $is_args$args, in Next.js keep searchParams.',
      wordpress: 'Check redirect plugins (Redirection, Rank Math, Yoast) and the hosting redirect for http, www and trailing slash; enable "pass query string" options.',
    },
  },
  {
    id: 'attribution/internal-utm',
    severity: 'warning',
    title: 'An internal link carries UTM parameters',
    why: 'UTMs on internal links start a new session and overwrite the real source, so paid traffic gets credited to your own banner.',
    fix: {
      gtm: 'Remove UTMs from internal links. Track internal promotions with an event instead.',
      code: 'Strip utm_ parameters from links to your own domain.',
      wordpress: 'Edit the menu item, button or Elementor widget link and remove the utm_ part.',
    },
  },
  {
    id: 'attribution/fbc-missing',
    severity: 'warning',
    title: 'Landing with fbclid did not set the _fbc cookie',
    why: 'Meta uses _fbc to tie later events to the ad click. Without it match quality drops and conversions go unattributed.',
    fix: {
      gtm: 'Make sure the Meta pixel base code runs on the landing page before any redirect, with first-party cookies enabled.',
      code: 'Load the pixel on landing pages, and do not disable first-party cookies in fbq set.',
      wordpress: 'Check the pixel plugin runs on landing page templates and that a cache plugin is not delaying it.',
    },
  },
  {
    id: 'attribution/gclid-not-stored',
    severity: 'warning',
    title: 'Landing with gclid did not set the _gcl_aw cookie',
    why: 'Google Ads conversions need the click ID stored. Without the conversion linker, conversions on later pages are lost.',
    fix: {
      gtm: 'Add a Conversion Linker tag on All Pages.',
      code: 'Make sure the Google tag for the Ads account loads on landing pages.',
      wordpress: 'In Site Kit or your Google tag plugin, make sure Google Ads is linked and loads site-wide.',
    },
  },

  // 5. UTM hygiene
  {
    id: 'utm/invalid-url',
    severity: 'error',
    title: 'Campaign URL cannot be parsed',
    why: 'A broken ad URL sends clicks to an error page or loses every parameter.',
    fix: { gtm: 'Fix the URL in the ad.', code: 'Fix the URL in the campaign sheet.', wordpress: 'Fix the URL in the campaign sheet.' },
  },
  {
    id: 'utm/missing-source',
    severity: 'error',
    title: 'utm_source is missing',
    why: 'Without a source, analytics cannot tell where the visit came from.',
    fix: { gtm: 'Add utm_source to the ad URL.', code: 'Add utm_source to the campaign URL builder.', wordpress: 'Add utm_source to the link.' },
  },
  {
    id: 'utm/missing-medium',
    severity: 'error',
    title: 'utm_medium is missing',
    why: 'GA4 channel grouping needs a medium. Without it paid traffic lands in Unassigned.',
    fix: { gtm: 'Add utm_medium (for example paid_social or cpc).', code: 'Add utm_medium to the URL builder.', wordpress: 'Add utm_medium to the link.' },
  },
  {
    id: 'utm/missing-campaign',
    severity: 'warning',
    title: 'utm_campaign is missing',
    why: 'Without a campaign name you cannot compare campaigns in analytics.',
    fix: { gtm: 'Add utm_campaign.', code: 'Add utm_campaign.', wordpress: 'Add utm_campaign.' },
  },
  {
    id: 'utm/uppercase',
    severity: 'warning',
    title: 'UTM value uses capital letters',
    why: 'GA4 treats "Facebook" and "facebook" as two sources, which splits reports.',
    fix: { gtm: 'Use lowercase UTM values.', code: 'Lowercase UTM values in the URL builder.', wordpress: 'Use lowercase UTM values.' },
  },
  {
    id: 'utm/whitespace',
    severity: 'error',
    title: 'UTM value contains spaces',
    why: 'Spaces get encoded differently by each platform and break grouping and filters.',
    fix: { gtm: 'Replace spaces with underscores or hyphens.', code: 'Replace spaces in the URL builder.', wordpress: 'Replace spaces with underscores or hyphens.' },
  },
  {
    id: 'utm/naming-drift',
    severity: 'warning',
    title: 'The same source or medium is written in different ways',
    why: '"fb", "facebook" and "Facebook" across campaigns split one channel into three rows.',
    fix: { gtm: 'Pick one spelling per source and medium and keep a naming sheet.', code: 'Validate UTM values against an allowed list.', wordpress: 'Pick one spelling per source and medium.' },
  },
  {
    id: 'utm/duplicate-param',
    severity: 'warning',
    title: 'A UTM parameter appears twice',
    why: 'Tools disagree on which copy wins, so reports become unpredictable.',
    fix: { gtm: 'Remove the duplicate parameter.', code: 'Build URLs with URLSearchParams set, not append.', wordpress: 'Remove the duplicate parameter.' },
  },
  {
    id: 'utm/click-id',
    severity: 'warning',
    title: 'Campaign URL contains a click ID',
    why: 'fbclid, gclid and ttclid belong to one click. Hard-coding one attributes every visit to that old click.',
    fix: { gtm: 'Remove the click ID from the ad URL. Platforms add it automatically.', code: 'Strip click IDs from saved campaign URLs.', wordpress: 'Remove the click ID from the link.' },
  },

  // 6. Conversions (simulate)
  {
    id: 'conversion/no-event-on-submit',
    severity: 'warning',
    title: 'Submitting the form fired no conversion event',
    why: 'If a lead form sends no Lead or generate_lead event, lead campaigns optimise blind. Note: events that fire only after a successful server response are not seen when submissions are aborted; try simulate.respond "success".',
    fix: {
      gtm: 'Add a Form Submission trigger, or better, push a dataLayer event from the form success handler and use a Custom Event trigger for the Lead and generate_lead tags.',
      code: 'Call fbq("track", "Lead") and gtag("event", "generate_lead") in the form success handler.',
      wordpress: 'Elementor Pro: add a GTM dataLayer push or the pixel event in the form Actions After Submit. Contact Form 7: listen for wpcf7mailsent. WPForms and Gravity Forms: use their confirmation hooks.',
    },
  },
  {
    id: 'conversion/no-event-on-click',
    severity: 'warning',
    title: 'Clicking a WhatsApp or phone link fired no event',
    why: 'For lead campaigns, WhatsApp and call clicks are often the main conversion. If they are not tracked, ads cannot optimise on them.',
    fix: {
      gtm: 'Add a Click URL trigger matching wa.me, api.whatsapp.com or tel: and fire Contact (Meta) and a GA4 event such as whatsapp_click.',
      code: 'Add a click listener that calls fbq("track", "Contact") and gtag("event", ...).',
      wordpress: 'Most WhatsApp button plugins have a tracking option. In Elementor, add a CSS class to the button and target it with a GTM click trigger.',
    },
  },
  {
    id: 'conversion/simulate-failed',
    severity: 'warning',
    title: 'Could not exercise this form or link',
    why: 'signalflag could not click or fill the element, so its events are unknown.',
    fix: {
      gtm: 'Check manually in GTM Preview.',
      code: 'Check the element is visible and not inside an iframe.',
      wordpress: 'Forms inside iframes (embedded HubSpot, Typeform) are not exercised. Check them in the vendor tool.',
    },
  },

  // 7. Event quality
  {
    id: 'quality/pii-in-url',
    severity: 'error',
    title: 'Personal data (email or phone) in a URL',
    why: 'URLs are sent to every tag as page location. Meta and Google forbid sending personal data this way and can restrict the account.',
    fix: {
      gtm: 'Redact the parameter with a custom variable for page_location, and fix the form so it does not use GET.',
      code: 'Submit forms with POST and redirect to a thank-you URL without the fields.',
      wordpress: 'Change the form method to POST, or set the form plugin\'s redirect to a clean thank-you page.',
    },
  },
  {
    id: 'quality/pii-in-event',
    severity: 'error',
    title: 'Unhashed personal data in an event parameter',
    why: 'Plain emails and phone numbers in event parameters break platform terms. Meta advanced matching must be hashed.',
    fix: {
      gtm: 'Remove the parameter, or use the platform\'s user-provided data feature that hashes before sending.',
      code: 'Hash with SHA-256 after trimming and lowercasing, or let the pixel hash via advanced matching.',
      wordpress: 'Turn off "send form fields" options in pixel plugins, or switch them to hashed advanced matching.',
    },
  },
  {
    id: 'quality/missing-value-currency',
    severity: 'error',
    title: 'A value event has no value or currency',
    why: 'Without value and currency, ROAS reporting and value-based bidding do not work.',
    fix: {
      gtm: 'Map value and currency from the dataLayer ecommerce object into the tag.',
      code: 'Send value as a number and currency as a three-letter code, for example {value: 99.0, currency: "AED"}.',
      wordpress: 'In WooCommerce pixel plugins, check the purchase event setting includes value. In custom Elementor code, add value and currency.',
    },
  },
  {
    id: 'quality/missing-event-id',
    severity: 'info',
    title: 'Meta event has no event_id',
    why: 'If you also send events through the Conversions API, Meta needs the same event_id from browser and server to deduplicate. Without it, events count twice. Set meta.capi to true in the config to make this an error.',
    fix: {
      gtm: 'Generate an event ID variable, pass it as eventID in the pixel tag and as event_id in the server event.',
      code: 'Call fbq("track", "Lead", {...}, {eventID: id}) and send the same id as event_id to CAPI.',
      wordpress: 'Use a plugin that sends browser and server events together (it sets event_id for you), not two separate plugins.',
    },
  },
  {
    id: 'quality/meta-event-case',
    severity: 'warning',
    title: 'Meta standard event name has the wrong case',
    why: 'Meta event names are case-sensitive. "lead" is a custom event, not Lead, so it does not count for lead optimisation.',
    fix: {
      gtm: 'Use the exact standard name in the tag (Lead, Purchase, CompleteRegistration, Contact).',
      code: 'Fix the event name in the fbq track call.',
      wordpress: 'Fix the event name in the plugin or custom code.',
    },
  },
  {
    id: 'quality/currency-format',
    severity: 'warning',
    title: 'Currency is not a three-letter ISO code',
    why: 'Platforms reject or misread values with currencies like "$" or "aed ".',
    fix: { gtm: 'Send an ISO 4217 code such as USD or AED.', code: 'Send an ISO 4217 code such as USD or AED.', wordpress: 'Check the store currency setting and the plugin output.' },
  },
  {
    id: 'quality/value-not-number',
    severity: 'warning',
    title: 'Event value is not a number',
    why: 'Values like "AED 99" or "1,299.00" are dropped or parsed wrongly by ad platforms.',
    fix: { gtm: 'Convert the value to a number in a variable before sending.', code: 'Send value as a number, without currency symbols or thousands separators.', wordpress: 'Check the plugin sends the raw price, not the formatted price.' },
  },

  // Baseline and diff
  {
    id: 'diff/tag-missing',
    severity: 'error',
    title: 'A tag that fired in the baseline is gone',
    why: 'A deploy removed or broke a tag. Catching it before release saves days of lost data.',
    fix: {
      gtm: 'Check the last container version and the page template for the missing snippet.',
      code: 'Check the diff of this deploy for removed snippets or changed layouts.',
      wordpress: 'Check theme and plugin updates in this release, and Elementor template changes.',
    },
  },
  {
    id: 'diff/event-missing',
    severity: 'error',
    title: 'An event that fired in the baseline is gone',
    why: 'A conversion or page event stopped firing after a change.',
    fix: {
      gtm: 'Compare container versions; check triggers and dataLayer event names.',
      code: 'Check event calls and dataLayer pushes changed in this deploy.',
      wordpress: 'Check the form and pixel plugin settings changed in this release.',
    },
  },
  {
    id: 'diff/datalayer-missing',
    severity: 'warning',
    title: 'A dataLayer event from the baseline is gone',
    why: 'GTM triggers often depend on dataLayer events. A renamed or removed push silently stops tags.',
    fix: {
      gtm: 'Update triggers to the new event name, or restore the push.',
      code: 'Restore the dataLayer.push or update the GTM trigger.',
      wordpress: 'Check the plugin or custom code that pushed the event.',
    },
  },
  {
    id: 'diff/page-missing',
    severity: 'warning',
    title: 'A page from the baseline was not audited',
    why: 'The page could not be compared, so a regression there would go unnoticed.',
    fix: { gtm: 'Include the page in the run or refresh the baseline.', code: 'Include the page in the run or refresh the baseline.', wordpress: 'Include the page in the run or refresh the baseline.' },
  },
  {
    id: 'diff/tag-added',
    severity: 'info',
    title: 'A new tag or event appeared since the baseline',
    why: 'Usually intended. Listed so unexpected additions are visible in review.',
    fix: { gtm: 'Run signalflag snapshot to accept it into the baseline.', code: 'Run signalflag snapshot to accept it into the baseline.', wordpress: 'Run signalflag snapshot to accept it into the baseline.' },
  },
];

/** @type {Record<string, Rule>} */
export const rulesById = Object.fromEntries(rules.map((r) => [r.id, r]));

export const SEVERITY_ORDER = { info: 1, warning: 2, error: 3 };

/**
 * @typedef {object} Finding
 * @property {string} ruleId
 * @property {Severity} severity
 * @property {string} message
 * @property {string|null} page     page URL, or a CSV row reference for utm
 * @property {string} [vendor]
 * @property {string|null} [tagId]
 * @property {any} [details]
 */

/**
 * Build a finding, applying severity overrides from config.
 * @param {string} ruleId
 * @param {string} message
 * @param {{page?: string|null, vendor?: string, tagId?: string|null, details?: any, severity?: Severity}} [extra]
 * @returns {Finding}
 */
export function finding(ruleId, message, extra = {}) {
  const rule = rulesById[ruleId];
  if (!rule) throw new Error('Unknown rule ' + ruleId);
  return {
    ruleId,
    severity: extra.severity || rule.severity,
    message,
    page: extra.page ?? null,
    vendor: extra.vendor,
    tagId: extra.tagId ?? null,
    details: extra.details,
  };
}

/**
 * Apply config rule overrides: "off" drops, a severity replaces.
 * @param {Finding[]} findings
 * @param {Record<string, Severity|'off'>} overrides
 */
export function applyOverrides(findings, overrides = {}) {
  return findings
    .filter((f) => overrides[f.ruleId] !== 'off')
    .map((f) => (overrides[f.ruleId] ? { ...f, severity: /** @type {Severity} */ (overrides[f.ruleId]) } : f));
}
