# Contributing to Glucompass

Thank you for helping. Glucompass is a local-first glucose and insulin diary for Linux, built with React, Vite and Electron. Please read the [Code of Conduct](CODE_OF_CONDUCT.md) before you take part.

It is not a medical device. Anything that changes a dose, an insulin-on-board figure, a glucose threshold or a unit conversion needs extra care and a test.

## Running from source

```bash
bun install
bun run dev        # the web app at http://localhost:3000
bun run electron   # build, then open the desktop app
```

USB and Bluetooth meters need the desktop app (or a Chromium-based browser) and, on Linux, the udev rules in `build/udev/`.

## Before you open a pull request

- Run `bun run lint` and `bun run test`. Both must pass.
- Add a test for new logic. Clinical logic and meter drivers always need one.
- A new meter driver must say clearly in the UI whether it has been tested on real hardware. Until it has, label it **experimental**.
- If you change packaging, build with `bun run dist:deb` and check the contents with `dpkg-deb -c`.
- Open your pull request from a branch. Don't commit to `main`.

## Health data

Never commit real health data: readings, doses, NHS numbers, names or dates of birth. Tests and screenshots use made-up values. See `src/utils/testFixtures.ts` for the fixtures.

## Conventions

- TypeScript with strict checking. Keep changes small and in the style of the surrounding code.
- Glucose is stored in mmol/L. Convert at the edge, in the importer or the driver.
- Meter drivers take a small transport interface so they can be tested without hardware. See `src/utils/glucorxProtocol.ts` and `freestyleProtocol.ts`.
- Credit any open-source project a driver follows in `THIRD_PARTY_NOTICES.md`.

## Licence

By contributing you agree that your work is released under the [MIT licence](LICENSE).
