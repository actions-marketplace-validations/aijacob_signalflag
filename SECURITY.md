# Security policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Email Athul Iyju Jacob at aijacob@oldport.ae with a description, steps to reproduce and the version you used. You will get a reply within five working days.

## Scope

Reports that matter most:

- Any way `--simulate` can send a real form submission, navigation or tracking beacon, or act on a domain that was not confirmed.
- Any way signalflag contacts a host the user did not point it at, other than what the audited pages themselves load.
- Script injection through the HTML report (it must escape everything taken from audited pages).
- Problems in the GitHub Action that could leak the token or run untrusted input as code.

## Supported versions

Security fixes go into the latest release.
