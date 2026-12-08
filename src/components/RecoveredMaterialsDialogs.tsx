import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Download, FileSpreadsheet, PackagePlus, Pencil, Save, Trash2, Upload, X } from 'lucide-react';
import { readRecoveredMaterialsExcel, type RecoveredMaterial } from '../services/recoveredMaterialsExcel';
import { RecoveredMaterialPhotoField } from './RecoveredMaterialPhotoField';
import { EditingCollaboratorsNotice } from './EditingCollaboratorsNotice';
import type { CollaboratorPresence } from '../types';

const cancelClass = 'rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const submitClass = 'rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50';
const fieldClass = 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm leading-snug focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 focus:outline-none aria-invalid:border-red-500 aria-invalid:focus:ring-red-500/25';

function MaterialsDialog({ title, icon, children, busy = false, materialForm = false, headerAction, onClose }: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  busy?: boolean;
  materialForm?: boolean;
  headerAction?: ReactNode;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);

  return (
    <dialog ref={dialog} aria-labelledby="recovered-dialog-title" className={`overflow-y-auto border border-slate-200 bg-white text-slate-900 shadow-2xl backdrop:bg-slate-900/60 ${materialForm
      ? 'fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none rounded-t-3xl backdrop:backdrop-blur-xs sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[90dvh] sm:w-[calc(100%-2rem)] sm:max-w-3xl sm:rounded-2xl'
      : 'm-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-2xl rounded-2xl'}`}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className={`sticky top-0 z-20 px-4 py-3 text-white sm:px-5 ${materialForm ? 'bg-blue-600' : 'bg-slate-900'}`}>
        {materialForm && <div aria-hidden="true" className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/40 sm:hidden" />}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={`shrink-0 rounded-xl p-2 ${materialForm ? 'bg-blue-700/70' : 'bg-blue-600'}`} aria-hidden="true">{icon}</span>
            <h2 id="recovered-dialog-title" className="text-base leading-tight font-bold sm:text-lg">{title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerAction}
            <button type="button" aria-label="Đóng" className={`rounded-xl p-1.5 hover:text-white disabled:opacity-50 ${materialForm ? 'text-blue-100 hover:bg-blue-700' : 'text-slate-300 hover:bg-slate-800'}`} onClick={onClose} disabled={busy}><X size={20} /></button>
          </div>
        </div>
      </div>
      {children}
    </dialog>
  );
}

const identityFields = [
  { key: 'code', label: 'Mã vật tư' },
  { key: 'name', label: 'Tên vật tư thu hồi', required: true, rows: 2 },
] as const;
const detailFields = [
  { key: 'unit', label: 'ĐVT', required: true },
  { key: 'quantity', label: 'Số lượng', required: true, numeric: true },
  { key: 'weightKg', label: 'Quy đổi (Kg)', numeric: true },
  { key: 'location', label: 'Vị trí' },
] as const;
const notesField = { key: 'notes', label: 'Ghi chú', rows: 3 } as const;
const fields = [...identityFields, ...detailFields, notesField] as const;

export function RecoveredMaterialFormDialog({ initial, otherEditors = [], onEditingChange, onSave, onDelete, onClose }: {
  initial?: RecoveredMaterial;
  otherEditors?: CollaboratorPresence[];
  onEditingChange?: (open: boolean) => void;
  onSave: (item: RecoveredMaterial, photo: Blob | null) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState<'saving' | 'deleting' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoPending, setPhotoPending] = useState(false);

  useEffect(() => {
    if (confirmDelete || !onEditingChange) return;
    onEditingChange(true);
    return () => onEditingChange(false);
  }, [confirmDelete, onEditingChange]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || photoPending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const read = (key: string) => String(data.get(key) ?? '').trim();
    const readNumber = (key: string) => Number(read(key).replace(',', '.'));
    const nextErrors: Record<string, string> = {};
    for (const field of fields) {
      const value = read(field.key);
      if ('required' in field && !value) {
        nextErrors[field.key] = `Vui lòng nhập ${field.label === 'ĐVT' ? 'đơn vị tính' : field.label.toLowerCase()}.`;
      } else if ('numeric' in field && value && (!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(readNumber(field.key)))) {
        nextErrors[field.key] = 'Vui lòng nhập số lớn hơn hoặc bằng 0.';
      }
    }
    setErrors(nextErrors);
    setSaveError('');
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      (form.elements.namedItem(firstError) as HTMLElement | null)?.focus();
      return;
    }

    setBusy('saving');
    try {
      await onSave({
        image: initial?.image ?? '', code: read('code'), name: read('name'), unit: read('unit'),
        quantity: readNumber('quantity'), weightKg: read('weightKg') ? readNumber('weightKg') : null,
        location: read('location'), notes: read('notes'),
      }, photo);
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Không thể lưu vật tư thu hồi.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!onDelete || busy) return;
    setSaveError('');
    setBusy('deleting');
    try {
      await onDelete();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Không thể xóa vật tư thu hồi.');
    } finally {
      setBusy(null);
    }
  };

  const stopDeleting = () => {
    setConfirmDelete(false);
    setSaveError('');
  };

  const renderField = (field: typeof fields[number]) => {
    const id = `recovered-material-${field.key}`;
    const required = 'required' in field;
    const error = errors[field.key];
    const numeric = 'numeric' in field;
    const props = {
      id, name: field.key, required, disabled: Boolean(busy),
      defaultValue: initial?.[field.key] ?? '',
      'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined,
      onChange: () => { if (error) setErrors((previous) => ({ ...previous, [field.key]: '' })); },
    };
    return (
      <div key={field.key} className="min-w-0">
        <label htmlFor={id} className="mb-1 block text-xs font-semibold text-slate-700">{field.label}{required && <span aria-hidden="true" className="ml-1 text-red-600">*</span>}</label>
        {'rows' in field ? (
          <textarea {...props} className={`${fieldClass} block resize-y`} rows={field.rows} />
        ) : (
          <input {...props} className={`${fieldClass} ${field.key === 'code' ? 'font-mono font-semibold' : numeric ? 'text-right font-semibold tabular-nums' : ''}`} type="text" inputMode={numeric ? 'decimal' : undefined} />
        )}
        {error && <p id={`${id}-error`} className="mt-1 text-xs font-medium text-red-700" role="alert">{error}</p>}
      </div>
    );
  };

  return (
    <MaterialsDialog title={confirmDelete ? 'Xác nhận xóa vật tư thu hồi' : initial ? 'Sửa vật tư thu hồi' : 'Thêm vật tư thu hồi'}
      icon={confirmDelete ? <Trash2 size={19} /> : initial ? <Pencil size={19} /> : <PackagePlus size={19} />}
      materialForm={!confirmDelete} onClose={confirmDelete ? stopDeleting : onClose} busy={Boolean(busy)}
      headerAction={!confirmDelete && onDelete && (
        <button type="button" title="Xóa vật tư thu hồi" aria-label="Xóa" className="rounded-xl bg-red-500/25 p-1.5 text-red-100 hover:bg-red-600 hover:text-white disabled:opacity-50" disabled={Boolean(busy) || photoPending}
          onClick={() => { setSaveError(''); setConfirmDelete(true); }}>
          <Trash2 size={20} aria-hidden="true" />
        </button>
      )}>
      <form noValidate onSubmit={save} hidden={confirmDelete}>
        <div className="space-y-4 p-4 sm:p-5">
          <EditingCollaboratorsNotice editors={otherEditors} />
          {saveError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{saveError}</p>}
          <div className="flex flex-col items-stretch gap-4 sm:flex-row">
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">{identityFields.map(renderField)}</div>
            {!confirmDelete && <RecoveredMaterialPhotoField image={initial?.image ?? ''} photo={photo} disabled={Boolean(busy)} onChange={setPhoto} onPending={setPhotoPending} />}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{detailFields.map(renderField)}</div>
          {renderField(notesField)}
        </div>
        <div className="sticky bottom-0 z-10 flex justify-end gap-2.5 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur-xs sm:px-5">
          <button type="button" className={`${cancelClass} flex-1 px-5 py-2.5 sm:flex-none`} onClick={onClose} disabled={Boolean(busy)}>Hủy</button>
          <button type="submit" className={`${submitClass} inline-flex flex-1 items-center justify-center gap-2 px-5 py-2.5 font-bold shadow-md shadow-blue-500/25 sm:flex-none`} disabled={Boolean(busy) || photoPending}>
            <Save size={16} aria-hidden="true" /> {busy === 'saving' ? 'Đang lưu…' : initial ? 'Lưu thay đổi' : 'Lưu'}
          </button>
        </div>
      </form>
      {confirmDelete && (
        <>
          <div className="space-y-2 p-4 text-sm sm:px-5">
            <p className="wrap-anywhere">Bạn có chắc muốn xóa <strong>{initial?.name}</strong> khỏi danh sách vật tư thu hồi?</p>
            {saveError && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700" role="alert">{saveError}</p>}
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
            <button type="button" className={cancelClass} onClick={stopDeleting} disabled={Boolean(busy)} autoFocus>Quay lại</button>
            <button type="button" className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" onClick={remove} disabled={Boolean(busy)}>{busy === 'deleting' ? 'Đang xóa…' : 'Xác nhận xóa'}</button>
          </div>
        </>
      )}
    </MaterialsDialog>
  );
}

export function ImportRecoveredMaterialsDialog({ onImport, onDownloadTemplate, onClose }: {
  onImport: (items: RecoveredMaterial[]) => Promise<void>;
  onDownloadTemplate: () => void;
  onClose: () => void;
}) {
  const [file, setFile] = useState<{ name: string; items: RecoveredMaterial[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'reading' | 'importing' | null>(null);

  const selectFile = async (excel: File) => {
    setBusy('reading');
    setFile(null);
    setError('');
    try {
      setFile({ name: excel.name, items: readRecoveredMaterialsExcel(await excel.arrayBuffer()) });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Không đọc được tệp Excel.');
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!file || busy) return;
    setBusy('importing');
    setError('');
    try {
      await onImport(file.items);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Không thể nhập vật tư thu hồi.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <MaterialsDialog title="Nhập Excel vật tư thu hồi" icon={<FileSpreadsheet size={19} />} onClose={onClose} busy={Boolean(busy)}>
      <div className="space-y-3 p-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-blue-900">
          <div className="text-xs">
            <p className="font-semibold">Tệp mẫu Vật tư thu hồi</p>
            <p>Cột Hình ảnh dùng đường dẫn HTTP hoặc HTTPS.</p>
          </div>
          <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100" onClick={() => {
            try { onDownloadTemplate(); }
            catch { setError('Không thể tải tệp mẫu Excel.'); }
          }}>
            <Download size={15} aria-hidden="true" /> Tải tệp mẫu
          </button>
        </div>
        <label className="relative flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-3 hover:border-blue-400 focus-within:border-blue-500">
          <input aria-label="Chọn tệp Excel" type="file" accept=".xlsx,.xls" disabled={Boolean(busy)}
            className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default" onChange={(event) => {
              const excel = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (excel) void selectFile(excel);
            }} />
          <span className="rounded-xl bg-blue-100 p-2 text-blue-700"><Upload size={18} aria-hidden="true" /></span>
          <span className="min-w-0 text-sm font-semibold wrap-anywhere">{busy === 'reading' ? 'Đang đọc tệp…' : file?.name ?? 'Chọn hoặc kéo thả tệp Excel'}<span className="block text-xs font-normal text-slate-500">Hỗ trợ .xlsx và .xls</span></span>
        </label>
        {file && <p className="text-sm text-slate-700" role="status">Đã đọc {file.items.length} dòng. Các dòng trùng hoàn toàn sẽ được bỏ qua khi nhập.</p>}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
        <button type="button" className={cancelClass} onClick={onClose} disabled={Boolean(busy)}>Hủy</button>
        <button type="button" className={submitClass} onClick={confirm} disabled={!file || Boolean(busy)}>{busy === 'importing' ? 'Đang nhập…' : 'Xác nhận nhập'}</button>
      </div>
    </MaterialsDialog>
  );
}
