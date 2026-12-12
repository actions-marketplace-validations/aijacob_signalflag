<p align="center">
  <img src="assets/logo.svg" width="88" height="88" alt="signalflag logo">
</p>

<h1 align="center">signalflag</h1>

<p align="center"><strong>Know your pixels fire before you spend on ads.</strong></p>

<p align="center">
  <a href="https://github.com/aijacob/signalflag/actions/workflows/ci.yml"><img src="https://github.com/aijacob/signalflag/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/signalflag"><img src="https://img.shields.io/npm/v/signalflag.svg" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
</p>

signalflag loads your pages in Chromium, records every tracking call, and tells you what is missing, what fires twice, what ignores the consent banner, which redirects drop your click IDs, and which events go out without value, currency or event_id. It covers Meta Pixel, GA4, Google Tag Manager, Google Ads, TikTok, LinkedIn, Snap, X, Microsoft Clarity, Hotjar and Yandex Metrika in one report.

It runs as a CLI, an agent skill, a Claude Code plugin and a GitHub Action, all on the same core.

![signalflag HTML report from a run against the demo site in test/fixtures/demo](assets/report.png)

<sub>A real report from `node scripts/demo-report.js`, a run against the demo site in `test/fixtures/demo`. [Open the full report](assets/demo-report.html).</sub>

## Quick start

```bash
npx playwright install chromium        # once per machine
npx signalflag https://yoursite.com --expect meta:YOUR_PIXEL_ID --html report.html
```

Open `report.html`. The terminal shows the same findings, and the exit code is 0 when clean, 1 when there are errors, 2 when signalflag itself could not run.

## What it checks

1. **Presence.** The tags you expect, on the pages you expect them. Missing tags are errors.
2. **Duplicates.** A pixel pasted twice, `PageView` or `page_view` sent more than once per load, two pixel IDs where you expect one, a lead counted twice for one form submit.
3. **Consent.** Finds Cookiebot, OneTrust, CookieYes, Complianz and Termly banners (plus a generic match), lists tags that fired before any choice, reads Google Consent Mode v2 from `gcs` and `gcd`, then clicks the banner's own accept and reject buttons in fresh sessions and compares. It never edits consent cookies or calls a CMP API.
4. **Attribution survival.** Lands with test UTMs, `fbclid`, `gclid` and `ttclid`, follows server and client redirects, and names the hop that dropped them. Checks `_fbc` and `_gcl_aw` get set, and flags internal links carrying UTMs.
5. **UTM hygiene.** `signalflag utm campaigns.csv` flags missing `utm_source` or `utm_medium`, capitals, spaces, duplicate parameters, hard-coded click IDs, and the same source written three ways ("fb", "facebook", "Facebook").
6. **Conversion events, safely.** With `--simulate`, fills forms with obvious test data, clicks WhatsApp, phone and CTA links, and reports which events fired and whether value and currency were present. Every submission, navigation and tracking beacon is intercepted inside the browser after it is recorded, so no lead, email, CRM record or ad platform conversion is ever created. Off by default, and it asks you to type the domain first.
7. **Event quality.** Emails and phone numbers in URLs or event parameters, unhashed advanced matching, purchase events without value or currency, non-numeric values, bad currency codes, Meta event names in the wrong case, and Meta events without `event_id`.

Plus **baseline and regression**: `signalflag snapshot` records what fires on each page, and `signalflag diff` fails when a tag or event disappears. Point it at a staging or preview URL after every deploy.

### What a browser cannot see

The server side of the Meta Conversions API cannot be seen from a browser. signalflag checks the half it can see: whether browser events carry the `event_id` Meta needs to deduplicate them against server events. It does not tell you whether CAPI events arrive. The same goes for server-side GTM and any other server-to-server tracking. Forms inside iframes (embedded HubSpot or Typeform) are not exercised, and consent banners that render inside an iframe (Sourcepoint, TrustArc) are not clicked.

## Install

### CLI

```bash
npx signalflag <url>                   # no install
npm install --save-dev signalflag      # or as a project dependency
npx playwright install chromium        # once, downloads the browser
```

Node 20 or newer. Works the same in PowerShell, cmd, bash and zsh. On Linux CI machines use `npx playwright install --with-deps chromium` to also install system libraries.

### Agent skill

Copy `skills/signalflag` into your agent's skills folder, for example:

```bash
# macOS and Linux
cp -r skills/signalflag ~/.claude/skills/
```

```powershell
# Windows PowerShell
Copy-Item -Recurse skills\signalflag $HOME\.claude\skills\
```

The skill tells the agent how to run the CLI, read the JSON, propose fixes and re-run until clean, and that it must never run `--simulate` on a domain you did not name.

### Claude Code plugin

```
/plugin marketplace add aijacob/signalflag
/plugin install signalflag@signalflag
```

This adds the skill and two commands: `/signalflag <url>` audits a page, and `/signalflag-diff <url>` compares it with the saved baseline.

### GitHub Action

```yaml
name: Tracking
on: pull_request

permissions:
  contents: read
  pull-requests: write      # for comment: true
  security-events: write    # for sarif: true

jobs:
  signalflag:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aijacob/signalflag@v0.1.0
        with:
          urls: https://preview-${{ github.event.number }}.example.com/
          expect: |
            meta:1234567890
            ga4:G-XXXXXXXXXX
          baseline: signalflag.baseline.json   # diff runs when this file exists
          comment: true                        # one PR comment, updated in place
          sarif: false
```

The Action uploads the HTML, JSON and Markdown reports as an artifact, writes the Markdown to the job summary, and fails the step on findings at or above `fail-on` or on any tag that disappeared since the baseline. Inputs mirror the CLI flags: `urls`, `list`, `sitemap`, `max-pages`, `expect`, `config`, `fail-on`, `consent`, `attribution`, `baseline`, `diff-only`, `simulate`, `confirm-domain`, `wait`, `delay`, `sarif`, `comment`, `upload-report`, `report-name`, `working-directory`. Outputs: `exit-code`, `errors`, `warnings`, `report-dir`.

## Usage

```bash
# Several pages, or a list file, or a sitemap (capped at 25 pages by default)
signalflag https://site.com/ https://site.com/pricing
signalflag --list pages.txt
signalflag --sitemap https://site.com/sitemap.xml --max-pages 50

# Say which tags must be there
signalflag https://site.com --expect meta:1234567890 --expect ga4:G-ABC123 --expect gtm:GTM-XYZ

# Run accept and reject on every page with a banner, not only the first
signalflag https://site.com --consent all

# Exercise forms and WhatsApp links (asks you to type the domain)
signalflag https://site.com/contact --simulate
signalflag https://site.com/contact --simulate --confirm-domain site.com   # CI, no prompt

# Save what fires now, compare later
signalflag snapshot https://site.com/ https://site.com/pricing
signalflag diff https://staging.site.com/ https://staging.site.com/pricing

# Check campaign URLs
signalflag utm campaigns.csv

# Reports
signalflag https://site.com --html report.html --json report.json --md report.md --sarif report.sarif
signalflag https://site.com --json - | jq .summary
```

Pages are matched across hosts by path, so a baseline taken on production can be compared with a staging or preview run.

### Output and exit codes

| Format | Flag | Use |
| --- | --- | --- |
| Terminal | default | Readable summary per page |
| JSON | `--json <file or ->` | Agents and scripts. `summary`, `findings[]`, `pages[]` with every tracking call |
| Markdown | `--md <file or ->` | Pull request comments, job summaries |
| HTML | `--html <file>` | One self-contained file: findings with fixes, page-by-tag matrix, consent, redirects, timeline |
| SARIF | `--sarif <file or ->` | GitHub code scanning. Locations are page URLs, so results show without a file link |

| Code | Meaning |
| --- | --- |
| 0 | No findings at or above `--fail-on` (default `error`) |
| 1 | Findings at or above `--fail-on` |
| 2 | Tool error: bad flags, Chromium missing, baseline missing |

### The report

![Page-by-tag matrix in the HTML report](assets/report-matrix.png)

The matrix shows every tag on every page, with duplicates and missing expected tags highlighted. Each finding opens to show why it matters and the fix for a GTM setup, a hard-coded install, and WordPress or Elementor. The timeline lists every tracking call per page in the order it fired, with Consent Mode state, split by phase (page load, after accept, after reject).

## Rules

All 46 rules, with why each matters and how to fix it, are in [docs/rules.md](docs/rules.md). `signalflag rules` prints the list.

<!-- rules:start -->
| Rule | Severity | Summary |
| --- | --- | --- |
| `page/load-failed` | error | The page did not load |
| `page/http-error` | error | The page returned an HTTP error status |
| `presence/missing-tag` | error | An expected tag did not fire |
| `presence/library-no-hits` | warning | A tracking library loaded but sent no events |
| `presence/no-tracking` | info | No tracking calls on this page |
| `duplicate/pageview` | error | Page view fired more than once in one load |
| `duplicate/init` | warning | The same tag ID is installed more than once |
| `duplicate/multiple-ids` | warning | More than one ID for the same platform |
| `duplicate/conversion` | error | A conversion fired more than once for one action |
| `consent/no-cmp` | warning | Tracking runs but no consent banner was found |
| `consent/ads-before-consent` | error | An advertising pixel fired before consent |
| `consent/analytics-before-consent` | warning | An analytics tag fired before consent |
| `consent/cookieless-ping` | info | Google tag sent cookieless pings while consent was denied |
| `consent/mode-missing` | warning | Google tags fire without Consent Mode signals |
| `consent/mode-default-granted` | error | Consent Mode defaults to granted before the visitor chose |
| `consent/reject-ignored` | error | Tags still fire after the visitor rejected |
| `consent/accept-no-tags` | error | Nothing fires even after the visitor accepted |
| `consent/button-missing` | warning | Could not find the banner's accept or reject button |
| `attribution/params-stripped` | error | A redirect removed UTM or click ID parameters |
| `attribution/internal-utm` | warning | An internal link carries UTM parameters |
| `attribution/fbc-missing` | warning | Landing with fbclid did not set the _fbc cookie |
| `attribution/gclid-not-stored` | warning | Landing with gclid did not set the _gcl_aw cookie |
| `utm/invalid-url` | error | Campaign URL cannot be parsed |
| `utm/missing-source` | error | utm_source is missing |
| `utm/missing-medium` | error | utm_medium is missing |
| `utm/missing-campaign` | warning | utm_campaign is missing |
| `utm/uppercase` | warning | UTM value uses capital letters |
| `utm/whitespace` | error | UTM value contains spaces |
| `utm/naming-drift` | warning | The same source or medium is written in different ways |
| `utm/duplicate-param` | warning | A UTM parameter appears twice |
| `utm/click-id` | warning | Campaign URL contains a click ID |
| `conversion/no-event-on-submit` | warning | Submitting the form fired no conversion event |
| `conversion/no-event-on-click` | warning | Clicking a WhatsApp or phone link fired no event |
| `conversion/simulate-failed` | warning | Could not exercise this form or link |
| `quality/pii-in-url` | error | Personal data (email or phone) in a URL |
| `quality/pii-in-event` | error | Unhashed personal data in an event parameter |
| `quality/missing-value-currency` | error | A value event has no value or currency |
| `quality/missing-event-id` | info | Meta event has no event_id |
| `quality/meta-event-case` | warning | Meta standard event name has the wrong case |
| `quality/currency-format` | warning | Currency is not a three-letter ISO code |
| `quality/value-not-number` | warning | Event value is not a number |
| `diff/tag-missing` | error | A tag that fired in the baseline is gone |
| `diff/event-missing` | error | An event that fired in the baseline is gone |
| `diff/datalayer-missing` | warning | A dataLayer event from the baseline is gone |
| `diff/page-missing` | warning | A page from the baseline was not audited |
| `diff/tag-added` | info | A new tag or event appeared since the baseline |
<!-- rules:end -->

## Config

`signalflag.config.json` in the project root. `signalflag init` writes a starter file. CLI flags override it. The schema is in [schema/signalflag.config.schema.json](schema/signalflag.config.schema.json), so editors autocomplete it.

```json
{
  "$schema": "https://raw.githubusercontent.com/aijacob/signalflag/main/schema/signalflag.config.schema.json",
  "urls": ["https://site.com/", "https://site.com/pricing", "https://site.com/contact"],
  "expect": [
    { "vendor": "meta", "id": "1234567890" },
    { "vendor": "ga4", "id": "G-ABC123" },
    { "vendor": "tiktok", "id": "CABC123", "pages": ["/checkout*"] }
  ],
  "failOn": "error",
  "rules": { "consent/no-cmp": "off" },
  "meta": { "capi": true }
}
```

| Key | Default | Meaning |
| --- | --- | --- |
| `urls` | `[]` | Pages to audit when none are given on the command line |
| `sitemap` | `null` | Sitemap or sitemap index URL |
| `maxPages` | `25` | Page cap |
| `expect` | `[]` | Tags that must fire: `"vendor:id"` or `{ vendor, id, pages }`. Vendors: `meta`, `ga4`, `gtm`, `google-ads`, `tiktok`, `linkedin`, `snap`, `x`, `clarity`, `hotjar`, `yandex` |
| `failOn` | `"error"` | `error`, `warning`, `info` or `none` |
| `rules` | `{}` | Per-rule severity or `"off"` |
| `consent.flows` | `"first"` | Accept and reject flows on the first page with a banner, `all`, or `off` |
| `attribution.check` | `"first"` | Redirect check on the first page, `all`, or `off` |
| `simulate.respond` | `"abort"` | `abort` fails intercepted submissions. `success` returns a fake 200 JSON so success handlers fire. Neither reaches your server |
| `simulate.pages` | `["*"]` | Page patterns to simulate on |
| `simulate.maxTargets` | `6` | Forms, links and CTAs exercised per page |
| `meta.capi` | `false` | Set `true` if you send Conversions API events; missing `event_id` becomes an error |
| `events.requireValue` | `["Purchase", "purchase", "CompletePayment", "PlaceAnOrder"]` | Events that must carry value and currency |
| `crawl.delayMs` | `1000` | Pause between page loads |
| `crawl.waitMs` | `2500` | Wait after load for late pixels |
| `crawl.timeoutMs` | `30000` | Navigation timeout |
| `crawl.userAgent` | `null` | Replace the user agent |
| `baseline` | `"signalflag.baseline.json"` | Baseline file for snapshot and diff |

## How it compares

- **Meta Pixel Helper** is a free Chrome extension that shows each Meta pixel on the page you are viewing and warns about non-standard event names and the same event sent more than once. It covers Meta only, one page at a time, by hand, and cannot run in CI or check consent and redirects.
- **Google Tag Assistant** shows Consent Mode default and update state and whether each Google tag respected it. It is the best view of Google tags, but only Google tags, in a manual session where you click the banner yourself.
- **ObservePoint** runs scheduled full-site audits and journeys, including checks for tags that fire after Reject All and UTM and click ID validation. It is a paid platform, priced by pages scanned, and runs on its own servers rather than as a step in your pipeline.
- **signalflag** is free, open source and scriptable. One command or one Action step covers every major ad platform at once, clicks accept and reject in fresh sessions, follows the landing redirects your ads actually hit, and fails a deploy when a tag disappears. It does not do scheduled monitoring, logged-in journeys, or the server side of CAPI.

## Privacy and safety

- No telemetry. The only network calls go to the pages you point it at and whatever those pages load.
- Only the pages you name, a list you give, or a sitemap you give, capped by `--max-pages`. It does not crawl links.
- One page at a time with a delay between loads (`--delay`, default 1000 ms), and a user agent that names the tool: `signalflag/<version> (+https://github.com/aijacob/signalflag)`.
- Uses `HTTPS_PROXY` / `HTTP_PROXY` when set.
- `--simulate` is off by default, needs a typed domain confirmation (or `--confirm-domain` in CI), only acts on that domain, uses obvious test data, and intercepts every submission and beacon so nothing reaches your backend or the ad platforms.

## Development

```bash
npm install
npx playwright install chromium
npm test               # all tests, including browser tests against local fixtures
npm run test:unit      # no browser
npm run lint           # docs and manifest checks
node scripts/demo-report.js   # rebuild the README images
```

The core is ESM JavaScript with JSDoc types, no build step. Tests use `node:test`; browser tests run against fixture pages on a local server, and every vendor request is answered by a local stub, so tests never contact a real ad platform. To add a vendor, add a file in `src/detectors/` and register it in `src/detectors/index.js`. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. Copyright (c) 2026 Athul Iyju Jacob. See [LICENSE](LICENSE).

Author: Athul Iyju Jacob <aijacob@oldport.ae>
