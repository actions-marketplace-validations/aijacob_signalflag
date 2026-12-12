---
name: signalflag
description: Audit tracking on live pages (Meta Pixel, GA4, GTM, TikTok and more) for missing, duplicate or pre-consent tags and lost click IDs. Use before ads launch or after deploys.
---

# signalflag

signalflag loads pages in Chromium, records every tracking call, and reports what is missing, firing twice, ignoring consent, losing UTMs or click IDs on redirects, or sending bad event data. Use it when someone asks whether their pixels work, before spending on ads, after a site or GTM change, or when conversions look wrong.

## Run it

```
npx signalflag <url> [more urls] --json signalflag-report.json --html signalflag-report.html
```

First run on a machine: `npx playwright install chromium`.

Useful flags:

- `--expect meta:<pixel id>` and `--expect ga4:G-XXXX` (repeatable) when the user tells you which tags must be on every page. Tags: meta, ga4, gtm, google-ads, tiktok, linkedin, snap, x, clarity, hotjar, yandex.
- `--sitemap <url> --max-pages 25` to cover a site. Keep the default cap unless the user asks for more.
- `--consent all` to run accept and reject on every page with a banner (default: first page only).
- `signalflag snapshot <url>` then `signalflag diff <url>` to catch tags that disappear after a deploy.
- `signalflag utm campaigns.csv` to check campaign URLs.

Exit codes: 0 clean, 1 findings at or above `--fail-on` (default error), 2 tool error (read stderr).

## Read the JSON

Top level: `summary` (`pages`, `error`, `warning`, `info`), `findings[]`, `pages[]`.

Each finding has `ruleId`, `severity`, `message`, `page`, and sometimes `vendor`, `tagId` and `details`. Look up the rule in `docs/rules.md` in the signalflag repo (or run `npx signalflag rules`) for why it matters and the fix for GTM, hard-coded and WordPress or Elementor setups.

`pages[].hits` lists every tracking call with `vendor`, `tagId`, `event`, `phase` (load, accept, reject, simulate:...) and `time` in ms. Use it to explain what fires and when.

## Propose fixes

1. Group findings by cause, errors first. Several findings often share one cause (a pixel pasted twice causes both `duplicate/pageview` and `duplicate/init`).
2. Find out how tags are installed before suggesting a change: GTM container, hard-coded snippet in the codebase, or a WordPress plugin. Search the codebase for the pixel or measurement ID.
3. If the tags are in the codebase, make the fix. If they live in GTM or a CMS, give exact steps instead.
4. Re-run the same command and repeat until the errors are gone or what remains needs the user (for example, a GTM publish or a CMP setting).

Say plainly that the server side of the Meta Conversions API cannot be seen from a browser. signalflag only checks the browser half (event_id present for deduplication).

## Never

- Never run `--simulate` on a domain the user did not name in this conversation. Simulation fills and submits forms and clicks WhatsApp, phone and CTA links. It intercepts every submission and beacon, but it is still the user's call. Ask first, then pass `--confirm-domain <the domain they named>`.
- Never audit sites the user did not point you at, and never raise `--max-pages` above what the user asked for.
- Never bypass, hide or edit a consent banner, consent cookies or CMP settings to make a check pass.
- Never send real personal data in a test. signalflag uses obvious test data on purpose.
- Never claim CAPI events are working based on this report.
