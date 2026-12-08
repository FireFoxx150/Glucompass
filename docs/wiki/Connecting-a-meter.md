# Connecting a meter

Open **Device Sync**. The page shows which connection types your system supports.

## USB meters read directly

| Meter | Status |
|---|---|
| GlucoRx Nexus, Nexus Mini, Ultra, Go, HCT | Works. Tested on an HCT. |
| Abbott FreeStyle Precision Neo, Optium Neo | **Experimental.** Built from open specifications and tested only with simulated meters. Not yet tried on a real meter. |

1. Plug the meter in and switch it to its USB or PC mode.
2. Press the button for your meter family on Device Sync.
3. Choose the device in the picker if it asks.

The `.deb` installs a udev rule so your user can open these meters. **Unplug and replug the meter after installing.**

Readings arrive at full precision, so a value shown as 108 mg/dL on the meter is stored and shown as 108 mg/dL.

## Serial and USB cables

USB-to-serial data cables (CareSens, GlucoRx FTDI and similar) use **Web Serial**. Pick the baud rate (often 9600), connect, and Glucompass reads the lines the meter sends. You may need to join the `dialout` group:

```bash
sudo usermod -aG dialout $USER
```

Then log out and back in.

## Bluetooth meters

Glucompass can talk to Bluetooth meters that follow the standard Glucose Profile. BlueZ must be running and the Bluetooth adapter switched on. Put the meter in pairing mode, press **Pair & Download via Bluetooth** and choose it from the list. Treat this as experimental unless your model is confirmed in the [README](https://github.com/FireFoxx150/Glucompass#readme).

## Duplicates

Reading the same meter twice does not create duplicate entries. Glucompass matches on the time, glucose and doses.

## If it does not work

See [Troubleshooting](Troubleshooting).
