import * as XLSX from 'xlsx';

export interface RecoveredMaterial {
  image: string;
  code: string;
  name: string;
  unit: string;
  quantity: number;
  weightKg: number | null;
  location: string;
  notes: string;
}

const columns = [
  ['Stt', 7],
  ['Hình ảnh', 35],
  ['Mã vật tư', 22],
  ['Tên vật tư thiết bị thu hồi', 44],
  ['ĐVT', 10],
  ['Số lượng', 13],
  ['Quy đổi (Kg)', 15],
  ['Vị trí', 22],
  ['Ghi chú', 35],
] as const;

export const recoveredMaterialHeaders = columns.map(([label]) => label);

const headerAliases = [
  ['sothutu'], ['urlhinhanh', 'anh', 'urlanh'], ['mavttb', 'ma'],
  ['tenvattuthuhoi', 'tenvattu', 'tenvttb'],
  ['donvitinh'], ['sl'], ['quydoi', 'khoiluongkg'], ['vitriluutru'], ['ghichuthem'],
];

const cellText = (value: unknown) => String(value ?? '').trim();
const normalizeHeader = (value: unknown) => cellText(value).toLowerCase()
  .normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');

function readNumber(value: unknown, row: number, column: string): number {
  let number = typeof value === 'number' ? value : NaN;
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^\d+(?:[.,]\d+)?$/.test(text)) number = Number(text.replace(',', '.'));
    else if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(text)) number = Number(text.replace(/\./g, '').replace(',', '.'));
    else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(text)) number = Number(text.replace(/,/g, ''));
  }
  if (!Number.isFinite(number) || number < 0) {
    throw new Error(`Dòng ${row}: cột ${column} cần một số lớn hơn hoặc bằng 0.`);
  }
  return number;
}

export function readRecoveredMaterialsExcel(buffer: ArrayBuffer): RecoveredMaterial[] {
  const workbook = XLSX.read(buffer);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet?.['!ref']) throw new Error('Tệp Excel không có dữ liệu.');

  const range = XLSX.utils.decode_range(sheet['!ref']);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1, range: { s: { r: 0, c: 0 }, e: range.e }, raw: true, blankrows: true,
  });
  const acceptedHeaders = recoveredMaterialHeaders.map((header, index) => [normalizeHeader(header), ...headerAliases[index]]);
  let columnIndexes: number[] = [];
  const headerIndex = rows.findIndex((row) => {
    const normalized = row.map(normalizeHeader);
    columnIndexes = acceptedHeaders.map((names) => normalized.findIndex((value) => names.includes(value)));
    return columnIndexes[3] >= 0 && columnIndexes[5] >= 0;
  });
  if (headerIndex < 0) throw new Error('Thiếu tiêu đề Tên vật tư thiết bị thu hồi hoặc Số lượng. Vui lòng dùng tệp mẫu.');

  const materials: RecoveredMaterial[] = [];
  for (let index = headerIndex + 1; index < rows.length; index++) {
    const [, imageCell, code, name, unit, quantity, weight, location, notes] = columnIndexes.map((column) => rows[index][column]);
    const [, imageColumn, codeColumn] = columnIndexes;
    const image = cellText(imageColumn >= 0 ? sheet[XLSX.utils.encode_cell({ r: index, c: imageColumn })]?.l?.Target || imageCell : '');
    if (![image, code, name, unit, quantity, weight, location, notes].some((value) => cellText(value))) continue;

    const row = index + 1;
    if (!cellText(name)) throw new Error(`Dòng ${row}: thiếu tên vật tư thiết bị thu hồi.`);
    if (image && (!/^https?:\/\/\S+$/i.test(image) || !URL.canParse(image))) {
      throw new Error(`Dòng ${row}: Hình ảnh cần là đường dẫn HTTP hoặc HTTPS.`);
    }
    const codeCell = codeColumn >= 0 ? sheet[XLSX.utils.encode_cell({ r: index, c: codeColumn })] : undefined;
    materials.push({
      image,
      code: cellText(codeCell?.t === 'n' ? codeCell.w ?? code : code),
      name: cellText(name),
      unit: cellText(unit),
      quantity: readNumber(quantity, row, 'Số lượng'),
      weightKg: cellText(weight) ? readNumber(weight, row, 'Quy đổi (Kg)') : null,
      location: cellText(location),
      notes: cellText(notes),
    });
  }
  if (materials.length === 0) throw new Error('Tệp Excel chưa có dòng vật tư nào.');
  return materials;
}

export function recoveredMaterialsExcelRows(materials: RecoveredMaterial[]) {
  return materials.map((item, index) => [
    index + 1, item.image.startsWith('data:') ? '' : item.image, item.code, item.name, item.unit, item.quantity,
    item.weightKg, item.location, item.notes,
  ]);
}

export function createRecoveredMaterialsWorkbook(materials: RecoveredMaterial[]) {
  const sheet = XLSX.utils.aoa_to_sheet([recoveredMaterialHeaders, ...recoveredMaterialsExcelRows(materials)]);
  sheet['!cols'] = columns.map(([, wch]) => ({ wch }));
  sheet['!autofilter'] = { ref: sheet['!ref']! };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Vật tư thu hồi');
  return workbook;
}
