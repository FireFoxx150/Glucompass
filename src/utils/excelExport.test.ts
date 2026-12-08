import { afterEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { exportPersonalExcelWorkbook } from './excelExport';
import { makeTestWorkspaces } from './testFixtures';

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
  });
});
