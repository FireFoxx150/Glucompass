import { afterEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { exportPersonalExcelWorkbook } from './excelExport';
import { makeTestWorkspaces } from './testFixtures';
import { usesTwelveHourClock } from './ukClinical';

afterEach(() => vi.unstubAllGlobals());

describe('exportPersonalExcelWorkbook', () => {
  it('downloads a workbook with the four sheets and the logbook rows', async () => {
    let saved: Blob | undefined;
    let fileName = '';
    vi.stubGlobal('document', {
      createElement: () => ({
        click() {},
        set download(v: string) {
          fileName = v;
        },
        set href(_v: string) {},
      }),
    });
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      saved = b as Blob;
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const [ws] = makeTestWorkspaces();
    const count = await exportPersonalExcelWorkbook(ws.entries, ws.profile);

    expect(count).toBe(3);
    expect(fileName).toMatch(/^glucompass-export-\d{4}-\d{2}-\d{2}\.xlsx$/);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await saved!.arrayBuffer());
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Summary', 'Logbook', '7-Day Grid', 'Vitals & Ketones']);
    const logbook = wb.getWorksheet('Logbook')!;
    expect(logbook.rowCount).toBe(4); // header + 3 entries
    const glucose = [2, 3, 4].map((r) => logbook.getRow(r).getCell(3).value);
    expect(glucose.sort()).toEqual([5.6, 7.8, 9.1]);

    // Dates and times are real spreadsheet values, not text, and show the local day and time.
    const newest = [...ws.entries].sort((x, y) => +new Date(y.timestamp) - +new Date(x.timestamp))[0];
    const local = new Date(newest.timestamp);
    const date = logbook.getCell(2, 1);
    const time = logbook.getCell(2, 2);
    expect(date.value).toBeInstanceOf(Date);
    expect((date.value as Date).toISOString().slice(0, 10)).toBe(
      `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`
    );
    expect(date.numFmt).toBe('mm-dd-yy'); // built-in short date: shown in the reader's own format
    // ExcelJS reads a time-formatted cell back as a Date on 30 Dec 1899 (UTC).
    const t = time.value as Date;
    expect(t.getUTCHours() * 60 + t.getUTCMinutes()).toBe(local.getHours() * 60 + local.getMinutes());
    expect(time.numFmt).toBe(usesTwelveHourClock() ? 'h:mm AM/PM' : 'hh:mm');
  });
});
