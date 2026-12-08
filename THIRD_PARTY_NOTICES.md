# Third-party notices

Glucompass's meter drivers are independent TypeScript implementations. Their
packet formats, commands and record layouts follow these open-source projects:

- **GlucoRx driver** in [Tidepool uploader](https://github.com/tidepool-org/uploader)
  (`src/utils/glucorxProtocol.ts`). BSD-2-Clause, Copyright (c) 2022 Tidepool Project.
  Redistributions must retain that copyright notice and the BSD-2-Clause licence text.
- **FreeStyle protocol** from [glucometerutils](https://github.com/glucometers-tech/glucometerutils)
  (MIT) and [freestyle-hid](https://github.com/glucometers-tech/freestyle-hid)
  (Apache-2.0), with the specification at https://protocols.glucometers.tech/abbott
  (`src/utils/freestyleProtocol.ts`).

The npm packages bundled into the app are covered by their own licences, which
are listed in each package under `node_modules`.
