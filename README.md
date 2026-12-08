# Glucompass — Clinical Glucose & Insulin Monitor

A local-first blood glucose and insulin diary for UK patients and clinicians: meter sync (Bluetooth, USB, serial), CSV import from mobile apps, NICE-aligned metrics (time in range, GMI, variability), and GP report export. Units are your choice: blood glucose in mmol/L or mg/dL, HbA1c in mmol/mol or %, weight in kg or lb, and dates and times follow your system's regional format.

All data stays in your browser's storage. Nothing is sent to a server. Encrypted backups (AES-256-GCM) can be exported and restored from the app.

> **Not a medical device.** The bolus calculator and insulin-on-board figures are a guide only. Check every dose against your clinician's advice before injecting.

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

## Documentation

- [Development guide](docs/development.md), [contributing](CONTRIBUTING.md) and [releasing](RELEASING.md)
- [Security policy](SECURITY.md) and [code of conduct](CODE_OF_CONDUCT.md)
- `man glucompass` after installing the `.deb`

## Licence

MIT. See [LICENSE](LICENSE). Credits for the open-source projects the meter drivers follow are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
