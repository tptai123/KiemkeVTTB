import { utils } from 'xlsx';
import type { Row } from 'write-excel-file/browser';

type ExportCell = string | number | null;
type ExportRecord = Record<string, ExportCell>;

const cellStyle = { borderStyle: 'thin', borderColor: '#000000', alignVertical: 'center', wrap: true } as const;
const centered = new Set(['stt', 'đvt', 'kho']);
const inventoryQuantities = new Set(['sl sổ sách', 'sl kiểm kê', 'sl tồn', 'sl kiểm']);
const rightAligned = new Set(['số lượng', 'quy đổi (kg)', ...inventoryQuantities]);
const viNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 15 });

function widthLimits(header: string): [number, number] {
  if (header === 'stt') return [5, 9];
  if (header.startsWith('tên ')) return [25, 40];
  if (header.startsWith('mã ')) return [10, 32];
  if (centered.has(header) || rightAligned.has(header)) return [6, 20];
  return [10, 26];
}

function getColumnWidths(headers: readonly string[], rows: readonly (readonly ExportCell[])[]) {
  const context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  const widthOf = (value: ExportCell) => String(value ?? '').split(/\r?\n/).reduce((max, line) => Math.max(
    max, context ? context.measureText(line).width / 7 : Array.from(line).length,
  ), 0);
  if (context) context.font = 'bold 16px "Times New Roman"';
  const widths = headers.map((header) => widthOf(header) + 2);
  const formattedColumns = headers.map((header) => inventoryQuantities.has(header.toLowerCase()));
  const limits = headers.map((header) => widthLimits(header.toLowerCase()));
  if (context) context.font = '16px "Times New Roman"';
  for (const row of rows) {
    row.forEach((value, index) => {
      if (widths[index] + 2 < limits[index][1]) {
        const displayValue = formattedColumns[index] && typeof value === 'number' ? viNumber.format(value) : value;
        widths[index] = Math.max(widths[index], widthOf(displayValue));
      }
    });
  }
  return widths.map((width, index) => {
    const [min, max] = limits[index];
    return Math.min(max, Math.max(min, Math.ceil(width + 2)));
  });
}

export async function downloadFormattedExcel(
  fileName: string,
  sheetName: string,
  headers: readonly string[],
  rows: readonly (readonly ExportCell[])[],
) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const columns = headers.map((header) => {
    const label = header.toLowerCase();
    const align = centered.has(label) ? 'center' : rightAligned.has(label) ? 'right' : 'left';
    return { align, inventoryQuantity: inventoryQuantities.has(label) } as const;
  });
  const headerRow: Row = headers.map((value) => ({ ...cellStyle, value, align: 'center', fontWeight: 'bold', backgroundColor: '#E7E6E6' }));
  const dataRows: Row[] = rows.map((row) => columns.map(({ align, inventoryQuantity }, index) => {
    const value = row[index] ?? undefined;
    // XLSX uses invariant format syntax. Excel displays separators using its regional settings.
    const format = inventoryQuantity && typeof value === 'number'
      ? Number.isInteger(value) ? '#,##0' : '#,##0.###############'
      : undefined;
    return { ...cellStyle, value, align, format };
  }));
  const filterRange = utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: headers.length - 1 } });
  await writeExcelFile([headerRow, ...dataRows], {
    sheet: sheetName,
    columns: getColumnWidths(headers, rows).map((width) => ({ width })),
    stickyRowsCount: 1,
  }, {
    fontFamily: 'Times New Roman',
    fontSize: 12,
    worker: false,
    features: [{ files: { transform: { 'xl/worksheets/sheet{id}.xml': {
      transform: (xml: string) => xml.replace('</sheetData>', `</sheetData><autoFilter ref="${filterRange}"/>`),
    } } } }],
  }).toFile(fileName);
}

export async function downloadExcelRecords(fileName: string, sheetName: string, records: ExportRecord[]) {
  const headers = Object.keys(records[0]);
  await downloadFormattedExcel(fileName, sheetName, headers, records.map((record) => headers.map((header) => record[header])));
}
