# Backups and restoring

Open **Patients & Backup**.

## Making a backup

- **Encrypted backup:** enter a passphrase (12 or more characters) and press **Encrypted Backup**. The file is AES-256-GCM encrypted. Anyone with the file needs the passphrase.
- **Plain JSON:** readable by anyone who has the file. Keep it somewhere safe.

Keep a backup somewhere other than this computer, such as an encrypted USB drive. If you use the app lock, an encrypted backup is your safety net.

## Restoring

1. Choose the backup file.
2. For an encrypted file, enter its passphrase and press **Decrypt & Restore**.
3. Review what will be replaced and confirm.

Before a restore, Glucompass keeps a copy of your current data so the restore can be undone for this session. With the app lock on, that copy is held in memory only, so it is gone when you close or lock the app.

## Several people

Each person has a separate patient profile. Switch between them from the same menu. Backups include every profile.
