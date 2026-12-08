# Glucompass — Clinical Glucose & Insulin Monitor

[![License: MIT](https://img.shields.io/github/license/FireFoxx150/Glucompass)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/FireFoxx150/Glucompass)](https://github.com/FireFoxx150/Glucompass/releases/latest)
[![CI](https://github.com/FireFoxx150/Glucompass/actions/workflows/ci.yml/badge.svg)](https://github.com/FireFoxx150/Glucompass/actions/workflows/ci.yml)
[![Security policy](https://img.shields.io/badge/security-policy-blue)](SECURITY.md)

A local-first blood glucose and insulin diary for UK patients and clinicians: meter sync (Bluetooth, USB, serial), CSV import from mobile apps, NICE-aligned metrics (time in range, GMI, variability), and GP report export. Units are your choice: blood glucose in mmol/L or mg/dL, HbA1c in mmol/mol or %, weight in kg or lb, and dates and times follow your system's regional format.

All data stays on your computer. Nothing is sent to a server: the desktop app refuses every network request that is not its own files, so it could not send your data out even if it tried. Turn on the **app lock** (Patients & Backup) to encrypt the stored data with a passphrase (AES-256-GCM); the app then asks for it at start and after 15 minutes idle. A forgotten passphrase cannot be recovered, so keep an encrypted backup (also AES-256-GCM, exported from the same place).

What the lock does not cover: someone who can run code as you while the app is open, or a keylogger. Old plain copies of your data may linger in the browser storage's database files until they are overwritten, so full-disk encryption is still recommended.

> **A diary and reporting tool, not a medical device.** Glucompass records and summarises your readings and doses. It does not calculate, suggest or recommend insulin doses, and nothing in it replaces advice from your diabetes team.

## Screenshots

All screenshots use made-up demo data.

![Overview in light mode](docs/images/overview-light.png)

| | |
| --- | --- |
| ![Overview in dark mode](docs/images/overview-dark.png) | ![Logbook](docs/images/logbook.png) |
| ![Device sync](docs/images/device-sync.png) | ![CSV import](docs/images/csv-import.png) |

![GP report](docs/images/gp-report.png)

## Run locally

Prerequisites: [Bun](https://bun.sh) (or Node.js 22+).

```bash
bun install
bun run dev      # http://localhost:3000
bun run test     # unit tests
bun run lint     # type-check
bun run build    # production build in dist/
```

## Desktop app (Linux .deb)

The desktop build wraps the site in Electron, which gives it Chromium's Bluetooth, Serial and USB support for meter sync without needing a browser.

```bash
bun run electron    # build the site and run it in Electron
bun run dist:deb    # build release/glucompass_<version>_amd64.deb
sudo apt install ./release/glucompass_0.1.7_amd64.deb
```

Notes:
- Reading a USB or serial meter on Linux may need your user in the `dialout` group (`sudo usermod -aG dialout $USER`, then log out and in).
- Supported USB meters: GlucoRx Nexus / Nexus Mini / Ultra / Go / HCT (tested on an HCT) and Abbott FreeStyle Precision Neo / Optium Neo (experimental, simulated tests only). The `.deb` installs a udev rule so your user can open them; replug the meter after installing.
- Bluetooth meters need BlueZ running and the Bluetooth adapter switched on.

### AppImage and Flatpak

Each [release](https://github.com/FireFoxx150/Glucompass/releases) also has an AppImage and a Flatpak:

```bash
chmod +x Glucompass-<version>.AppImage && ./Glucompass-<version>.AppImage
flatpak install --user Glucompass-<version>-x86_64.flatpak && flatpak run io.github.firefoxx150.glucompass
```

Neither can install the udev rule, so for a USB meter copy [`build/udev/70-glucompass-meters.rules`](build/udev/70-glucompass-meters.rules) to `/etc/udev/rules.d/`, run `sudo udevadm control --reload && sudo udevadm trigger`, and replug the meter. Both were tested with a GlucoRx HCT. The Flatpak has no network access. Build them yourself with `bun run dist:appimage` and `bun run dist:flatpak`.

## Documentation

- [User wiki](https://github.com/FireFoxx150/Glucompass/wiki): installing, logging, meters, imports, reports, backups and troubleshooting
- [Development guide](docs/development.md), [contributing](CONTRIBUTING.md) and [releasing](RELEASING.md)
- [Privacy notice](PRIVACY.md), [security policy](SECURITY.md) and [code of conduct](CODE_OF_CONDUCT.md)
- `man glucompass` after installing the `.deb`

## Licence

MIT. See [LICENSE](LICENSE). Credits for the open-source projects the meter drivers follow are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
