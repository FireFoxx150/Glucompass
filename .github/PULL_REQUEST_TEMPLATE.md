## What this changes

<!-- A short summary. Link the issue it fixes, if there is one. -->

## Checklist

- [ ] `bun run lint` and `bun run test` pass.
- [ ] New or changed clinical logic (doses, insulin on board, thresholds, unit conversion) has a test.
- [ ] New meter drivers have tests against a simulated meter and say in the UI whether they were tested on real hardware.
- [ ] Packaging changes were built with `bun run dist:deb` and the `.deb` contents checked.
- [ ] No real health data in code, tests, screenshots or fixtures.
