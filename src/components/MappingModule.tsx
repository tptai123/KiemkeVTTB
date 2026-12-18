import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Download, MapPin, Search, Upload, X } from 'lucide-react';
import { MappingItem } from '../types';
import { MappingDetailModal } from './MappingDetailModal';

type MappingFilter = 'all' | 'processed' | 'pending' | 'duplicate' | 'waiting';

interface MappingModuleProps {
  items: MappingItem[];
  statFilter: MappingFilter;
  onStatFilterChange: (filter: MappingFilter) => void;
  onImport: (items: Partial<MappingItem>[]) => Promise<void> | void;
  onOpenImport: () => void;
  onExport: (items: MappingItem[]) => void;
  onToggleWaiting: (item: MappingItem, waitingToCreate: boolean) => Promise<void> | void;
  onUpdate: (item: MappingItem, updates: Partial<MappingItem>) => Promise<MappingItem>;
  canManage?: boolean;
  canExcel?: boolean;
}

const normalizeHeader = (value: unknown) => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const numberValue = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = String(value ?? '').trim();
  if (!text) return 0;
  const normalized = text.includes(',') && text.includes('.')
    ? text.replace(/\./g, '').replace(',', '.')
    : text.replace(',', '.');
  const result = Number(normalized);
  return Number.isFinite(result) ? result : 0;
};

const textValue = (value: unknown) => String(value ?? '').trim();

const readColumn = (row: Record<string, unknown>, ...names: string[]) => {
  const wanted = new Set(names.map(normalizeHeader));
  const key = Object.keys(row).find((candidate) => wanted.has(normalizeHeader(candidate)));
  return key ? row[key] : '';
};

const parseRows = (rows: Record<string, unknown>[]): Partial<MappingItem>[] => rows.map((row) => ({
  erpCode: textValue(readColumn(row, 'Mã ERP', 'Ma ERP', 'ERP code')),
  erpName: textValue(readColumn(row, 'Tên ERP', 'Ten ERP', 'ERP name')),
  erpUnit: textValue(readColumn(row, 'ĐVT ERP', 'DVT ERP', 'Đơn vị tính ERP')),
  evnOriginalCode: textValue(readColumn(row, 'Mã EVN gốc', 'Ma EVN goc', 'Mã EVN')),
  evnOriginalName: textValue(readColumn(row, 'Tên EVN gốc', 'Ten EVN goc', 'Tên EVN')),
  evnUnit: textValue(readColumn(row, 'ĐVT EVN', 'DVT EVN')),
  evnNewCode: textValue(readColumn(row, 'Mã EVN mới', 'Ma EVN moi')),
  evnNewName: textValue(readColumn(row, 'Tên EVN mới', 'Ten EVN moi')),
  newUnit: textValue(readColumn(row, 'ĐVT mới', 'DVT moi')),
  warehouse: textValue(readColumn(row, 'Kho')),
  location: textValue(readColumn(row, 'Vị trí', 'Vi tri')),
  quantity: numberValue(readColumn(row, 'Số lượng', 'So luong', 'SL')),
  unitPrice: numberValue(readColumn(row, 'Đơn giá', 'Don gia')),
  waitingToCreate: ['true', '1', 'có', 'co', 'x'].includes(textValue(readColumn(row, 'Chờ tạo', 'Cho tao')).toLowerCase()),
}));

const formatNumber = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(value);

const columns: { key: keyof MappingItem; label: string; numeric?: boolean }[] = [
  { key: 'erpCode', label: 'Mã ERP' }, { key: 'erpName', label: 'Tên ERP' }, { key: 'erpUnit', label: 'ĐVT ERP' },
  { key: 'evnOriginalCode', label: 'Mã EVN gốc' }, { key: 'evnOriginalName', label: 'Tên EVN gốc' }, { key: 'evnUnit', label: 'ĐVT EVN' },
  { key: 'evnNewCode', label: 'Mã EVN mới' }, { key: 'evnNewName', label: 'Tên EVN mới' }, { key: 'newUnit', label: 'ĐVT mới' },
  { key: 'warehouse', label: 'Kho' }, { key: 'location', label: 'Vị trí' }, { key: 'quantity', label: 'Số lượng', numeric: true }, { key: 'unitPrice', label: 'Đơn giá', numeric: true },
];

export const MappingModule: React.FC<MappingModuleProps> = ({ items, statFilter, onStatFilterChange, onImport, onOpenImport, onExport, onToggleWaiting, onUpdate, canManage = true, canExcel = true }) => {
  const [erpCodeQuery, setErpCodeQuery] = useState('');
  const [erpNameQuery, setErpNameQuery] = useState('');
  const [evnCodeQuery, setEvnCodeQuery] = useState('');
  const [evnNameQuery, setEvnNameQuery] = useState('');
  const [selectedLocations, setSelectedLocations] = useState<string[]>([]);
  const [locationSearch, setLocationSearch] = useState('');
  const [isLocationDropdownOpen, setIsLocationDropdownOpen] = useState(false);
  const locationDropdownRef = useRef<HTMLDivElement>(null);
  const [selectedItem, setSelectedItem] = useState<MappingItem | null>(null);

  const duplicateCodes = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((item) => [item.evnOriginalCode, item.evnNewCode].forEach((code) => {
      const normalized = code.trim().toLowerCase();
      if (normalized) counts.set(normalized, (counts.get(normalized) || 0) + 1);
    }));
    return new Set([...counts].filter(([, count]) => count > 1).map(([code]) => code));
  }, [items]);

  const isDuplicate = (item: MappingItem) => [item.evnOriginalCode, item.evnNewCode]
    .some((code) => duplicateCodes.has(code.trim().toLowerCase()));
  const hasOriginalData = (item: MappingItem) => Boolean(item.evnOriginalCode.trim() && item.evnOriginalName.trim() && item.evnUnit.trim());
  const hasNewData = (item: MappingItem) => Boolean(item.evnNewCode.trim() && item.evnNewName.trim() && item.newUnit.trim());
  // Đã xử lý khi một phía đã được xóa và phía còn lại vẫn được giữ lại.
  const isProcessed = (item: MappingItem) => hasOriginalData(item) !== hasNewData(item);
  const isPending = (item: MappingItem) => hasOriginalData(item) && hasNewData(item);
  const cellTone = (item: MappingItem, key: keyof MappingItem) => {
    if (item.waitingToCreate && (key === 'evnNewCode' || key === 'evnNewName' || key === 'newUnit')) return 'bg-amber-100/80';
    if (isProcessed(item) && !isDuplicate(item) && !isPending(item)) return 'bg-emerald-50';
    return '';
  };
  const locations = useMemo(() => Array.from(new Set(items.map((item) => item.location.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi')), [items]);
  const filteredLocations = useMemo(() => locations.filter((location) => location.toLowerCase().includes(locationSearch.toLowerCase())), [locations, locationSearch]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (locationDropdownRef.current && !locationDropdownRef.current.contains(event.target as Node)) {
        setIsLocationDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const filteredItems = useMemo(() => {
    const erpCode = erpCodeQuery.trim().toLowerCase();
    const erpName = erpNameQuery.trim().toLowerCase();
    const code = evnCodeQuery.trim().toLowerCase();
    const name = evnNameQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (erpCode && !item.erpCode.toLowerCase().includes(erpCode)) return false;
      if (erpName && !item.erpName.toLowerCase().includes(erpName)) return false;
      const codeMatch = !code || item.evnOriginalCode.toLowerCase().includes(code) || item.evnNewCode.toLowerCase().includes(code);
      const nameMatch = !name || item.evnOriginalName.toLowerCase().includes(name) || item.evnNewName.toLowerCase().includes(name);
      if (!codeMatch || !nameMatch) return false;
      if (selectedLocations.length > 0 && !selectedLocations.includes(item.location.trim())) return false;
      if (statFilter === 'processed' && !isProcessed(item)) return false;
      if (statFilter === 'pending' && !isPending(item)) return false;
      if (statFilter === 'duplicate' && !isDuplicate(item)) return false;
      if (statFilter === 'waiting' && !item.waitingToCreate) return false;
      return true;
    });
  }, [items, erpCodeQuery, erpNameQuery, evnCodeQuery, evnNameQuery, selectedLocations, statFilter, duplicateCodes]);

  return <div className="flex flex-col min-h-0 h-full gap-2 text-slate-900 font-sans">
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs">
      <div className="relative flex-1 min-w-[190px]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input value={erpCodeQuery} onChange={(e) => setErpCodeQuery(e.target.value)} placeholder="Tìm mã ERP" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-[14px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
        {erpCodeQuery && <button type="button" onClick={() => setErpCodeQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-4 h-4" /></button>}
      </div>
      <div className="relative flex-1 min-w-[190px]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input value={erpNameQuery} onChange={(e) => setErpNameQuery(e.target.value)} placeholder="Tìm tên ERP" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-[14px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
        {erpNameQuery && <button type="button" onClick={() => setErpNameQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-4 h-4" /></button>}
      </div>
      <div className="relative flex-1 min-w-[220px]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input value={evnCodeQuery} onChange={(e) => setEvnCodeQuery(e.target.value)} placeholder="Tìm mã EVN (gốc hoặc mới)" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-[14px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
        {evnCodeQuery && <button type="button" onClick={() => setEvnCodeQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-4 h-4" /></button>}
      </div>
      <div className="relative flex-1 min-w-[220px]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input value={evnNameQuery} onChange={(e) => setEvnNameQuery(e.target.value)} placeholder="Tìm tên EVN (gốc hoặc mới)" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-[14px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
        {evnNameQuery && <button type="button" onClick={() => setEvnNameQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"><X className="w-4 h-4" /></button>}
      </div>
      <div className="relative w-36 xl:w-44 shrink-0" ref={locationDropdownRef}>
        <button type="button" onClick={() => setIsLocationDropdownOpen((previous) => !previous)} className="w-full flex items-center justify-between px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-[14px] text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer select-none">
          <span className="flex items-center gap-2 truncate"><MapPin className="w-4 h-4 text-slate-400 shrink-0" /><span className="truncate">{selectedLocations.length === 0 ? 'Tất cả vị trí' : `Vị trí (${selectedLocations.length})`}</span></span>
          <span className="flex items-center gap-1 shrink-0">{selectedLocations.length > 0 && <span role="button" tabIndex={0} onClick={(event) => { event.stopPropagation(); setSelectedLocations([]); }} className="text-red-500 hover:text-red-700 p-0.5"><X className="w-4 h-4" /></span>}<ChevronDown className="w-4 h-4 text-slate-400" /></span>
        </button>
        {isLocationDropdownOpen && <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 z-50 p-2.5 space-y-2 min-w-[240px]">
          <div className="relative"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" /><input value={locationSearch} onChange={(event) => setLocationSearch(event.target.value)} placeholder="Lọc nhanh vị trí..." className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[12px] focus:bg-white focus:ring-2 focus:ring-blue-500 text-slate-900" />{locationSearch && <button type="button" onClick={() => setLocationSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-red-500"><X className="w-3.5 h-3.5" /></button>}</div>
          <div className="max-h-48 overflow-y-auto space-y-1 pt-1 no-scrollbar">
            <button type="button" onClick={() => setSelectedLocations([])} className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] ${selectedLocations.length === 0 ? 'bg-blue-50 text-blue-700 font-semibold' : 'hover:bg-slate-50 text-slate-700'}`}><span>Tất cả vị trí</span>{selectedLocations.length === 0 && <Check className="w-3.5 h-3.5 text-blue-600" />}</button>
            {filteredLocations.map((location) => { const selected = selectedLocations.includes(location); return <button type="button" key={location} onClick={() => setSelectedLocations((previous) => selected ? previous.filter((value) => value !== location) : [...previous, location])} className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] text-left ${selected ? 'bg-blue-50 text-blue-700 font-semibold' : 'hover:bg-slate-50 text-slate-700'}`}><span className="truncate">{location}</span>{selected && <Check className="w-3.5 h-3.5 text-blue-600" />}</button>; })}
          </div>
        </div>}
      </div>
      {canExcel && <>
        <button type="button" onClick={onOpenImport} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors text-[14px] flex items-center justify-center gap-1.5 shadow-2xs shrink-0 whitespace-nowrap"><Upload className="w-4 h-4" />Import Excel</button>
        <button type="button" onClick={() => onExport(filteredItems)} className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl transition-colors text-[14px] flex items-center justify-center gap-1.5 shadow-2xs shrink-0 whitespace-nowrap"><Download className="w-4 h-4" />Xuất Excel</button>
      </>}
    </div>

    <div className="flex items-center justify-between px-1 text-xs text-slate-500"><span>Hiển thị {filteredItems.length}/{items.length} dòng</span><span>Đang lọc theo mã/tên EVN ở cả cột gốc và mới</span></div>
    <div className="flex-1 min-h-0 overflow-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
      <table className="min-w-[1700px] w-full border-collapse text-[14px]">
        <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700"><tr>
          <th className="border border-slate-200 px-2 py-2 text-center">STT</th>
          <th className="border border-slate-200 px-2 py-2 text-center whitespace-nowrap">Chờ tạo</th>
          {columns.map((column) => <th key={column.key} className={`border border-slate-200 px-2 py-2 text-center whitespace-nowrap ${column.key.includes('Code') ? 'w-[130px]' : column.key.includes('Name') ? 'min-w-[220px]' : column.key.includes('Unit') ? 'w-[90px]' : ''}`}>{column.label}</th>)}
        </tr></thead>
        <tbody>{filteredItems.map((item, index) => <tr key={item.id} onClick={() => setSelectedItem(item)} className="cursor-pointer bg-white hover:bg-blue-50">
          <td className="border border-slate-200 px-2 py-2 text-center">{index + 1}</td>
          <td className="border border-slate-200 px-2 py-2 text-center">
            {item.waitingToCreate && <Check className="mx-auto h-4 w-4 text-amber-600" aria-label="Đang chờ tạo" />}
          </td>
          {columns.map((column) => <td key={column.key} className={`border border-slate-200 px-2 py-2 ${column.numeric ? 'text-right whitespace-nowrap' : 'text-left'} ${column.key.includes('Code') ? 'font-mono whitespace-nowrap' : ''} ${column.key.includes('Name') ? 'min-w-[220px]' : column.key.includes('Unit') ? 'w-[90px] whitespace-nowrap' : ''} ${cellTone(item, column.key)}`}>{column.numeric ? formatNumber(Number(item[column.key])) : String(item[column.key] ?? '')}</td>)}
        </tr>)}</tbody>
      </table>
      {!filteredItems.length && <div className="p-10 text-center text-sm text-slate-400">Chưa có dữ liệu mapping phù hợp.</div>}
    </div>
    <MappingDetailModal item={selectedItem} existingItems={items} canManage={canManage} onClose={() => setSelectedItem(null)} onUpdate={async (item, updates) => { const updated = await onUpdate(item, updates); setSelectedItem(updated); return updated; }} />
  </div>;
};
