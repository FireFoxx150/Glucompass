# Installing

Glucompass is built for Linux (Debian and Ubuntu based systems, including Linux Mint) as a `.deb` package.

1. Download `glucompass_<version>_amd64.deb` from the [releases page](https://github.com/FireFoxx150/Glucompass/releases).
2. Install it:

   ```bash
   sudo apt install ./glucompass_<version>_amd64.deb
   ```

3. Start **Glucompass** from your applications menu, or run `glucompass`.

To update, install the newer `.deb` the same way. Your data stays in place. To remove the app, run `sudo apt remove glucompass`.

The package also installs a udev rule so your user can open supported USB meters, and a manual page (`man glucompass`).

## Where your data lives

In `~/.config/Glucompass`. Removing the app does not delete it. See [Privacy and security](Privacy-and-security) for erasing it.
