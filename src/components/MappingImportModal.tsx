import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { MappingItem } from '../types';

interface MappingImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingItems: MappingItem[];
  onImport: (items: Partial<MappingItem>[]) => Promise<void> | void;
  onImportSuccess: (count: number) => void;
}

type Preview = { row: number; status: 'ok' | 'duplicate' | 'invalid'; erpCode: string; erpName: string; evnCode: string; location: string; reason?: string };

const norm = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const text = (value: unknown) => String(value ?? '').trim();
const number = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const raw = text(value);
  if (!raw) return 0;
  const normalized = raw.includes(',') && raw.includes('.') ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(',', '.');
  const result = Number(normalized);
  return Number.isFinite(result) ? result : 0;
};
const get = (row: Record<string, unknown>, ...headers: string[]) => {
  const names = new Set(headers.map(norm));
  const key = Object.keys(row).find((candidate) => names.has(norm(candidate)));
  return key ? row[key] : '';
};
const keyOf = (item: Partial<MappingItem>) => [item.erpCode, item.erpName, item.warehouse, item.location].map((value) => text(value).toLowerCase()).join('||');

export const MappingImportModal: React.FC<MappingImportModalProps> = ({ isOpen, onClose, existingItems, onImport, onImportSuccess }) => {
  const [fileName, setFileName] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [validItems, setValidItems] = useState<Partial<MappingItem>[]>([]);
  const [error, setError] = useState('');
  const [successCount, setSuccessCount] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const existingKeys = useMemo(() => new Set(existingItems.map(keyOf)), [existingItems]);

  const reset = () => { setFileName(null); setPreviews([]); setValidItems([]); setError(''); setSuccessCount(null); setIsUploading(false); };
  useEffect(() => { if (!isOpen) reset(); }, [isOpen]);
  if (!isOpen) return null;

  const downloadTemplate = () => {
    const row = {
      Stt: 1, 'Mã ERP': 'ERP-001', 'Tên ERP': 'Vật tư mẫu', 'ĐVT ERP': 'Cái',
      'Mã EVN gốc': 'EVN-OLD-001', 'Tên EVN gốc': 'Tên EVN gốc', 'ĐVT EVN': 'Cái',
      'Mã EVN mới': 'EVN-NEW-001', 'Tên EVN mới': 'Tên EVN mới', 'ĐVT mới': 'Cái',
      Kho: 'Kho A', 'Vị trí': 'Kệ A1', 'Số lượng': 1, 'Đơn giá': 0, 'Chờ tạo': '',
    };
    const sheet = XLSX.utils.json_to_sheet([row]);
    sheet['!cols'] = Array.from({ length: 15 }, (_, index) => ({ wch: index === 1 || index === 4 || index === 6 || index === 7 || index === 8 ? 24 : 14 }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Mau_Mapping_VTTB');
    XLSX.writeFile(workbook, 'Mau_Mapping_VTTB.xlsx');
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileName(file.name); setError(''); setPreviews([]); setValidItems([]); setSuccessCount(null);
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (!rows.length) throw new Error('Tệp Excel không có dòng dữ liệu.');
      const seen = new Set<string>();
      const nextPreviews: Preview[] = [];
      const nextItems: Partial<MappingItem>[] = [];
      rows.forEach((row, index) => {
        const item: Partial<MappingItem> = {
          erpCode: text(get(row, 'Mã ERP', 'Ma ERP', 'ERP code')),
          erpName: text(get(row, 'Tên ERP', 'Ten ERP', 'ERP name')),
          erpUnit: text(get(row, 'ĐVT ERP', 'DVT ERP')),
          evnOriginalCode: text(get(row, 'Mã EVN gốc', 'Ma EVN goc')),
          evnOriginalName: text(get(row, 'Tên EVN gốc', 'Ten EVN goc')),
          evnUnit: text(get(row, 'ĐVT EVN', 'DVT EVN')),
          evnNewCode: text(get(row, 'Mã EVN mới', 'Ma EVN moi')),
          evnNewName: text(get(row, 'Tên EVN mới', 'Ten EVN moi')),
          newUnit: text(get(row, 'ĐVT mới', 'DVT moi')),
          warehouse: text(get(row, 'Kho')),
          location: text(get(row, 'Vị trí', 'Vi tri')),
          quantity: number(get(row, 'Số lượng', 'So luong', 'SL')),
          unitPrice: number(get(row, 'Đơn giá', 'Don gia')),
          waitingToCreate: ['true', '1', 'có', 'co', 'x'].includes(text(get(row, 'Chờ tạo', 'Cho tao')).toLowerCase()),
        };
        if (!item.erpCode && !item.erpName && !item.evnOriginalCode && !item.evnNewCode) return;
        const previewBase = { row: index + 2, erpCode: item.erpCode || '(Trống)', erpName: item.erpName || '(Trống)', evnCode: item.evnNewCode || item.evnOriginalCode || '(Trống)', location: item.location || '' };
        if (!item.erpCode || !item.erpName) {
          nextPreviews.push({ ...previewBase, status: 'invalid', reason: 'Thiếu Mã ERP hoặc Tên ERP' });
          return;
        }
        const itemKey = keyOf(item);
        if (existingKeys.has(itemKey) || seen.has(itemKey)) {
          nextPreviews.push({ ...previewBase, status: 'duplicate', reason: existingKeys.has(itemKey) ? 'Trùng dữ liệu với bảng hiện tại' : 'Trùng ngay trong tệp Excel' });
          return;
        }
        seen.add(itemKey); nextItems.push(item); nextPreviews.push({ ...previewBase, status: 'ok' });
      });
      if (!nextPreviews.length) throw new Error('Không đọc được dữ liệu Mapping hợp lệ trong tệp.');
      setPreviews(nextPreviews); setValidItems(nextItems);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không thể đọc tệp Excel.');
    }
  };

  const doImport = async () => {
    if (!validItems.length) return;
    setIsUploading(true); setError('');
    try { await onImport(validItems); setSuccessCount(validItems.length); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Không thể import dữ liệu.'); }
    finally { setIsUploading(false); }
  };

  const finish = () => { if (successCount) onImportSuccess(successCount); reset(); onClose(); };
  const close = () => { reset(); onClose(); };
  const okCount = previews.filter((item) => item.status === 'ok').length;
  const skippedCount = previews.length - okCount;

  return <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
    <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full overflow-hidden border border-slate-100 flex flex-col max-h-[92vh]">
      <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0"><div className="flex items-center gap-3"><div className="p-2 bg-emerald-600 rounded-xl"><FileSpreadsheet className="w-5 h-5" /></div><div><h3 className="font-bold text-lg">Import Excel</h3><p className="text-xs text-slate-300">Tải lên và xem trước danh sách Mapping VTTB</p></div></div><button onClick={close} className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800"><X className="w-5 h-5" /></button></div>
      <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
        {successCount !== null ? <div className="py-8 text-center space-y-3 max-w-md mx-auto"><div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto"><CheckCircle2 className="w-10 h-10" /></div><h4 className="font-bold text-lg text-slate-800">Import thành công!</h4><p className="text-sm text-slate-600">Đã thêm <strong className="text-emerald-600">{successCount}</strong> bản ghi.</p><button onClick={finish} className="w-full mt-4 py-2.5 bg-blue-600 text-white font-medium rounded-xl hover:bg-blue-700">Hoàn tất</button></div> : <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3"><div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between gap-3 text-xs"><div className="flex items-start gap-2.5 text-blue-900"><AlertCircle className="w-4 h-4 text-blue-600 shrink-0" /><div><span className="font-semibold block mb-0.5">File mẫu chuẩn Import Mapping:</span><span>Cột gồm toàn bộ trường ERP, EVN gốc/mới, Kho, Vị trí, Số lượng, Đơn giá, Chờ tạo.</span></div></div><button type="button" onClick={downloadTemplate} className="shrink-0 px-3 py-1.5 bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 rounded-lg text-xs font-semibold flex items-center gap-1.5"><Download className="w-3.5 h-3.5" />Tải file mẫu</button></div><div className="border-2 border-dashed border-slate-200 rounded-xl p-3.5 text-center hover:border-blue-500 transition-colors bg-slate-50/50 relative flex items-center justify-center gap-3"><input type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="absolute inset-0 opacity-0 cursor-pointer" /><div className="w-10 h-10 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center shrink-0"><Upload className="w-5 h-5" /></div><div className="text-left min-w-0"><h4 className="text-sm font-semibold text-slate-700 truncate">{fileName || 'Kéo thả tệp Excel vào đây hoặc bấm để chọn'}</h4><p className="text-xs text-slate-500">Hỗ trợ .xlsx, .xls, .csv</p></div></div></div>
          {error && <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-red-800 text-xs"><AlertCircle className="w-4 h-4 text-red-600 shrink-0" /><span className="font-medium">{error}</span></div>}
          {previews.length > 0 && <div className="border border-slate-200 rounded-xl overflow-hidden"><div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-3 text-xs"><span className="font-semibold text-slate-700">Xem trước {previews.length} dòng</span><span className="text-emerald-700">Hợp lệ: {okCount}</span><span className="text-amber-700">Bỏ qua: {skippedCount}</span></div><div className="max-h-72 overflow-auto"><table className="w-full text-xs border-collapse"><thead className="sticky top-0 bg-slate-100"><tr><th className="px-3 py-2 text-left">Dòng</th><th className="px-3 py-2 text-left">Mã ERP</th><th className="px-3 py-2 text-left">Tên ERP</th><th className="px-3 py-2 text-left">Mã EVN</th><th className="px-3 py-2 text-left">Vị trí</th><th className="px-3 py-2 text-left">Trạng thái</th></tr></thead><tbody>{previews.map((item) => <tr key={item.row} className="border-t border-slate-100"><td className="px-3 py-2">{item.row}</td><td className="px-3 py-2 font-mono">{item.erpCode}</td><td className="px-3 py-2">{item.erpName}</td><td className="px-3 py-2 font-mono">{item.evnCode}</td><td className="px-3 py-2">{item.location}</td><td className={`px-3 py-2 font-semibold ${item.status === 'ok' ? 'text-emerald-700' : item.status === 'duplicate' ? 'text-amber-700' : 'text-red-700'}`}>{item.status === 'ok' ? 'Hợp lệ' : item.reason}</td></tr>)}</tbody></table></div></div>}
        </>}
      </div>
      {successCount === null && <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3"><button type="button" onClick={close} className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-sm">Hủy</button><button type="button" onClick={() => void doImport()} disabled={!validItems.length || isUploading} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm disabled:opacity-50">{isUploading ? 'Đang import...' : `Import ${validItems.length} dòng hợp lệ`}</button></div>}
    </div>
  </div>;
};
