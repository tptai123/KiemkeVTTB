import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { MappingItem } from '../types';

interface Props {
  item: MappingItem | null;
  existingItems: MappingItem[];
  canManage: boolean;
  onClose: () => void;
  onUpdate: (item: MappingItem, updates: Partial<MappingItem>) => Promise<MappingItem>;
}

const editable = 'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 disabled:text-slate-500';
const readOnly = 'w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm text-slate-700';
const formatNumber = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(value);

export const MappingDetailModal: React.FC<Props> = ({ item, existingItems, canManage, onClose, onUpdate }) => {
  const [draft, setDraft] = useState<MappingItem | null>(item);
  const [savedDraft, setSavedDraft] = useState<MappingItem | null>(item);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft(item); setSavedDraft(item); }, [item]);
  if (!draft) return null;

  const setValue = (key: keyof MappingItem, value: string | boolean) => setDraft((old) => old ? { ...old, [key]: value } : old);
  const hasChanges = Boolean(draft && savedDraft && JSON.stringify({ ...draft, id: undefined }) !== JSON.stringify({ ...savedDraft, id: undefined }));
  const duplicateWarnings = (() => {
    const candidate = draft.evnNewCode.trim().toLowerCase();
    if (!candidate) return [];
    return existingItems.filter((other) => {
      if (other.id === draft.id) return false;
      const originalComplete = Boolean(other.evnOriginalCode.trim() && other.evnOriginalName.trim() && other.evnUnit.trim());
      const newComplete = Boolean(other.evnNewCode.trim() && other.evnNewName.trim() && other.newUnit.trim());
      if (originalComplete === newComplete) return false;
      const retainedCode = originalComplete ? other.evnOriginalCode : other.evnNewCode;
      return retainedCode.trim().toLowerCase() === candidate;
    });
  })();
  const apply = (side: 'original' | 'new') => setDraft((old) => old ? side === 'original'
    ? { ...old, evnNewCode: '', evnNewName: '', newUnit: '' }
    : { ...old, evnOriginalCode: '', evnOriginalName: '', evnUnit: '' } : old);
  const pasteTriplet = (event: React.ClipboardEvent<HTMLInputElement>, keys: [keyof MappingItem, keyof MappingItem, keyof MappingItem]) => {
    const values = event.clipboardData.getData('text').split(/\r?\n/)[0]?.split('\t');
    if (!values || values.length < 3) return;
    event.preventDefault();
    setDraft((old) => old ? { ...old, [keys[0]]: values[0].trim(), [keys[1]]: values[1].trim(), [keys[2]]: values[2].trim() } : old);
  };
  const save = async () => {
    setSaving(true);
    try {
      const updated = await onUpdate(item!, {
        evnOriginalCode: draft.evnOriginalCode, evnOriginalName: draft.evnOriginalName, evnUnit: draft.evnUnit,
        evnNewCode: draft.evnNewCode, evnNewName: draft.evnNewName, newUnit: draft.newUnit,
        location: draft.location, waitingToCreate: draft.waitingToCreate,
      });
      setSavedDraft(updated);
      setDraft(updated);
    } finally { setSaving(false); }
  };
  const group = (side: 'original' | 'new') => {
    const original = side === 'original';
    const codeKey = original ? 'evnOriginalCode' : 'evnNewCode';
    const nameKey = original ? 'evnOriginalName' : 'evnNewName';
    const unitKey = original ? 'evnUnit' : 'newUnit';
    return <section className="border-b border-slate-200 py-5">
      <div className="mb-3 flex items-center justify-between"><h4 className={`text-sm font-bold uppercase tracking-wide ${original ? 'text-indigo-700' : 'text-emerald-700'}`}>{original ? 'Thông tin EVN gốc' : 'Thông tin EVN mới'}</h4><div className="flex items-center gap-2">{!original && <button type="button" disabled={!canManage} onClick={() => setValue('waitingToCreate', true)} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50">Tạo mã mới</button>}<button type="button" disabled={!canManage} onClick={() => apply(side)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${original ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>Áp dụng</button></div></div>
      <div className="grid grid-cols-[minmax(125px,0.8fr)_minmax(300px,2.2fr)_minmax(90px,0.55fr)] gap-3">
        <div><label className="mb-1 block text-xs font-semibold text-slate-500">{original ? 'Mã EVN gốc' : 'Mã EVN mới'}</label><input className={`${editable} font-mono ${!original && duplicateWarnings.length ? 'border-red-400 ring-2 ring-red-100' : ''}`} disabled={!canManage} value={String(draft[codeKey])} onPaste={(event) => pasteTriplet(event, [codeKey, nameKey, unitKey])} onChange={(event) => setValue(codeKey, event.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-semibold text-slate-500">{original ? 'Tên EVN gốc' : 'Tên EVN mới'}</label><input className={editable} disabled={!canManage} value={String(draft[nameKey])} onChange={(event) => setValue(nameKey, event.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-semibold text-slate-500">{original ? 'ĐVT EVN gốc' : 'ĐVT mới'}</label><input className={editable} disabled={!canManage} value={String(draft[unitKey])} onChange={(event) => setValue(unitKey, event.target.value)} /></div>
      </div>
      {!original && duplicateWarnings.length > 0 && <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"><div className="font-bold">Cảnh báo trùng mã EVN mới</div><div className="mt-1 space-y-1">{duplicateWarnings.map((warning) => <div key={warning.id}>Mã này đang trùng với Mã ERP <strong>{warning.erpCode || '—'}</strong>, Tên EVN <strong>{warning.evnOriginalName || warning.evnNewName || '—'}</strong>.</div>)}</div></div>}
    </section>;
  };

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
    <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
      <div className="flex items-center justify-between bg-blue-600 px-5 py-4 text-white"><h3 className="text-lg font-bold">Thông tin vật tư Mapping</h3><button type="button" onClick={onClose} className="rounded-xl p-2 text-blue-100 hover:bg-blue-700 hover:text-white"><X className="h-5 w-5" /></button></div>
      <div className="overflow-y-auto px-5 text-sm">
        <section className="border-b border-slate-200 py-5"><h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-blue-700">Thông tin ERP</h4><div className="grid grid-cols-[minmax(125px,0.8fr)_minmax(300px,2.2fr)_minmax(90px,0.55fr)] gap-3"><div><label className="mb-1 block text-xs font-semibold text-slate-500">Mã ERP</label><div className={readOnly}>{draft.erpCode || '—'}</div></div><div><label className="mb-1 block text-xs font-semibold text-slate-500">Tên ERP</label><div className={readOnly}>{draft.erpName || '—'}</div></div><div><label className="mb-1 block text-xs font-semibold text-slate-500">ĐVT ERP</label><div className={readOnly}>{draft.erpUnit || '—'}</div></div></div></section>
        {group('original')}
        {group('new')}
        <section className="py-5"><h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-700">Thông tin kho</h4><div className="grid grid-cols-4 gap-3"><div><label className="mb-1 block text-xs font-semibold text-slate-500">Kho</label><div className={readOnly}>{draft.warehouse || '—'}</div></div><div><label className="mb-1 block text-xs font-semibold text-slate-500">Vị trí</label><input className={editable} disabled={!canManage} value={draft.location} onChange={(event) => setValue('location', event.target.value)} /></div><div><label className="mb-1 block text-xs font-semibold text-slate-500">Số lượng</label><div className={`${readOnly} text-right`}>{formatNumber(draft.quantity)}</div></div><div><label className="mb-1 block text-xs font-semibold text-slate-500">Đơn giá</label><div className={`${readOnly} text-right`}>{formatNumber(draft.unitPrice)}</div></div></div></section>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4"><button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">Đóng</button>{hasChanges && <button type="button" onClick={() => savedDraft && setDraft(savedDraft)} className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100">Hoàn tác</button>}<button type="button" disabled={!canManage || saving || !hasChanges} onClick={() => void save()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</button></div>
    </div>
  </div>;
};
