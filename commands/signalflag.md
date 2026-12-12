---
description: Audit marketing tracking (Meta Pixel, GA4, GTM, TikTok and more) on a URL
argument-hint: <url> [--expect meta:ID] [--sitemap URL] [--consent all]
allowed-tools: Bash(npx signalflag:*), Bash(npx playwright install chromium), Read, Grep, Glob, Edit
---

Audit the tracking on: $ARGUMENTS

1. Run:

   ```
   npx signalflag $ARGUMENTS --json signalflag-report.json --html signalflag-report.html
   ```

   If it fails because Chromium is missing, run `npx playwright install chromium` and try again. Exit code 1 means findings, not a crash. Exit code 2 is a tool error; read stderr.

2. Read `signalflag-report.json`. Start with `summary`, then `findings` (errors first).

3. Explain the results in plain words: which tags fire on which pages, what is wrong, and why it costs money or data. Group findings that share a cause.

4. For each error, propose the fix. Check how the tag is installed first: search the codebase for the pixel or measurement ID. If it is in the code, offer to make the change. If it lives in GTM or a WordPress plugin, give exact steps.

5. Point to `signalflag-report.html` for the full report with the tag matrix and timeline.

Do not use `--simulate` unless the user explicitly asks for it and names the domain; then pass `--confirm-domain` with that domain. The server side of Meta CAPI cannot be seen from a browser; say so if CAPI comes up.
