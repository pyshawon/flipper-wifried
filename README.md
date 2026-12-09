# WiFried

[![CI](https://github.com/pyshawon/flipper-wifried/actions/workflows/ci.yml/badge.svg)](https://github.com/pyshawon/flipper-wifried/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/pyshawon/flipper-wifried)](https://github.com/pyshawon/flipper-wifried/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Control an ESP32 Marauder Wi-Fi board on your Flipper Zero from an Android phone, over
Bluetooth. No cables, no laptop, and no custom firmware on the board.

> [!WARNING]
> **For learning on equipment you own, or have written permission to test.**
> WiFried includes Wi-Fi and Bluetooth attack tools (deauthentication, handshake and PMKID
> capture, rogue portals, beacon and BLE spam). Using them against networks or devices you
> do not own or are not authorized to test is illegal in most countries, and can disrupt
> other people's connections and emergency calls. You alone are responsible for how you use
> this software. See [Legal and ethical use](#legal-and-ethical-use).

## Video guide

<p align="center">
  <a href="docs/media/wifried-guide.mp4"><img src="docs/media/video-thumb.png" width="320" alt="WiFried video guide"></a>
  <br>
  <a href="docs/media/wifried-guide.mp4"><b>▶ Watch the 5-minute tour of every screen</b></a>
</p>

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/01-home.png" width="200" alt="Home screen"><br><sub>Home</sub></td>
    <td align="center"><img src="docs/screenshots/02-scan-live.png" width="200" alt="Live Wi-Fi scan"><br><sub>Scan: live channels</sub></td>
    <td align="center"><img src="docs/screenshots/03-scan-airspace-report.png" width="200" alt="Airspace report"><br><sub>Scan: airspace report</sub></td>
    <td align="center"><img src="docs/screenshots/04-drive-wardrive.png" width="200" alt="Wardriving with GPS"><br><sub>Drive: wardrive with GPS</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/05-detect-bluetooth.png" width="200" alt="Bluetooth detector"><br><sub>Detect: Bluetooth</sub></td>
    <td align="center"><img src="docs/screenshots/06-detect-drones.png" width="200" alt="Drone Remote ID detector"><br><sub>Detect: drones</sub></td>
    <td align="center"><img src="docs/screenshots/07-lab-consent.png" width="200" alt="Lab consent"><br><sub>Lab: consent first</sub></td>
    <td align="center"><img src="docs/screenshots/08-lab-test-confirm.png" width="200" alt="Lab test confirmation"><br><sub>Lab: test explained</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/09-lab-broadcast-warning.png" width="200" alt="Broadcast tool warning"><br><sub>Lab: broadcast warning</sub></td>
    <td align="center"><img src="docs/screenshots/10-more-board.png" width="200" alt="Board info and settings"><br><sub>More: board and settings</sub></td>
    <td align="center"><img src="docs/screenshots/11-light-mode.png" width="200" alt="Light mode"><br><sub>Light mode</sub></td>
    <td align="center"><img src="docs/screenshots/12-console-about.png" width="200" alt="Console and about"><br><sub>Console and about</sub></td>
  </tr>
</table>

## How it works

```
   ┌──────────────┐   Bluetooth LE    ┌──────────────┐   UART 115200    ┌──────────────┐
   │ Android phone│ ◀───────────────▶ │ Flipper Zero │ ◀──────────────▶ │  Wi-Fi board │
   │ WiFried app  │  paired, encrypted│ WiFried      │  GPIO pins 13/14 │  Marauder    │
   │ (app/)       │                   │ Bridge (.fap)│                  │  firmware    │
   └──────────────┘                   └──────────────┘                  └──────────────┘
     you tap Scan  ──── "scanall" ───▶  passes bytes  ──── "scanall" ───▶  listens on air
     list updates  ◀─── results ──────  passes bytes  ◀─── results ─────  prints lines
```

The phone app does all the work you see. The Flipper only passes bytes between Bluetooth
and its GPIO header, and the board runs its normal
[Marauder](https://github.com/justcallmekoko/ESP32Marauder) firmware.

## How it is built

| Part | Path | Stack |
|---|---|---|
| Android app | [`app/`](app) | React 19 + TypeScript + Vite + Tailwind/shadcn UI, packaged as a native Android app with [Capacitor](https://capacitorjs.com) 8. Bluetooth LE through `@capacitor-community/bluetooth-le`. |
| Flipper bridge | [`firmware/wifried_bridge/`](firmware/wifried_bridge) | A small C app (`.fap`) that exposes a Nordic-UART-style BLE service and forwards bytes to the GPIO UART. Built with [`ufbt`](https://github.com/flipperdevices/flipperzero-ufbt). |

The same web code also runs in desktop or Android Chrome through Web Bluetooth, which is
handy for development (`npm run dev`).

## What you need

The two devices this project runs on: a Flipper Zero and an ESP32 Marauder board on its GPIO header.

<p align="center">
  <img src="docs/flipper-zero.svg" alt="Flipper Zero running the WiFried Bridge" width="47%">
  &nbsp;&nbsp;
  <img src="docs/scout-lite.svg" alt="PINGEQUA Scout Lite — ESP32 Marauder board with GPS" width="47%">
</p>
<p align="center"><sub><b>Flipper Zero</b> — runs the WiFried Bridge &nbsp;·&nbsp; <b>PINGEQUA Scout Lite</b> — ESP32-C5 Marauder + GPS, sits on the GPIO header</sub></p>

> The illustrations above are original schematic-style drawings, not product photos.

| Part | Required | Tested with |
|---|---|---|
| **Flipper Zero** | Firmware with app API 88 or newer, Bluetooth on | Unleashed `unlshd-095` |
| **Wi-Fi board** on the GPIO header | Any ESP32 board running **ESP32 Marauder** over UART (pins 13 TX / 14 RX, 115200 baud) | PINGEQUA **Scout Lite** (ESP32-C5), Marauder `v1.18.0` |
| **microSD card** in the board | Optional: wardriving logs, packet captures, portal logs | — |
| **GPS** on the board | Optional: wardriving positions | Scout Lite built-in GPS |
| **Android phone** | **Android 7.0 (API 24) or newer** with Bluetooth LE | Android 11 and Android 16 |

iPhone is not supported yet.

## Features

| Tab | What it does |
|---|---|
| **Scan** | Live list of nearby Wi-Fi networks with signal, channel and security, plus a channel chart. Tap a network for details or to add it to *My lab*. |
| **Drive** | Wardriving: logs networks with GPS positions to the board's SD card, shows a live track and exports a WiGLE-ready CSV. |
| **Detect** | Listen-only detectors: Bluetooth devices, AirTags, iBeacons, other Flippers, card skimmers, deauth attacks, probe requests, Pwnagotchis, Wi-Fi Pineapples, Karma attacks and drones (Remote ID). |
| **Lab** | Test your own Wi-Fi: PMKID capture, handshake capture, disconnect (deauth) test, rogue portal and evil-twin beacon, **only against networks you added to *My lab***. Plus consent-gated broadcast tools (fake network flood, Rickroll beacons, BLE pairing spam). Every run needs consent, stops automatically and is logged on the phone. |
| **More** | Board info and settings, SD card browser, raw command console, appearance, author and about. |

The board has one radio, so only one scan or test runs at a time.

## Install

### 1. Put the bridge app on the Flipper

Download `wifried_bridge.fap` from the [latest release](https://github.com/pyshawon/flipper-wifried/releases/latest)
and copy it to `SD card/apps/GPIO/` with qFlipper (or build it yourself, see
[Build from source](#build-from-source)).

The release `.fap` is built against the Unleashed `unlshd-095` SDK. If your firmware uses a
different app API version, build the `.fap` yourself against your firmware's SDK.

### 2. Install the Android app

Download `wifried-vX.Y.Z.apk` from the [latest release](https://github.com/pyshawon/flipper-wifried/releases/latest)
on your phone and open it. Android asks you to allow installs from your browser or file
manager the first time. You can check the download against `SHA256SUMS` in the release.

WiFried is distributed only through GitHub Releases, not through app stores.

### 3. Attach the board

Plug the Wi-Fi board onto the Flipper's GPIO header and screw on its antenna. If the board
asks for a mode at start-up, leave it on Marauder.

## First connection

1. On the Flipper, open **Apps → GPIO → WiFried Bridge**. It shows *Waiting for phone*.
2. In the app, tap **Find my Flipper** and pick **WiFry**.
3. Allow the **Nearby devices** permission (Android 12+) or **Location** (Android 11 and
   older, which Android needs for Bluetooth scanning; the app does not use your location
   for this).
4. **Pair both sides.** A 6-digit PIN appears on the Flipper. Check it matches the one on
   the phone and confirm on both. On some phones the pairing request goes to the
   notification shade; pull it down and accept it there.
5. The app shows the board's firmware and opens the Scan tab.

Next time there is no PIN: open the bridge on the Flipper and tap **Connect**. If the link
drops (out of range, bridge restarted), the app reconnects by itself.

## Build from source

### Android app

Requirements: Node.js 22+, JDK 21, Android SDK (API 36 platform). Set `ANDROID_HOME`.

```sh
cd app
npm ci
npm test            # unit tests
npx tsc -b          # type check
npm run lint        # oxlint
npm run dev         # web dev server; open in Chrome (Web Bluetooth needs localhost/HTTPS)
npm run android:apk # debug APK -> android/app/build/outputs/apk/debug/app-debug.apk
```

**Release APK.** The version comes from `app/package.json` (`versionName` = `1.2.3`,
`versionCode` = `10203`). Signing reads these environment variables or Gradle properties;
nothing secret lives in the repo:

| Variable | Meaning |
|---|---|
| `WIFRIED_KEYSTORE` | Path to your `.jks` keystore |
| `WIFRIED_KEYSTORE_PASSWORD` | Keystore password |
| `WIFRIED_KEY_ALIAS` | Key alias |
| `WIFRIED_KEY_PASSWORD` | Key password (optional, defaults to the keystore password) |

```sh
npm run android:release   # -> android/app/build/outputs/apk/release/app-release.apk
```

Without those variables the release build is produced unsigned
(`app-release-unsigned.apk`). The APK is universal (no ABI splits), `minSdk` 24 (Android
7.0, Capacitor 8's floor), `targetSdk` 36.

### Flipper app

You need [`ufbt`](https://github.com/flipperdevices/flipperzero-ufbt) and the SDK that
matches your Flipper firmware.

```sh
pipx install ufbt
cd firmware/wifried_bridge
ufbt update --hw-target=f7 --url=<SDK zip for your firmware>
ufbt            # builds dist/wifried_bridge.fap
ufbt launch     # installs and starts it on a Flipper connected over USB
```

### Releases

Pushing a tag `vX.Y.Z` (matching `app/package.json`) runs
[`release.yml`](.github/workflows/release.yml): it builds the signed APK and the `.fap`,
and publishes both with `SHA256SUMS` and the matching [CHANGELOG](CHANGELOG.md) section.

## Project layout

```
app/                       Android app (Capacitor + React)
  src/core/ble.js          Bluetooth transport (native plugin or Web Bluetooth)
  src/core/board.js        Marauder command queue and reply handling
  src/core/parsers.js      turns board output into data
  src/core/controller.js   app state, scans, lab runs
  src/screens/             Scan, Drive, Detect, Lab, More, Connect
  tests/                   unit tests (node --test)
  android/                 native Android project
firmware/wifried_bridge/   Flipper app: Bluetooth serial ⇄ GPIO UART
docs/                      illustrations
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| **WiFry** is not in the list | Open WiFried Bridge on the Flipper first. Turn Bluetooth on in the Flipper settings. |
| Pairing fails or times out | Accept the request on the phone (check the notification shade) **and** confirm on the Flipper. |
| Connected, but *No answer yet* | Check the board is fully seated on the header and running Marauder. |
| Scan finds nothing | Turn on **Hop channels** in More → Board settings. |
| A Lab test seems to do nothing | Only one task runs at a time. Stop the current scan or test first. |

## Legal and ethical use

- **Scan, Drive and Detect only listen.** They never transmit attacks.
- **Lab tests** run only against networks you add to *My lab* after confirming *This is my
  network*. The broadcast tools affect every device in range: use them only in a shielded
  or isolated lab you control.
- Deauthentication, handshake/PMKID capture, rogue access points and beacon/BLE spam
  against networks or devices you do not own or have written permission to test are
  illegal in most countries (for example under computer-misuse and radio-interference laws).
- Wardriving rules differ by country. Respect the privacy of the networks and people you
  log, and do not publish data that identifies them.
- This software is provided "as is", without warranty (see [LICENSE](LICENSE)). The
  authors accept no liability for misuse.

## Contributing

Bug reports, hardware reports and pull requests are welcome. Read
[CONTRIBUTING.md](CONTRIBUTING.md) first. For security problems, see [SECURITY.md](SECURITY.md).

## Author

**Shaid Hasan Shawon**
Senior Software Engineer & Cyber Security Researcher

[![LinkedIn](https://img.shields.io/badge/LinkedIn-pyshawon-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/pyshawon/)
[![GitHub](https://img.shields.io/badge/GitHub-pyshawon-181717?logo=github&logoColor=white)](https://github.com/pyshawon)

- LinkedIn — <https://www.linkedin.com/in/pyshawon/>
- GitHub — <https://github.com/pyshawon>

## Credits

- [ESP32 Marauder](https://github.com/justcallmekoko/ESP32Marauder) by justcallmekoko, the
  board firmware this app talks to.
- The [Flipper Zero](https://flipperzero.one) and
  [Unleashed](https://github.com/DarkFlippers/unleashed-firmware) firmware projects.
- [Capacitor](https://capacitorjs.com) and
  [capacitor-community/bluetooth-le](https://github.com/capacitor-community/bluetooth-le).

WiFried is not affiliated with Flipper Devices, PINGEQUA or the Marauder project.

## License

[MIT](LICENSE)
