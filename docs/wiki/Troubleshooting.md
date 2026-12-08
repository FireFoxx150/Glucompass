# Troubleshooting

## The meter is not found

- Check the cable and that the meter is in USB or PC mode.
- After installing Glucompass, **unplug and replug the meter** so the new udev rule applies.
- For USB-to-serial cables, make sure your user is in the `dialout` group (`sudo usermod -aG dialout $USER`, then log out and back in).
- Only certain meters are supported. See [Connecting a meter](Connecting-a-meter).

## Bluetooth is unavailable

BlueZ must be running (`systemctl status bluetooth`) and the adapter switched on.

## My glucose numbers look wrong after importing

Check the **glucose unit** on the CSV import page. A file in mg/dL read as mmol/L, or the other way round, is the usual cause.

## Dates are the wrong way round

Ambiguous dates follow your system's date order. If your system region is not the one the file was made in, the preview shows the problem before you import. Change your region, or fix the file's dates.

## "Wrong passphrase"

Passphrases are case sensitive. If you cannot remember it, the data cannot be recovered. Use **Erase data on this device** on the lock screen and restore from a backup.

## The app shows "could not be loaded" or a storage warning

A copy of the unreadable data may have been kept for recovery. Do not delete `~/.config/Glucompass`. Open an issue and say what the message says.

## A save fails

The browser storage may be full or blocked. Export a backup first, then free space.

## Still stuck

Open an issue at https://github.com/FireFoxx150/Glucompass/issues. **Do not paste real health data** into an issue.
