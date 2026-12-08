# Installing

Glucompass is built for Linux (Debian and Ubuntu based systems, including Linux Mint) as a `.deb` package, with an AppImage and a Flatpak also available (see below).

1. Download `glucompass_<version>_amd64.deb` from the [releases page](https://github.com/FireFoxx150/Glucompass/releases).
2. Install it:

   ```bash
   sudo apt install ./glucompass_<version>_amd64.deb
   ```

3. Start **Glucompass** from your applications menu, or run `glucompass`.

To update, install the newer `.deb` the same way. Your data stays in place. To remove the app, run `sudo apt remove glucompass`.

The package also installs a udev rule so your user can open supported USB meters, and a manual page (`man glucompass`).

## AppImage or Flatpak instead

Each release also has two other downloads, for systems that aren't Debian based or if you prefer them.

**AppImage** (runs without installing):

```bash
chmod +x Glucompass-<version>.AppImage
./Glucompass-<version>.AppImage
```

If it won't start, your system may need the FUSE 2 library (on Ubuntu 24.04 and Mint 22: `sudo apt install libfuse2t64`).

**Flatpak:**

```bash
flatpak install --user Glucompass-<version>-x86_64.flatpak
flatpak run io.github.firefoxx150.glucompass
```

The Flatpak runs sandboxed with no network access. To remove it: `flatpak uninstall io.github.firefoxx150.glucompass`.

**USB meters with these two:** they can't install the udev rule the `.deb` does. Download [70-glucompass-meters.rules](https://github.com/FireFoxx150/Glucompass/blob/main/build/udev/70-glucompass-meters.rules), then:

```bash
sudo cp 70-glucompass-meters.rules /etc/udev/rules.d/
sudo udevadm control --reload && sudo udevadm trigger
```

Unplug and replug the meter afterwards. Both builds were tested with a GlucoRx HCT. Other meters haven't been tried with them.

## Where your data lives

In `~/.config/Glucompass` (for the Flatpak, `~/.var/app/io.github.firefoxx150.glucompass/config/Glucompass`). Removing the app does not delete it. See [Privacy and security](Privacy-and-security) for erasing it.
