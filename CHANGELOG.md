# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - unreleased

### Added

- Detectors for Meta Pixel (with event_id), GA4 and the Google tag, Google Tag Manager, Google Ads, TikTok, LinkedIn Insight Tag, Snap, X, Microsoft Clarity, Hotjar and Yandex Metrika, one file each under `src/detectors`.
- Checks: presence, duplicates, consent (Cookiebot, OneTrust, CookieYes, Complianz, Termly and a generic match, Consent Mode v2 from gcs and gcd, accept and reject flows), attribution survival across redirects, UTM hygiene for campaign CSVs, conversion events with `--simulate`, and event quality including personal data.
- `snapshot` and `diff` for baseline regression checks.
- Terminal, JSON, Markdown, self-contained HTML and SARIF 2.1.0 output; exit codes 0, 1 and 2.
- `signalflag.config.json` with a JSON schema.
- Agent skill, Claude Code plugin with `/signalflag` and `/signalflag-diff`, and a GitHub Action with artifact upload, SARIF upload and an in-place pull request comment.
