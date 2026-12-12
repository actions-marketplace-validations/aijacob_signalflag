---
description: Compare tracking on a URL with the saved baseline and report tags or events that disappeared
argument-hint: <url> [--baseline signalflag.baseline.json]
allowed-tools: Bash(npx signalflag:*), Bash(npx playwright install chromium), Read
---

Check for tracking regressions on: $ARGUMENTS

1. If `signalflag.baseline.json` (or the file passed with `--baseline`) does not exist, explain that a baseline is needed and offer to create one from a known-good URL with:

   ```
   npx signalflag snapshot <known-good url>
   ```

   Do not create the baseline from the URL under test unless the user says that version is correct.

2. Otherwise run:

   ```
   npx signalflag diff $ARGUMENTS --json signalflag-diff.json --html signalflag-diff.html
   ```

3. Read `signalflag-diff.json`. Report each `diff/tag-missing` and `diff/event-missing` finding first: which tag or event, on which page. Then dataLayer events that disappeared, then anything new (`diff/tag-added`).

4. Suggest where to look: the template or layout that changed, the GTM container version, or the plugin update in this release.

5. If the change is intended, tell the user that `npx signalflag snapshot <url>` updates the baseline.
