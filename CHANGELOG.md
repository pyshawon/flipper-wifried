# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.1] - 2026-12-09

### Changed

- Reworded in-app text in the Lab and Detect screens and one error message to drop
  em-dashes. No behaviour changes; the Flipper bridge app is unchanged (still 1.0).

## [1.0.0] - 2026-12-09

First public release.

### Added

- **Android app** (`app/`), rebuilt with Capacitor 8, React 19 and TypeScript. Installs on
  Android 7.0 (API 24) and newer as a single universal APK, signed for release.
- Native Bluetooth LE connection to the Flipper with in-app device picker, PIN pairing and
  automatic reconnect.
- **Scan**: live Wi-Fi network list with signal, channel, security and a channel chart.
- **Drive**: wardriving with GPS track and WiGLE CSV export through the Android share sheet.
- **Detect**: listen-only detectors for Bluetooth devices, AirTags, iBeacons, Flippers, card
  skimmers, deauth attacks, probe requests, Pwnagotchis, Wi-Fi Pineapples, Karma attacks
  and drones (Remote ID).
- **Lab**: tests for networks you mark as your own: PMKID capture, handshake capture,
  disconnect test with optional single-device target, rogue portal and evil-twin beacon,
  with a manual channel picker. Consent-gated broadcast tools: fake network flood,
  Rickroll beacons and Bluetooth pairing spam. Every run auto-stops and is logged.
- **More**: board info and settings, SD card browser, raw command console, author and
  about sections.
- **WiFried Bridge** Flipper app (`firmware/wifried_bridge/`) 1.0: BLE serial to GPIO UART
  bridge for ESP32 Marauder boards.
- CI for unit tests, type check, lint, debug APK and `.fap` builds; tag-driven release
  workflow publishing the signed APK, `.fap` and `SHA256SUMS`.

### Removed

- The earlier browser-only PWA (`dashboard/`), replaced by the Android app.

[Unreleased]: https://github.com/pyshawon/flipper-wifried/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/pyshawon/flipper-wifried/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/pyshawon/flipper-wifried/releases/tag/v1.0.0
