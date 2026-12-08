# Privacy and security

The short version: **nothing leaves your computer.** The full text is in [PRIVACY.md](https://github.com/FireFoxx150/Glucompass/blob/main/PRIVACY.md).

## What Glucompass does and does not do

- No server, no account, no analytics, no update checks.
- The desktop app refuses every network request that is not to its own files, so it could not send your data out even if a bug tried to.
- The developer never receives your data, so is not a data controller for it. If a clinic uses Glucompass with patients' data, the clinic is the controller.

## App lock

Under **Patients & Backup**, *App lock* encrypts your stored data with a passphrase (at least 12 characters).

- AES-256-GCM, with the key derived from your passphrase by PBKDF2-SHA256 (600,000 rounds). The passphrase is never stored.
- Glucompass asks for the passphrase when it starts and locks again after 15 minutes without use. **Lock now** locks it straight away.
- **A forgotten passphrase cannot be recovered by anyone.** Keep an [encrypted backup](Backups-and-restoring).
- Turning the lock on also deletes the old unencrypted copies Glucompass knows about.

If you forget the passphrase, the lock screen offers **Erase data on this device**, then you can restore from a backup.

## What the lock does not cover

- Someone who can run programs as you while the app is open, or a keylogger.
- Old plain text that a browser database may keep in its files until overwritten. Turn on **full-disk encryption** for real protection.

## Erasing your data

**Patients & Backup, Erase all data on this computer.** Type ERASE to confirm. It removes every patient, reading, backup copy and setting that Glucompass keeps, including the lock. To remove it all by hand, uninstall the app and delete `~/.config/Glucompass`.

## Reporting a security problem

Use GitHub's private vulnerability reporting. See [SECURITY.md](https://github.com/FireFoxx150/Glucompass/blob/main/SECURITY.md).
