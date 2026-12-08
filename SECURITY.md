# Security policy

## Supported versions

Only the latest release receives fixes. Please update before reporting.

## Reporting a vulnerability

Please do not open a public issue with exploit details.

1. Use **Security → Report a vulnerability** on this repository's GitHub page. This opens a private report that only the maintainer can see.
2. If that option is not available, open a public issue that says you have a security report and asks for a private way to send it. Leave out technical details until a private channel is agreed.

Include the Glucompass version, what you did, what you expected, and what happened. This is a small personal project, so please allow some time for a reply.

## What is in scope

- Anything that could expose or corrupt stored health data: backup encryption and restore, local storage handling, CSV and Excel import and export.
- The desktop app: the Electron shell, its content security policy, and the USB, serial and Bluetooth device access.
- Anything that could make a reading, unit conversion or summary figure show a wrong value, such as a mg/dL value read as mmol/L. Please report these even if they are not security issues in the usual sense.

## Good to know

- Glucompass is local-first. It has no server and sends no data over the network. Data lives in the app's local storage on your own computer, and encrypted backups use AES-256-GCM with a key derived from your passphrase.
- Data in local storage is not encrypted at rest. Anyone with access to your user account can read it.
- Glucompass is not a medical device. Check every dose against your clinician's advice.
- The FreeStyle USB driver is experimental and has not been tested on a real meter.
