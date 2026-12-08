# Releasing Glucompass

Publishing a release is public. Do each step that publishes only with the maintainer's go-ahead.

## Every release

1. Pick the next version. Bump `version` in `package.json` and the `.deb` filename in `README.md`. A package with the same version won't reinstall, so always bump it.
2. Run `bun run lint` and `bun run test`.
3. Run `bun run dist:deb`. The package is `release/glucompass_<version>_amd64.deb`.
4. Check it: `dpkg-deb -f release/glucompass_<version>_amd64.deb Version License` and `dpkg-deb -c ... | grep rules` (the udev rules must be there).
5. Install it on a machine and open the app: `sudo apt install ./release/glucompass_<version>_amd64.deb`. Try a meter sync, a CSV import and the Excel export.
6. Commit the bump and push to `main`.

## GitHub release

The `.deb` is over 100 MB, so it goes on the release as an asset and never into the repository (`release/` is git-ignored).

```bash
gh release create vX.Y.Z release/glucompass_X.Y.Z_amd64.deb \
  --repo FireFoxx150/Glucompass --target main --title "Glucompass X.Y.Z" --notes-file NOTES.md
```

The notes should give the install command, the not-a-medical-device warning, and what changed since the last release. Flag anything experimental.

Afterwards, check `gh release view vX.Y.Z` shows the asset as uploaded.

## Taking a release down

`gh release delete vX.Y.Z --yes` removes the release and its asset. It leaves the git tag, so also run `git push origin :refs/tags/vX.Y.Z` if the tag should go too.

## Not yet done

- No CI builds or checks releases.
- Releases are not signed, and there are no checksums. Add `SHA256SUMS` if people start relying on downloads.
