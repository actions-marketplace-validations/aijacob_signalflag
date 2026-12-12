# Contributing

Thanks for helping. Bug reports with a URL that shows the problem (or a minimal HTML page) are the most useful thing you can send.

## Setup

```bash
git clone https://github.com/aijacob/signalflag.git
cd signalflag
npm install
npx playwright install chromium
npm test
```

Everything runs on Windows, macOS and Linux. Scripts are plain Node; please keep them that way (no bash-only scripts, use `path.join` for paths).

## Layout

| Path | What lives there |
| --- | --- |
| `src/detectors/` | One file per vendor. Each exports `{ id, name, category, globals, match(request) }` |
| `src/browser.js` | Everything that drives Chromium: page capture, consent flows, redirect check, simulate |
| `src/checks/` | Pure functions from captured pages to findings, one file per check |
| `src/rules.js` | Every rule: id, severity, title, why, and fixes for GTM, hard-coded and WordPress |
| `src/report/` | Terminal, JSON, Markdown, HTML and SARIF output |
| `test/fixtures/` | Fixture pages served by `test/helpers/server.js` |
| `test/stubs/` | Fake vendor libraries; tests never contact a real ad platform |

## Adding a vendor

1. Add `src/detectors/<vendor>.js` and register it in `src/detectors/index.js`.
2. Add unit tests to `test/detectors.test.js` with real request URLs from the vendor (IDs replaced).
3. Add a stub to `test/stubs/` and a line to `test/fixtures/vendors.html` so the browser tests cover it.
4. Add the vendor id to the enum in `schema/signalflag.config.schema.json`.

## Adding a rule

1. Add it to `src/rules.js` with a why line and all three fixes.
2. Emit it from a check in `src/checks/` and add a test.
3. Run `node scripts/gen-rules-doc.js` to update `docs/rules.md` and the README table.

## Style

- Plain, specific language in messages and docs. No hype words and no em dashes; `npm run lint` checks.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- No telemetry, and no network calls except to pages the user names.
