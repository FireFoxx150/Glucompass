# Development

## Build and run

- `bun install` installs everything. All packages are dev dependencies, because the app ships as a built bundle.
- `bun run dev` serves the web app at http://localhost:3000 with hot reload.
- `bun run build` writes the production site to `dist/`.
- `bun run electron` builds, then opens the desktop app from the source tree.
- `bun run dist:deb` builds `release/glucompass_<version>_amd64.deb` with electron-builder.

## Checks

- `bun run lint` runs `tsc --noEmit`.
- `bun run test` runs the Vitest suite once. Run a single file with `bun run test src/utils/personalTools.test.ts`.
- There is no CI yet. Run both commands before every commit.

## Repository layout

- `src/App.tsx`: app shell, workspace loading and saving, backup and restore wiring.
- `src/components/`: one file per screen (`OverviewView`, `LogbookView`, `DeviceSyncView`, `CsvImportView`, `GpReportView`) plus shared pieces.
- `src/utils/`: all the logic, so it can be tested without the UI.
  - `ukClinical.ts`, `glucoseThresholds.ts`: unit conversion, time in range, GMI, variability.
  - `personalTools.ts`: the saved meal library.
  - `backupCrypto.ts`, `workspaceValidation.ts`, `restoreSnapshot.ts`: encrypted backups and restore.
  - `glucorxProtocol.ts`, `freestyleProtocol.ts`: meter drivers. `glucorxHid.ts` and `freestyleHid.ts` connect them to WebHID.
  - `csvImporter.ts`, `singleValueExport.ts`: CSV import.
  - `csvExport.ts`, `excelExport.ts`: exports.
- `electron/main.cjs`: the desktop shell. It serves `dist/` from a fixed `app://glucompass` origin, applies a strict content security policy and provides the device pickers.
- `build/`: icons, the udev rules (`build/udev/`) and the man page (`build/man/`).
- `docs/images/`: README screenshots.

## Data and storage

Data lives in the browser storage of the Electron profile (`~/.config/Glucompass`). The storage keys keep their old `diabass_uk_` prefix and the backup format IDs `DIABASS_UK_LOCAL_V1` and `DIABASS_UK_ENCRYPTED_V1` on purpose, so existing data and backups still load. Do not rename them.

## Privacy and the app lock

- `electron/netPolicy.cjs` cancels every request that is not `app://glucompass`, `blob:`, `data:` or a file inside `dist/`, on top of the CSP. A new feature that needs the network must not be added without changing this on purpose. `netPolicy.test.ts` covers it.
- `src/utils/secureStore.ts` is the optional app lock. When on, the workspaces key holds a `GLUCOMPASS_LOCKED_V1` envelope (PBKDF2-SHA256 600,000 rounds, AES-256-GCM, fresh IV per save); the key lives in memory only. `App.tsx` shows `LockScreen` until it is unlocked, writes saves through `saveEncrypted`, and locks after 15 minutes idle. While locked-capable, the pre-restore snapshot is kept in memory, never in storage. Do not add another place that writes health data to storage in plain form.

## No dose calculation

Glucompass deliberately has no bolus calculator, insulin-on-board, correction-factor or titration features. Software that calculates or recommends insulin doses is generally regulated as a medical device (UK MHRA, EU MDR, US FDA), and this project is a diary and reporting tool. Do not add dose suggestions, even as hints, without regulatory advice. Older saved data may hold ratio settings (`icrGramsPerUnit` and similar); they are dropped when loaded (`workspaceValidation.ts`).

## Units

Everything is stored in mmol/L (glucose and correction factors), kg and grams. The units setting only changes what is shown, typed and exported. All conversion lives in `src/utils/units.ts`; use `formatGlucose`, `formatWeight` and `formatHba1c` to show values and `GlucoseInput` or `parseGlucoseInput` to read them, never a bare `toFixed(1)` with a hard-coded unit.

- Meter drivers and the CSV importer convert mg/dL with `mgDlToMmolExact`, with no rounding, so a reading turns back into the exact number the meter showed. Duplicate checks (`entryFingerprint`) compare at 0.1 mmol/L so older rounded entries still match.
- Typed glucose is checked against a plausible range for the chosen unit and refused if it is outside, so a mmol/L number is never read as mg/dL or the other way round.
- `App.tsx` keys the main content on the unit choice, so the plain formatting functions are re-run when it changes.
- `unitsPrecision.test.ts` checks the unit-mix-up refusals, the thresholds and the full-precision round trip.

## Adding a meter driver

1. Write the protocol against a small transport interface (see `HidTransport` in `glucorxProtocol.ts`) so a fake meter can drive it in tests.
2. Convert to mmol/L with `mgDlToMmolExact` and clamp HI and LO readings with a note.
3. Add a WebHID or Web Serial wrapper, a button in `DeviceSyncView.tsx`, and an entry in `meterProtocols.ts`.
4. For a USB HID meter, add its vendor and product ID to `build/udev/70-glucompass-meters.rules`.
5. Mark it experimental until it has read a real meter, and credit any source in `THIRD_PARTY_NOTICES.md`.

## Screenshots

README screenshots use made-up data only. Run the desktop app with a throwaway profile (`--user-data-dir`) and `--remote-debugging-port`, seed demo data, then capture each screen. Never use real readings.

## Releases

See [RELEASING.md](../RELEASING.md).
