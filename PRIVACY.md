# Privacy notice

Last updated: December 2026

Glucompass is a diary and reporting tool for blood glucose and insulin. Blood glucose, insulin, ketones, blood pressure, weight and similar readings are health data, so this notice says plainly what happens to them.

## What happens to your data

- **Nothing is sent anywhere.** Your data is stored on your computer only. Glucompass has no server, no account, no analytics, no crash reporting and no update checks. The desktop app refuses every network request that is not to its own files, so it could not send your data out even if a bug tried to.
- **The developer never receives your data.** For that reason the developer is not a data controller or processor for what you store. If you use Glucompass for yourself, you decide what is kept. If a clinic or practice uses it with patients' data, that organisation is the controller and is responsible for its own lawful basis, risk assessment and security.
- **Nothing is shared** with a GP, clinic or anyone else unless you export a file (CSV, Excel, JSON or a printed GP report) and send it yourself.

## Where it is stored

In the desktop app's browser storage on your computer (`~/.config/Glucompass`). It is not encrypted unless you turn on the app lock.

## The app lock and encrypted backups

- **App lock** (Patients & Backup): your stored data is encrypted with a key derived from your passphrase (PBKDF2-SHA256, 600,000 rounds, AES-256-GCM, a fresh random value for every save). The passphrase is never stored. The key exists only in memory while the app is open and is forgotten when the app locks, which happens when you choose it, when you close the app, and after 15 minutes without use.
- **Encrypted backup**: the same algorithms, written to a file you choose.
- **A forgotten passphrase cannot be recovered by anyone.** Keep an encrypted backup.

## What the lock does not protect

- Someone who can run programs as you while the app is open, or a keylogger.
- Old unencrypted copies. Turning the lock on deletes the plain copies Glucompass knows about, but a browser database can keep deleted text in its files until they are overwritten. Full-disk encryption (LUKS, or "encrypt my home folder" at install) is the reliable answer, and we recommend it.

## Your rights

- **Access and portability**: export your data any time as CSV, Excel, JSON or an encrypted backup (Logbook, Overview, GP Report, Patients & Backup).
- **Correction**: edit or delete entries in the app.
- **Erasure**: Patients & Backup has **Erase all data**, which removes everything Glucompass keeps on this computer. You can also delete a single patient profile, or uninstall the app and delete `~/.config/Glucompass`.

## Not a medical device

Glucompass records and summarises your readings and doses. It does not calculate or suggest insulin doses and does not replace advice from your diabetes team.

## Contact

Questions or concerns: open an issue at https://github.com/FireFoxx150/Glucompass/issues. To report a security problem privately, see [SECURITY.md](SECURITY.md).
