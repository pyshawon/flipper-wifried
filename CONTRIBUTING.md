# Contributing to WiFried

Thanks for helping! This project is educational: it teaches how Wi-Fi and Bluetooth
recon works using hardware you own. Contributions must keep it that way.

## Ground rules

1. **Authorized use only.** Features must be usable for learning on your own
   equipment or with written permission. We will not merge features whose main
   purpose is to attack people or networks without consent (for example, mass
   "target everything" attacks, credential-harvesting templates that imitate real
   brands, or ways to hide activity from network owners).
2. **Keep the guardrails.** Network tests in the Lab only target networks marked as
   "My lab", and every Lab run needs consent, auto-stops and is logged. Pull requests
   that remove or bypass these will be closed.
3. **Be kind.** Everyone here follows our [Code of Conduct](CODE_OF_CONDUCT.md).

## Before you open an issue

- Search [existing issues](https://github.com/pyshawon/flipper-wifried/issues) first.
- Use the right template: **Bug report**, **Feature request**, or **Hardware support**.
- Include your Flipper firmware (e.g. `Unleashed unlshd-095`), board and board firmware
  (e.g. `Scout Lite, Marauder v1.18.0`), phone model and Android version (or browser), and the WiFried version.
- Questions and "how do I…" go to **Discussions**, not issues.
- **Security problems:** do not open a public issue. See [SECURITY.md](SECURITY.md).

## Development setup

| Part | Path | Tooling |
|---|---|---|
| Flipper bridge app | `firmware/wifried_bridge/` | [`ufbt`](https://github.com/flipperdevices/flipperzero-ufbt) |
| Android app | `app/` | Node.js 22+, JDK 21, Android SDK (API 36) |

```sh
# Build and launch the Flipper app (Flipper connected over USB)
pipx install ufbt
cd firmware/wifried_bridge
ufbt update --hw-target=f7 --url=<SDK zip for your firmware>
ufbt launch

# App: install, test, type check, lint, build a debug APK
cd app
npm ci
npm test && npx tsc -b && npm run lint
npm run dev           # browser dev server (Web Bluetooth needs localhost or HTTPS)
npm run android:apk   # android/app/build/outputs/apk/debug/app-debug.apk
```

## Pull requests

1. Fork, then create a branch: `feat/short-name` or `fix/short-name`.
2. Keep changes focused: one feature or fix per PR.
3. Keep it simple. Small, readable code beats clever code.
4. Test on real hardware when you touch the bridge or the BLE layer, and say what you tested in the PR.
5. Update docs (`README.md`, `docs/`) when behaviour changes.
6. Commit messages: imperative mood, e.g. `Add AirTag detector panel`.
7. CI must pass: app tests, type check, lint, debug APK build and the Flipper app build.
8. Add a line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) for user-visible changes.

By contributing you agree that your work is released under the [MIT License](LICENSE).
