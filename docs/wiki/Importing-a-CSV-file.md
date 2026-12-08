# Importing a CSV file

Open **CSV Import** and choose or drop a file.

Glucompass recognises exports from several sources and suggests which column is which:

- mySugr
- LibreView
- Glooko
- CGM and pump exports
- smart insulin pens
- generic files with date, glucose and insulin columns

## Steps

1. Load the file.
2. Check the **column mapping** it suggests and change anything that is wrong.
3. Check the **glucose unit** (mmol/L or mg/dL). Glucompass guesses from the header and the size of the numbers, and you can override it.
4. Review the preview table.
5. Press import. Entries that already exist are skipped.

## Dates

Dates that could be read two ways, such as 03/04/2026, follow your system's date order. In the UK that is day first, in the USA month first.

## Single-value pen files

Some phone-pen apps export one number per line with a timestamp. Glucompass reads values that look like glucose as glucose, and small values as insulin doses, and shows how many of each it found. Check the preview before importing.

## Weight

A column labelled in pounds (`Weight (lb)`) is converted to kg for storage.
