# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Report privately through GitHub:
**Security → Report a vulnerability** on
[this repository](https://github.com/pyshawon/flipper-wifried/security/advisories/new).

Include:
- what is affected (Flipper bridge app, Android app, or docs),
- steps to reproduce,
- the impact you expect.

You will get a reply within 7 days. Please give us a reasonable time to fix the
issue before disclosing it publicly. We credit reporters unless you ask us not to.

## In scope

- The Flipper bridge app (`firmware/`), e.g. a way to connect without pairing,
  crash the Flipper over Bluetooth, or reach the board without the PIN.
- The Android app (`app/`), e.g. script injection through network names or
  board output, bypassing the "My lab" target allowlist or the consent gate, or
  exported files leaking more than the user chose to share.

## Out of scope

- Weaknesses in Wi-Fi or Bluetooth protocols themselves (that is what the tool teaches).
- Issues in Marauder, Flipper firmware, Capacitor, Android or browsers: report those upstream.
- Misuse of the tool by its operator.

## Supported versions

Only the latest release receives fixes.
