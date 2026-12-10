import { useCallback, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { Download, Filter, MapPin, PackageOpen, Plus, Upload, X } from 'lucide-react';
import { writeFile } from 'xlsx';
import { ImageZoomModal } from './ImageZoomModal';
import { ImportRecoveredMaterialsDialog, RecoveredMaterialFormDialog } from './RecoveredMaterialsDialogs';
import { MaterialChecklist, MaterialFilterTrigger, MaterialPopover, MaterialSearch, normalizeMaterialSearch } from './RecoveredMaterialsFilters';
import {
  createRecoveredMaterialsWorkbook,
  recoveredMaterialHeaders,
  recoveredMaterialsExcelRows,
  type RecoveredMaterial,
} from '../services/recoveredMaterialsExcel';
import { downloadFormattedExcel } from '../services/excelExport';
import {
  changeRecoveredMaterial,
  fetchRecoveredMaterials,
  insertRecoveredMaterials,
  RecoveredMaterialsAccessError,
  storeRecoveredMaterialPhoto,
  type RecoveredMaterialList,
  type StoredRecoveredMaterial,
} from '../services/recoveredMaterialsService';
import { ConcurrencyConflictError } from '../services/errors';
import type { EditingRecord } from '../services/collaboratorPresence';
import type { CollaboratorPresence } from '../types';

export interface RecoveredMaterialsControls {
  reload: () => Promise<boolean>;
}

interface RecoveredMaterialsModuleProps {
  ref?: Ref<RecoveredMaterialsControls>;
  canManage: boolean;
  canUseExcel: boolean;
  editingCollaborators: CollaboratorPresence[];
  onEditingRecordChange: (item: EditingRecord | null) => void;
  onReauthenticate: () => void;
  onShowToast: (message: string, type: 'success' | 'error' | 'info') => void;
}

const rowsPerPage = 100;
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 15 });
const actionClass = 'inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50';
const excelClass = 'flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-white disabled:opacity-50';
const emptyItems: StoredRecoveredMaterial[] = [];

function MaterialThumbnail({ item, onClick, className }: { item: RecoveredMaterial; onClick: () => void; className: string }) {
  const frame = `${className} inline-flex shrink-0 items-center justify-center bg-slate-50 align-middle`;
  return item.image ? (
    <button type="button" className={`${frame} cursor-zoom-in overflow-hidden hover:opacity-85`} onClick={(event) => { event.stopPropagation(); onClick(); }} aria-label={`Xem ảnh ${item.name}`}>
      <img src={item.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-contain" />
    </button>
  ) : null;
}

export function RecoveredMaterialsModule({ ref, canManage, canUseExcel, editingCollaborators, onEditingRecordChange, onReauthenticate, onShowToast }: RecoveredMaterialsModuleProps) {
  const [list, setList] = useState<RecoveredMaterialList | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogKind, setDialogKind] = useState<'add' | 'import' | null>(null);
  const [editing, setEditing] = useState<StoredRecoveredMaterial | null>(null);
  const [page, setPage] = useState(0);
  const [selectedImage, setSelectedImage] = useState<RecoveredMaterial | null>(null);
  const [codeQuery, setCodeQuery] = useState('');
  const [nameQuery, setNameQuery] = useState('');
  const [mobileQuery, setMobileQuery] = useState('');
  const [locations, setLocations] = useState(new Set<string>());
  const deferredCode = useDeferredValue(normalizeMaterialSearch(codeQuery));
  const deferredName = useDeferredValue(normalizeMaterialSearch(nameQuery));
  const deferredMobile = useDeferredValue(normalizeMaterialSearch(mobileQuery));
  const filterDialog = useRef<HTMLDialogElement>(null);
  const resultsPane = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const reportEditingState = useCallback((open: boolean) => {
    if (open && editing && list?.storage === 'supabase') {
      onEditingRecordChange({ id: String(editing.recordNumber), code: editing.code, name: editing.name });
    } else {
      onEditingRecordChange(null);
    }
  }, [editing, list?.storage, onEditingRecordChange]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');
    const closeOnDesktop = () => { if (desktop.matches) filterDialog.current?.close(); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setLoadError(null);
    setIsLoading(true);
    try {
      const result = await fetchRecoveredMaterials();
      if (id === requestId.current) setList(result);
      return true;
    } catch (error) {
      if (id === requestId.current) setLoadError(error instanceof Error ? error : new Error('Vui lòng thử lại.'));
      return false;
    } finally {
      if (id === requestId.current) setIsLoading(false);
    }
  }, []);

  useImperativeHandle(ref, () => ({ reload }), [reload]);

  useEffect(() => {
    void reload();
    return () => { requestId.current++; };
  }, [reload]);

  const getWriteStorage = (allowed: boolean) => {
    if (!allowed) throw new Error('Bạn không có quyền thực hiện thao tác này.');
    if (!list || isLoading || loadError) throw new Error('Chưa thể lưu vật tư thu hồi. Vui lòng thử lại.');
    return list.storage;
  };

  const saveMaterials = async (materials: RecoveredMaterial[], storage: RecoveredMaterialList['storage']) => {
    const count = await insertRecoveredMaterials(materials, storage);
    await reload();
    return count;
  };

  const changeMaterial = async (target: StoredRecoveredMaterial, replacement: RecoveredMaterial | null, photo?: Blob | null) => {
    const storage = getWriteStorage(canManage);
    try {
      const changed = replacement && photo ? { ...replacement, image: await storeRecoveredMaterialPhoto(photo, storage) } : replacement;
      await changeRecoveredMaterial(target, storage, changed);
    } catch (error) {
      if (error instanceof ConcurrencyConflictError) await reload();
      throw error;
    }
    await reload();
    onShowToast(replacement ? 'Đã cập nhật vật tư thu hồi.' : 'Đã xóa vật tư thu hồi.', 'success');
  };

  const items = list?.items ?? emptyItems;
  const indexed = useMemo(() => items.map((item) => ({
    item, code: normalizeMaterialSearch(item.code), name: normalizeMaterialSearch(item.name),
  })), [items]);
  const locationOptions = useMemo(() =>
    [...new Set(items.map((item) => item.location))].sort((a, b) => a.localeCompare(b, 'vi')),
  [items]);
  const filtered = useMemo(() => indexed.filter(({ item, code, name }) =>
    (!locations.size || locations.has(item.location)) &&
    code.includes(deferredCode) && name.includes(deferredName) &&
    (!deferredMobile || code.includes(deferredMobile) || name.includes(deferredMobile)),
  ), [indexed, locations, deferredCode, deferredName, deferredMobile]);

  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    if (resultsPane.current) resultsPane.current.scrollTop = 0;
  };
  const clearFilters = () => {
    setCodeQuery('');
    setNameQuery('');
    setMobileQuery('');
    setLocations(new Set());
    goToPage(0);
  };
  const selectedCount = locations.size;
  const hasFilters = Boolean(selectedCount || codeQuery.trim() || nameQuery.trim() || mobileQuery.trim());
  const locationChecklist = {
    label: 'Vị trí', options: locationOptions, selected: locations,
    onToggle: (value: string) => {
      const next = new Set(locations);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      setLocations(next);
      goToPage(0);
    },
    onClear: () => { setLocations(new Set()); goToPage(0); },
  };
  const pageCount = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const currentPage = Math.min(page, pageCount - 1);
  const rows = filtered.slice(currentPage * rowsPerPage, (currentPage + 1) * rowsPerPage);
  const writeDisabled = !list || Boolean(loadError) || isLoading;
  const canEditRow = canManage && !writeDisabled;
  const rowEditProps = (item: StoredRecoveredMaterial) => canEditRow ? {
    tabIndex: 0,
    onClick: () => setEditing(item),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        setEditing(item);
      }
    },
  } : {};
  const exportDisabled = !filtered.length || isLoading || Boolean(loadError);
  const exportExcel = async () => {
    const exportItems = filtered.map(({ item }) => item);
    try {
      await downloadFormattedExcel('Vat_tu_thu_hoi.xlsx', 'Vật tư thu hồi', recoveredMaterialHeaders, recoveredMaterialsExcelRows(exportItems), true);
      const localImages = exportItems.filter((item) => item.image.startsWith('data:')).length;
      onShowToast(localImages
        ? `Đã xuất ${exportItems.length} dòng. ${localImages} ảnh lưu trên trình duyệt không có liên kết Excel.`
        : `Đã xuất ${exportItems.length} dòng vật tư thu hồi.`, 'success');
    } catch {
      onShowToast('Không thể tải tệp Excel.', 'error');
    }
  };
  const emptyMessage = isLoading ? 'Đang tải vật tư thu hồi…' : hasFilters ? 'Không tìm thấy vật tư phù hợp.' : 'Chưa có vật tư thu hồi.';

  return (
    <section aria-label="Danh sách vật tư thu hồi" className="flex min-h-0 flex-1 flex-col gap-2 text-slate-900">
      <div className="relative z-20 flex shrink-0 flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs">
        <div className="flex w-full items-center gap-2 md:hidden">
          <MaterialSearch label="Tìm theo mã hoặc tên vật tư..." value={mobileQuery} onChange={(value) => { setMobileQuery(value); setCodeQuery(''); setNameQuery(''); goToPage(0); }} />
          <button type="button" aria-label="Bộ lọc nâng cao" onClick={() => filterDialog.current?.showModal()}
            className={`relative rounded-xl border p-2 ${selectedCount ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
            <Filter size={20} aria-hidden="true" />
            {selectedCount > 0 && <span className="absolute -top-1 -right-1 rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">{selectedCount}</span>}
          </button>
        </div>

        <div className="hidden min-w-0 flex-1 basis-[28rem] flex-wrap items-center gap-2 md:flex">
          <MaterialSearch label="Tìm mã vật tư..." value={codeQuery} className="min-w-36" onChange={(value) => { setCodeQuery(value); setMobileQuery(''); goToPage(0); }} />
          <MaterialSearch label="Tìm tên vật tư thu hồi..." value={nameQuery} className="min-w-44" onChange={(value) => { setNameQuery(value); setMobileQuery(''); goToPage(0); }} />
          <MaterialPopover label="Lọc vị trí" trigger={<MaterialFilterTrigger label={locations.size ? 'Vị trí' : 'Tất cả vị trí'} count={locations.size} icon={<MapPin size={16} className="text-slate-400" />} />}>
            <MaterialChecklist {...locationChecklist} />
          </MaterialPopover>
        </div>
        {(canUseExcel || canManage) && <div className="flex flex-wrap items-center gap-2">
          {canUseExcel && (
            <>
              <button type="button" className={`${excelClass} bg-violet-700 hover:bg-violet-800`} onClick={() => setDialogKind('import')} disabled={writeDisabled}>
                <Upload size={16} aria-hidden="true" /> Nhập Excel
              </button>
              <button type="button" className={`${excelClass} bg-emerald-700 hover:bg-emerald-800`} onClick={exportExcel} disabled={exportDisabled}>
                <Download size={16} aria-hidden="true" /> Xuất Excel
              </button>
            </>
          )}
          {canManage && (
            <button type="button" className={`${excelClass} bg-blue-600 hover:bg-blue-700`} onClick={() => setDialogKind('add')} disabled={writeDisabled}>
              <Plus size={16} aria-hidden="true" /> Thêm mới
            </button>
          )}
        </div>}
      </div>

      {list?.storage === 'local' && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Dữ liệu đang lưu trên trình duyệt này.{canUseExcel && ' Xuất Excel để chuyển dữ liệu khi Supabase sẵn sàng.'}
        </p>
      )}
      {canManage && dialogKind === 'add' && (
        <RecoveredMaterialFormDialog onClose={() => setDialogKind(null)} onSave={async (item, photo) => {
          const storage = getWriteStorage(canManage);
          const image = photo ? await storeRecoveredMaterialPhoto(photo, storage) : item.image;
          if (!await saveMaterials([{ ...item, image }], storage)) throw new Error('Vật tư thu hồi có cùng thông tin đã tồn tại.');
          onShowToast('Đã thêm vật tư thu hồi.', 'success');
        }} />
      )}
      {canManage && editing && (
        <RecoveredMaterialFormDialog initial={editing} onClose={() => setEditing(null)}
          onEditingChange={reportEditingState} otherEditors={editingCollaborators}
          onSave={(item, photo) => changeMaterial(editing, item, photo)} onDelete={() => changeMaterial(editing, null)} />
      )}
      {canUseExcel && dialogKind === 'import' && (
        <ImportRecoveredMaterialsDialog onClose={() => setDialogKind(null)}
          onDownloadTemplate={() => writeFile(createRecoveredMaterialsWorkbook([]), 'Mau_vat_tu_thu_hoi.xlsx')}
          onImport={async (materials) => {
            const count = await saveMaterials(materials, getWriteStorage(canUseExcel));
            const skipped = materials.length - count;
            const duplicates = skipped ? ` Bỏ qua ${skipped} dòng trùng.` : '';
            onShowToast(`Đã nhập ${count} dòng vật tư thu hồi.${duplicates}`, count ? 'success' : 'info');
          }} />
      )}
      {loadError && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <p role="alert">Không thể tải dữ liệu vật tư thu hồi. {loadError.message}</p>
          {loadError instanceof RecoveredMaterialsAccessError && loadError.reason === 'session' && (
            <button type="button" className="rounded-md bg-white px-2 py-1 font-semibold text-red-800 underline hover:bg-red-100" onClick={onReauthenticate}>
              Đăng nhập lại
            </button>
          )}
        </div>
      )}
      {hasFilters && (
        <div className="flex items-center justify-between gap-2 px-2 text-xs text-slate-600">
          <p role="status" className="min-w-0 wrap-anywhere">
            {filtered.length} kết quả
            {mobileQuery.trim() && <span className="hidden md:inline"> · {mobileQuery}</span>}
            {(codeQuery.trim() || nameQuery.trim()) && <span className="md:hidden"> · {[codeQuery, nameQuery].filter(Boolean).join(' / ')}</span>}
          </p>
          <button type="button" onClick={clearFilters} className="shrink-0 rounded-lg px-2 py-1 font-semibold text-red-700 hover:bg-red-50">Xóa bộ lọc</button>
        </div>
      )}

      <div ref={resultsPane} className="table-scrollbar min-h-0 flex-1 rounded-xl border border-slate-200 bg-white shadow-2xs" aria-busy={isLoading}>
        <table className="hidden w-full min-w-[1000px] border-collapse text-[14px] md:table">
          <thead className="sticky top-0 z-10 bg-slate-100 text-slate-900 shadow-xs">
            <tr>
              {recoveredMaterialHeaders.map((header) => (
                <th key={header} scope="col" className="border border-slate-200 px-2 py-2 text-center font-semibold whitespace-nowrap">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&_td]:border [&_td]:border-slate-200 [&_td]:py-1.5">
            {rows.map(({ item }, index) => {
              const stt = currentPage * rowsPerPage + index + 1;
              return (
                <tr key={item.recordNumber} {...rowEditProps(item)} className={`even:bg-slate-50/60 hover:bg-blue-50/70 ${canEditRow ? 'cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500' : ''}`}>
                  <td className="w-12 px-2 text-center tabular-nums text-slate-500">{stt}</td>
                  <td className="w-20 px-2">
                    <div className="flex min-h-8 items-center justify-center">
                      <MaterialThumbnail item={item} onClick={() => setSelectedImage(item)} className="h-8 w-11 rounded" />
                    </div>
                  </td>
                  <td className="w-36 px-2 font-mono wrap-anywhere text-blue-700">{item.code}</td>
                  <td className="min-w-60 px-3 leading-snug wrap-anywhere">{item.name}</td>
                  <td className="w-16 px-2 text-center wrap-anywhere">{item.unit}</td>
                  <td className="w-24 pr-2.5 pl-2 text-right tabular-nums">{numberFormat.format(item.quantity)}</td>
                  <td className="w-28 pr-2.5 pl-2 text-right tabular-nums">{item.weightKg === null ? '' : numberFormat.format(item.weightKg)}</td>
                  <td className="min-w-28 px-2 leading-snug wrap-anywhere">{item.location}</td>
                  <td className="min-w-40 px-3 leading-snug wrap-anywhere whitespace-pre-wrap">{item.notes}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul aria-label="Vật tư thu hồi" className="space-y-2.5 p-2 md:hidden">
          {rows.map(({ item }) => (
            <li key={item.recordNumber} {...rowEditProps(item)} className={`rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs ${canEditRow ? 'cursor-pointer hover:border-blue-200 focus-visible:outline-2 focus-visible:outline-blue-500' : ''}`}>
              {(item.code || item.unit) && (
                <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
                  {item.code && <span className="rounded-lg border border-blue-100 bg-blue-50 px-2 py-0.5 font-mono font-bold wrap-anywhere text-blue-700">{item.code}</span>}
                  {item.unit && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">{item.unit}</span>}
                </div>
              )}
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h3 className="text-sm leading-snug font-semibold wrap-anywhere">{item.name}</h3>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-500">
                    <span>Số lượng <strong className="ml-1 text-slate-900 tabular-nums">{numberFormat.format(item.quantity)}</strong></span>
                    {item.weightKg !== null && <span>Quy đổi <strong className="ml-1 text-slate-900 tabular-nums">{numberFormat.format(item.weightKg)} kg</strong></span>}
                  </div>
                  {item.location && <p className="flex items-start gap-1 text-xs text-slate-500">
                    <MapPin size={14} aria-hidden="true" className="shrink-0 text-slate-400" />
                    <span>Vị trí <span className="ml-1 font-medium wrap-anywhere text-slate-900">{item.location}</span></span>
                  </p>}
                </div>
                <MaterialThumbnail item={item} onClick={() => setSelectedImage(item)} className="size-14 rounded-xl border border-slate-200 p-0.5" />
              </div>
              {item.notes && <p className="mt-2 border-t border-slate-100 pt-2 text-xs wrap-anywhere whitespace-pre-wrap text-slate-600">{item.notes}</p>}
            </li>
          ))}
        </ul>
        {!rows.length && !loadError && (
          <div className="px-4 py-12 text-center text-sm font-semibold text-slate-600">
            <PackageOpen aria-hidden="true" className="mx-auto mb-2 size-10 text-slate-300" />
            {emptyMessage}
          </div>
        )}
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-slate-600">
          <button type="button" className={actionClass} disabled={currentPage === 0} onClick={() => goToPage(currentPage - 1)}>Trang trước</button>
          <span>Trang {currentPage + 1} / {pageCount}</span>
          <button type="button" className={actionClass} disabled={currentPage + 1 === pageCount} onClick={() => goToPage(currentPage + 1)}>Trang sau</button>
        </div>
      )}
      {selectedImage && (
        <ImageZoomModal isOpen imageUrl={selectedImage.image} itemName={selectedImage.name} onClose={() => setSelectedImage(null)} />
      )}
      <dialog ref={filterDialog} aria-labelledby="recovered-filter-title" onClick={(event) => {
        if (event.target === event.currentTarget) filterDialog.current?.close();
      }} className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none overflow-hidden rounded-t-3xl bg-white backdrop:bg-slate-900/60">
        <div className="flex max-h-[88dvh] flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3">
            <h2 id="recovered-filter-title" className="text-base font-bold">Bộ lọc vật tư thu hồi</h2>
            <button type="button" aria-label="Đóng bộ lọc" className="rounded-lg p-1 text-slate-500 hover:bg-slate-200" onClick={() => filterDialog.current?.close()}><X size={20} /></button>
          </div>
          <div className="overflow-y-auto p-3.5">
            <div className="rounded-xl border border-slate-200 p-2.5"><MaterialChecklist {...locationChecklist} /></div>
          </div>
          <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 p-3.5">
            <button type="button" onClick={clearFilters} disabled={!hasFilters} className="rounded-xl px-3 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40">Đặt lại</button>
            <button type="button" onClick={() => filterDialog.current?.close()} className="flex-1 rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Xem kết quả ({filtered.length})</button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
