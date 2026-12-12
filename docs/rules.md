# Rules

Every finding signalflag reports comes from one of these rules. Each rule has an id, a default severity, a one-line summary, why it matters, and a fix for GTM setups, hard-coded installs, and WordPress or Elementor sites.

Change a severity or turn a rule off in `signalflag.config.json`:

```json
{ "rules": { "consent/no-cmp": "off", "duplicate/multiple-ids": "error" } }
```

This file is generated from `src/rules.js` by `node scripts/gen-rules-doc.js`.

| Rule | Severity | Summary |
| --- | --- | --- |
| [`page/load-failed`](#pageload-failed) | error | The page did not load |
| [`page/http-error`](#pagehttp-error) | error | The page returned an HTTP error status |
| [`presence/missing-tag`](#presencemissing-tag) | error | An expected tag did not fire |
| [`presence/library-no-hits`](#presencelibrary-no-hits) | warning | A tracking library loaded but sent no events |
| [`presence/no-tracking`](#presenceno-tracking) | info | No tracking calls on this page |
| [`duplicate/pageview`](#duplicatepageview) | error | Page view fired more than once in one load |
| [`duplicate/init`](#duplicateinit) | warning | The same tag ID is installed more than once |
| [`duplicate/multiple-ids`](#duplicatemultiple-ids) | warning | More than one ID for the same platform |
| [`duplicate/conversion`](#duplicateconversion) | error | A conversion fired more than once for one action |
| [`consent/no-cmp`](#consentno-cmp) | warning | Tracking runs but no consent banner was found |
| [`consent/ads-before-consent`](#consentads-before-consent) | error | An advertising pixel fired before consent |
| [`consent/analytics-before-consent`](#consentanalytics-before-consent) | warning | An analytics tag fired before consent |
| [`consent/cookieless-ping`](#consentcookieless-ping) | info | Google tag sent cookieless pings while consent was denied |
| [`consent/mode-missing`](#consentmode-missing) | warning | Google tags fire without Consent Mode signals |
| [`consent/mode-default-granted`](#consentmode-default-granted) | error | Consent Mode defaults to granted before the visitor chose |
| [`consent/reject-ignored`](#consentreject-ignored) | error | Tags still fire after the visitor rejected |
| [`consent/accept-no-tags`](#consentaccept-no-tags) | error | Nothing fires even after the visitor accepted |
| [`consent/button-missing`](#consentbutton-missing) | warning | Could not find the banner's accept or reject button |
| [`attribution/params-stripped`](#attributionparams-stripped) | error | A redirect removed UTM or click ID parameters |
| [`attribution/internal-utm`](#attributioninternal-utm) | warning | An internal link carries UTM parameters |
| [`attribution/fbc-missing`](#attributionfbc-missing) | warning | Landing with fbclid did not set the _fbc cookie |
| [`attribution/gclid-not-stored`](#attributiongclid-not-stored) | warning | Landing with gclid did not set the _gcl_aw cookie |
| [`utm/invalid-url`](#utminvalid-url) | error | Campaign URL cannot be parsed |
| [`utm/missing-source`](#utmmissing-source) | error | utm_source is missing |
| [`utm/missing-medium`](#utmmissing-medium) | error | utm_medium is missing |
| [`utm/missing-campaign`](#utmmissing-campaign) | warning | utm_campaign is missing |
| [`utm/uppercase`](#utmuppercase) | warning | UTM value uses capital letters |
| [`utm/whitespace`](#utmwhitespace) | error | UTM value contains spaces |
| [`utm/naming-drift`](#utmnaming-drift) | warning | The same source or medium is written in different ways |
| [`utm/duplicate-param`](#utmduplicate-param) | warning | A UTM parameter appears twice |
| [`utm/click-id`](#utmclick-id) | warning | Campaign URL contains a click ID |
| [`conversion/no-event-on-submit`](#conversionno-event-on-submit) | warning | Submitting the form fired no conversion event |
| [`conversion/no-event-on-click`](#conversionno-event-on-click) | warning | Clicking a WhatsApp or phone link fired no event |
| [`conversion/simulate-failed`](#conversionsimulate-failed) | warning | Could not exercise this form or link |
| [`quality/pii-in-url`](#qualitypii-in-url) | error | Personal data (email or phone) in a URL |
| [`quality/pii-in-event`](#qualitypii-in-event) | error | Unhashed personal data in an event parameter |
| [`quality/missing-value-currency`](#qualitymissing-value-currency) | error | A value event has no value or currency |
| [`quality/missing-event-id`](#qualitymissing-event-id) | info | Meta event has no event_id |
| [`quality/meta-event-case`](#qualitymeta-event-case) | warning | Meta standard event name has the wrong case |
| [`quality/currency-format`](#qualitycurrency-format) | warning | Currency is not a three-letter ISO code |
| [`quality/value-not-number`](#qualityvalue-not-number) | warning | Event value is not a number |
| [`diff/tag-missing`](#difftag-missing) | error | A tag that fired in the baseline is gone |
| [`diff/event-missing`](#diffevent-missing) | error | An event that fired in the baseline is gone |
| [`diff/datalayer-missing`](#diffdatalayer-missing) | warning | A dataLayer event from the baseline is gone |
| [`diff/page-missing`](#diffpage-missing) | warning | A page from the baseline was not audited |
| [`diff/tag-added`](#difftag-added) | info | A new tag or event appeared since the baseline |

## Page loading

### `page/load-failed`

Severity: **error**. The page did not load.

Why it matters: If the page cannot load, no tag on it can fire and nothing else can be checked.

- GTM: Not a tag problem. Check the URL, DNS, TLS and that the site is reachable from where signalflag runs.
- Hard-coded: Check the URL and server logs. For preview deployments, make sure the URL is public or pass the right auth.
- WordPress and Elementor: Check maintenance mode, security plugins that block headless browsers, and hosting firewall rules.

### `page/http-error`

Severity: **error**. The page returned an HTTP error status.

Why it matters: Ads that land on an error page waste the click, and the landing page view is often not recorded.

- GTM: Not a tag problem. Fix the page or update the ad and sitemap URLs that point to it.
- Hard-coded: Fix the route or add a redirect to the right page, keeping the query string.
- WordPress and Elementor: Check the permalink, the page status (draft or private) and any redirect plugin rules.

## Presence

### `presence/missing-tag`

Severity: **error**. An expected tag did not fire.

Why it matters: Ad platforms optimise on the events they receive. A missing pixel means lost conversions, broken audiences and wasted spend.

- GTM: Open the container, check the tag has a trigger that covers this page (for example All Pages or Initialization), and that the container is published, not only saved in a workspace.
- Hard-coded: Add the vendor base snippet to the shared layout or head template so it loads on every page, and confirm the ID matches the one in the config.
- WordPress and Elementor: Check the header scripts plugin or theme setting holds the snippet, that it is not limited to some page types, and that a caching or optimisation plugin is not stripping or delaying it. In Elementor, use Custom Code set to the whole site, not a single template.

### `presence/library-no-hits`

Severity: **warning**. A tracking library loaded but sent no events.

Why it matters: The script is on the page but nothing reaches the platform, usually because the init call is missing, the ID is wrong, or a consent gate never opens.

- GTM: Use Preview mode and check the tag actually fires, not only the library tag. Check blocking triggers and consent settings on the tag.
- Hard-coded: Make sure the init call (for example fbq init or gtag config) runs after the library and with the right ID.
- WordPress and Elementor: If a plugin adds the pixel, check its settings page for the ID. If a script optimiser delays JavaScript, exclude the pixel from it.

### `presence/no-tracking`

Severity: **info**. No tracking calls on this page.

Why it matters: Fine for pages you do not track. If this page should be tracked, nothing here reaches any platform.

- GTM: Check the container snippet is on this page template.
- Hard-coded: Check the page uses the layout that holds the tracking snippets.
- WordPress and Elementor: Check the page uses the theme header (some landing page templates skip it).

## Duplicates

### `duplicate/pageview`

Severity: **error**. Page view fired more than once in one load.

Why it matters: Double page views inflate traffic, halve real conversion rates, and break frequency and audience rules in ad platforms.

- GTM: Look for two tags for the same ID (for example a Google tag plus a GA4 config tag, or a hard-coded snippet plus a GTM tag). Keep one.
- Hard-coded: Search the codebase for the ID. Remove the second snippet or the second config call. For single-page apps, send one page view per route change.
- WordPress and Elementor: Common cause: a plugin (Site Kit, PixelYourSite, Facebook for WooCommerce) plus a manual snippet. Turn one off. In Elementor, check Custom Code and the theme header for a second copy.

### `duplicate/init`

Severity: **warning**. The same tag ID is installed more than once.

Why it matters: Two installs of one ID usually send every event twice, or fight over cookies and settings.

- GTM: Remove the hard-coded copy if GTM already loads the tag, or the GTM tag if the site hard-codes it.
- Hard-coded: Search templates for the ID and keep one install.
- WordPress and Elementor: Check plugins, theme options and Elementor Custom Code for a second copy of the snippet.

### `duplicate/multiple-ids`

Severity: **warning**. More than one ID for the same platform.

Why it matters: A leftover pixel from an old agency or a test account splits data and can send your customers into someone else's audiences.

- GTM: List all tags for the platform and remove IDs you do not own. Add expected IDs to signalflag.config.json if several are intentional.
- Hard-coded: Remove snippets for IDs you do not own. Add intentional ones to the expect list in signalflag.config.json.
- WordPress and Elementor: Check every plugin that can add pixels, plus theme options. Remove the unknown ID.

### `duplicate/conversion`

Severity: **error**. A conversion fired more than once for one action.

Why it matters: Double-counted leads or purchases inflate results, mislead bidding and overstate return on ad spend.

- GTM: Check for two triggers on the same action (for example a click trigger and a form submit trigger). Use one, or add a once-per-page firing option.
- Hard-coded: Fire the event once, on success. Remove duplicate listeners and guard with a flag.
- WordPress and Elementor: Form plugins and pixel plugins can both send Lead. Keep one source. In Elementor forms, check both the form action and any GTM listener.

## Consent

### `consent/no-cmp`

Severity: **warning**. Tracking runs but no consent banner was found.

Why it matters: In regions with consent laws (EU, UK and others) tags must wait for consent. signalflag found tracking but no banner it recognises, so consent could not be checked.

- GTM: If you need consent, add a CMP with a GTM template and turn on Consent Mode v2. If you do not, set this rule to off in the config.
- Hard-coded: Add a CMP and gate tags on its consent state. If the site does not need consent, turn this rule off.
- WordPress and Elementor: Install a CMP plugin (for example Complianz, CookieYes or Cookiebot) and enable its Consent Mode integration. Or turn this rule off.

### `consent/ads-before-consent`

Severity: **error**. An advertising pixel fired before consent.

Why it matters: Ad pixels that fire before the visitor accepts break consent law where it applies, and are what regulators fine for.

- GTM: Add consent checks to the tag (Additional consent: ad_storage) or a trigger that waits for the CMP accept event.
- Hard-coded: Load the pixel only after the CMP reports marketing consent, or call the vendor consent API (for example fbq consent revoke, then grant).
- WordPress and Elementor: Turn on the CMP plugin's script blocking for marketing scripts, and make sure the pixel plugin respects it.

### `consent/analytics-before-consent`

Severity: **warning**. An analytics tag fired before consent.

Why it matters: Session recording and analytics tools also set cookies and usually need consent where consent rules apply.

- GTM: Require analytics_storage consent on the tag.
- Hard-coded: Load the analytics script after the CMP reports statistics consent.
- WordPress and Elementor: Mark the script as statistics in the CMP plugin so it is blocked until consent.

### `consent/cookieless-ping`

Severity: **info**. Google tag sent cookieless pings while consent was denied.

Why it matters: This is how Consent Mode v2 advanced mode is meant to work: no cookies, modelled conversions later. Listed so you know it is happening.

- GTM: No change needed if you use advanced mode on purpose. For basic mode, block the Google tag until consent.
- Hard-coded: No change needed if intended.
- WordPress and Elementor: No change needed if intended.

### `consent/mode-missing`

Severity: **warning**. Google tags fire without Consent Mode signals.

Why it matters: Google needs Consent Mode v2 (ad_user_data, ad_personalization) for EEA traffic. Without it, remarketing and conversion modelling are limited.

- GTM: Use a CMP template that sets a consent default, or add a Consent Initialization tag that calls gtag consent default before other tags.
- Hard-coded: Call gtag("consent", "default", {...}) before the Google tag loads, and gtag("consent", "update", {...}) from the CMP callback.
- WordPress and Elementor: Enable Google Consent Mode v2 in the CMP plugin settings.

### `consent/mode-default-granted`

Severity: **error**. Consent Mode defaults to granted before the visitor chose.

Why it matters: A granted default tells Google the visitor agreed when they did not. It defeats the banner.

- GTM: Set the consent default to denied for ad_storage, analytics_storage, ad_user_data and ad_personalization in the region where consent applies.
- Hard-coded: Change the gtag consent default call to denied and let the CMP send the update.
- WordPress and Elementor: In the CMP plugin, set the default consent state to denied for the regions that need it.

### `consent/reject-ignored`

Severity: **error**. Tags still fire after the visitor rejected.

Why it matters: Ignoring a rejection is the clearest consent violation, and the platform still receives data you are not allowed to send.

- GTM: Make the tag require consent, and check the CMP pushes the update event that GTM listens to.
- Hard-coded: Gate the pixel on the CMP state, and stop it when consent is withdrawn.
- WordPress and Elementor: Check the pixel plugin is not whitelisted in the CMP plugin, and that page caching is not serving a version with the pixel unblocked.

### `consent/accept-no-tags`

Severity: **error**. Nothing fires even after the visitor accepted.

Why it matters: If tags stay blocked after accept, you lose all data from visitors who said yes, and campaigns run blind.

- GTM: Check the consent update reaches GTM (look for a consent update or a CMP event in Preview) and that tags use the right consent type.
- Hard-coded: Make sure the CMP callback loads or unblocks the scripts after accept.
- WordPress and Elementor: Check the CMP plugin category for each script. A script marked as the wrong category stays blocked.

### `consent/button-missing`

Severity: **warning**. Could not find the banner's accept or reject button.

Why it matters: signalflag only clicks the CMP's own buttons. Without them it cannot check that accept and reject work. A missing reject option can also be a compliance problem.

- GTM: Not a GTM problem. Check the banner offers both accept and reject at the first layer.
- Hard-coded: Give the buttons clear labels ("Accept all", "Reject all") so visitors and tools can find them.
- WordPress and Elementor: Enable the reject button in the CMP plugin's banner settings.

## Attribution survival

### `attribution/params-stripped`

Severity: **error**. A redirect removed UTM or click ID parameters.

Why it matters: If fbclid, gclid or ttclid is lost on the landing redirect, the ad platform cannot match the conversion to the click, and UTMs show the visit as direct.

- GTM: Not fixable in GTM. Fix the redirect.
- Hard-coded: Make redirects keep the query string (for example http to https, trailing slash, or language redirects). In Nginx use $is_args$args, in Next.js keep searchParams.
- WordPress and Elementor: Check redirect plugins (Redirection, Rank Math, Yoast) and the hosting redirect for http, www and trailing slash; enable "pass query string" options.

### `attribution/internal-utm`

Severity: **warning**. An internal link carries UTM parameters.

Why it matters: UTMs on internal links start a new session and overwrite the real source, so paid traffic gets credited to your own banner.

- GTM: Remove UTMs from internal links. Track internal promotions with an event instead.
- Hard-coded: Strip utm_ parameters from links to your own domain.
- WordPress and Elementor: Edit the menu item, button or Elementor widget link and remove the utm_ part.

### `attribution/fbc-missing`

Severity: **warning**. Landing with fbclid did not set the _fbc cookie.

Why it matters: Meta uses _fbc to tie later events to the ad click. Without it match quality drops and conversions go unattributed.

- GTM: Make sure the Meta pixel base code runs on the landing page before any redirect, with first-party cookies enabled.
- Hard-coded: Load the pixel on landing pages, and do not disable first-party cookies in fbq set.
- WordPress and Elementor: Check the pixel plugin runs on landing page templates and that a cache plugin is not delaying it.

### `attribution/gclid-not-stored`

Severity: **warning**. Landing with gclid did not set the _gcl_aw cookie.

Why it matters: Google Ads conversions need the click ID stored. Without the conversion linker, conversions on later pages are lost.

- GTM: Add a Conversion Linker tag on All Pages.
- Hard-coded: Make sure the Google tag for the Ads account loads on landing pages.
- WordPress and Elementor: In Site Kit or your Google tag plugin, make sure Google Ads is linked and loads site-wide.

## UTM hygiene (signalflag utm)

### `utm/invalid-url`

Severity: **error**. Campaign URL cannot be parsed.

Why it matters: A broken ad URL sends clicks to an error page or loses every parameter.

- GTM: Fix the URL in the ad.
- Hard-coded: Fix the URL in the campaign sheet.
- WordPress and Elementor: Fix the URL in the campaign sheet.

### `utm/missing-source`

Severity: **error**. utm_source is missing.

Why it matters: Without a source, analytics cannot tell where the visit came from.

- GTM: Add utm_source to the ad URL.
- Hard-coded: Add utm_source to the campaign URL builder.
- WordPress and Elementor: Add utm_source to the link.

### `utm/missing-medium`

Severity: **error**. utm_medium is missing.

Why it matters: GA4 channel grouping needs a medium. Without it paid traffic lands in Unassigned.

- GTM: Add utm_medium (for example paid_social or cpc).
- Hard-coded: Add utm_medium to the URL builder.
- WordPress and Elementor: Add utm_medium to the link.

### `utm/missing-campaign`

Severity: **warning**. utm_campaign is missing.

Why it matters: Without a campaign name you cannot compare campaigns in analytics.

- GTM: Add utm_campaign.
- Hard-coded: Add utm_campaign.
- WordPress and Elementor: Add utm_campaign.

### `utm/uppercase`

Severity: **warning**. UTM value uses capital letters.

Why it matters: GA4 treats "Facebook" and "facebook" as two sources, which splits reports.

- GTM: Use lowercase UTM values.
- Hard-coded: Lowercase UTM values in the URL builder.
- WordPress and Elementor: Use lowercase UTM values.

### `utm/whitespace`

Severity: **error**. UTM value contains spaces.

Why it matters: Spaces get encoded differently by each platform and break grouping and filters.

- GTM: Replace spaces with underscores or hyphens.
- Hard-coded: Replace spaces in the URL builder.
- WordPress and Elementor: Replace spaces with underscores or hyphens.

### `utm/naming-drift`

Severity: **warning**. The same source or medium is written in different ways.

Why it matters: "fb", "facebook" and "Facebook" across campaigns split one channel into three rows.

- GTM: Pick one spelling per source and medium and keep a naming sheet.
- Hard-coded: Validate UTM values against an allowed list.
- WordPress and Elementor: Pick one spelling per source and medium.

### `utm/duplicate-param`

Severity: **warning**. A UTM parameter appears twice.

Why it matters: Tools disagree on which copy wins, so reports become unpredictable.

- GTM: Remove the duplicate parameter.
- Hard-coded: Build URLs with URLSearchParams set, not append.
- WordPress and Elementor: Remove the duplicate parameter.

### `utm/click-id`

Severity: **warning**. Campaign URL contains a click ID.

Why it matters: fbclid, gclid and ttclid belong to one click. Hard-coding one attributes every visit to that old click.

- GTM: Remove the click ID from the ad URL. Platforms add it automatically.
- Hard-coded: Strip click IDs from saved campaign URLs.
- WordPress and Elementor: Remove the click ID from the link.

## Conversion events (--simulate)

### `conversion/no-event-on-submit`

Severity: **warning**. Submitting the form fired no conversion event.

Why it matters: If a lead form sends no Lead or generate_lead event, lead campaigns optimise blind. Note: events that fire only after a successful server response are not seen when submissions are aborted; try simulate.respond "success".

- GTM: Add a Form Submission trigger, or better, push a dataLayer event from the form success handler and use a Custom Event trigger for the Lead and generate_lead tags.
- Hard-coded: Call fbq("track", "Lead") and gtag("event", "generate_lead") in the form success handler.
- WordPress and Elementor: Elementor Pro: add a GTM dataLayer push or the pixel event in the form Actions After Submit. Contact Form 7: listen for wpcf7mailsent. WPForms and Gravity Forms: use their confirmation hooks.

### `conversion/no-event-on-click`

Severity: **warning**. Clicking a WhatsApp or phone link fired no event.

Why it matters: For lead campaigns, WhatsApp and call clicks are often the main conversion. If they are not tracked, ads cannot optimise on them.

- GTM: Add a Click URL trigger matching wa.me, api.whatsapp.com or tel: and fire Contact (Meta) and a GA4 event such as whatsapp_click.
- Hard-coded: Add a click listener that calls fbq("track", "Contact") and gtag("event", ...).
- WordPress and Elementor: Most WhatsApp button plugins have a tracking option. In Elementor, add a CSS class to the button and target it with a GTM click trigger.

### `conversion/simulate-failed`

Severity: **warning**. Could not exercise this form or link.

Why it matters: signalflag could not click or fill the element, so its events are unknown.

- GTM: Check manually in GTM Preview.
- Hard-coded: Check the element is visible and not inside an iframe.
- WordPress and Elementor: Forms inside iframes (embedded HubSpot, Typeform) are not exercised. Check them in the vendor tool.

## Event quality

### `quality/pii-in-url`

Severity: **error**. Personal data (email or phone) in a URL.

Why it matters: URLs are sent to every tag as page location. Meta and Google forbid sending personal data this way and can restrict the account.

- GTM: Redact the parameter with a custom variable for page_location, and fix the form so it does not use GET.
- Hard-coded: Submit forms with POST and redirect to a thank-you URL without the fields.
- WordPress and Elementor: Change the form method to POST, or set the form plugin's redirect to a clean thank-you page.

### `quality/pii-in-event`

Severity: **error**. Unhashed personal data in an event parameter.

Why it matters: Plain emails and phone numbers in event parameters break platform terms. Meta advanced matching must be hashed.

- GTM: Remove the parameter, or use the platform's user-provided data feature that hashes before sending.
- Hard-coded: Hash with SHA-256 after trimming and lowercasing, or let the pixel hash via advanced matching.
- WordPress and Elementor: Turn off "send form fields" options in pixel plugins, or switch them to hashed advanced matching.

### `quality/missing-value-currency`

Severity: **error**. A value event has no value or currency.

Why it matters: Without value and currency, ROAS reporting and value-based bidding do not work.

- GTM: Map value and currency from the dataLayer ecommerce object into the tag.
- Hard-coded: Send value as a number and currency as a three-letter code, for example {value: 99.0, currency: "AED"}.
- WordPress and Elementor: In WooCommerce pixel plugins, check the purchase event setting includes value. In custom Elementor code, add value and currency.

### `quality/missing-event-id`

Severity: **info**. Meta event has no event_id.

Why it matters: If you also send events through the Conversions API, Meta needs the same event_id from browser and server to deduplicate. Without it, events count twice. Set meta.capi to true in the config to make this an error.

- GTM: Generate an event ID variable, pass it as eventID in the pixel tag and as event_id in the server event.
- Hard-coded: Call fbq("track", "Lead", {...}, {eventID: id}) and send the same id as event_id to CAPI.
- WordPress and Elementor: Use a plugin that sends browser and server events together (it sets event_id for you), not two separate plugins.

### `quality/meta-event-case`

Severity: **warning**. Meta standard event name has the wrong case.

Why it matters: Meta event names are case-sensitive. "lead" is a custom event, not Lead, so it does not count for lead optimisation.

- GTM: Use the exact standard name in the tag (Lead, Purchase, CompleteRegistration, Contact).
- Hard-coded: Fix the event name in the fbq track call.
- WordPress and Elementor: Fix the event name in the plugin or custom code.

### `quality/currency-format`

Severity: **warning**. Currency is not a three-letter ISO code.

Why it matters: Platforms reject or misread values with currencies like "$" or "aed ".

- GTM: Send an ISO 4217 code such as USD or AED.
- Hard-coded: Send an ISO 4217 code such as USD or AED.
- WordPress and Elementor: Check the store currency setting and the plugin output.

### `quality/value-not-number`

Severity: **warning**. Event value is not a number.

Why it matters: Values like "AED 99" or "1,299.00" are dropped or parsed wrongly by ad platforms.

- GTM: Convert the value to a number in a variable before sending.
- Hard-coded: Send value as a number, without currency symbols or thousands separators.
- WordPress and Elementor: Check the plugin sends the raw price, not the formatted price.

## Baseline and regression (signalflag diff)

### `diff/tag-missing`

Severity: **error**. A tag that fired in the baseline is gone.

Why it matters: A deploy removed or broke a tag. Catching it before release saves days of lost data.

- GTM: Check the last container version and the page template for the missing snippet.
- Hard-coded: Check the diff of this deploy for removed snippets or changed layouts.
- WordPress and Elementor: Check theme and plugin updates in this release, and Elementor template changes.

### `diff/event-missing`

Severity: **error**. An event that fired in the baseline is gone.

Why it matters: A conversion or page event stopped firing after a change.

- GTM: Compare container versions; check triggers and dataLayer event names.
- Hard-coded: Check event calls and dataLayer pushes changed in this deploy.
- WordPress and Elementor: Check the form and pixel plugin settings changed in this release.

### `diff/datalayer-missing`

Severity: **warning**. A dataLayer event from the baseline is gone.

Why it matters: GTM triggers often depend on dataLayer events. A renamed or removed push silently stops tags.

- GTM: Update triggers to the new event name, or restore the push.
- Hard-coded: Restore the dataLayer.push or update the GTM trigger.
- WordPress and Elementor: Check the plugin or custom code that pushed the event.

### `diff/page-missing`

Severity: **warning**. A page from the baseline was not audited.

Why it matters: The page could not be compared, so a regression there would go unnoticed.

- GTM: Include the page in the run or refresh the baseline.
- Hard-coded: Include the page in the run or refresh the baseline.
- WordPress and Elementor: Include the page in the run or refresh the baseline.

### `diff/tag-added`

Severity: **info**. A new tag or event appeared since the baseline.

Why it matters: Usually intended. Listed so unexpected additions are visible in review.

- GTM: Run signalflag snapshot to accept it into the baseline.
- Hard-coded: Run signalflag snapshot to accept it into the baseline.
- WordPress and Elementor: Run signalflag snapshot to accept it into the baseline.
