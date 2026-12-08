# GP report and exports

## GP report

Open **GP Report** to build a summary for a clinic visit. Choose the period, the target preset, and which sections to include (trend chart, hypoglycaemia log, 7-day grid, a note). Then print it or save it as a PDF. Print is always light-coloured paper format.

The report uses your chosen units. Text states that the figures are a diary summary and not a medical device output.

## Exporting your data

| Format | Where | Notes |
|---|---|---|
| CSV | Overview, **Export Data**; Patients & Backup, active patient CSV | Machine-readable. Dates in your system format, glucose in your unit. |
| Excel (.xlsx) | Logbook and GP Report, **Excel** | Four sheets: Summary, Logbook, 7-Day Grid, Vitals and Ketones. Real date and time cells. Opens in LibreOffice Calc. |
| CSV summary and JSON | GP Report, **CSV** and **JSON** | Clinical summary for other software. The JSON is always in mmol/L. |
| Encrypted backup, Plain JSON | Patients & Backup | A full copy you can restore. See [Backups and restoring](Backups-and-restoring). |

These exports are also how you take your data elsewhere. See [Privacy and security](Privacy-and-security).
