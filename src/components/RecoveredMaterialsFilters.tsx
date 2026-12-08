import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export const normalizeMaterialSearch = (value: string) => value.trim().toLowerCase()
  .normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

export function MaterialSearch({ label, value, onChange, className = '' }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div className={`relative flex-1 ${className || 'min-w-0'}`}>
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
      <input type="text" aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-sm focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/25 md:py-1.5" />
      {value && (
        <button type="button" aria-label={`Xóa: ${label}`} onClick={() => onChange('')}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-red-500 hover:bg-red-50 hover:text-red-700">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function MaterialPopover({ label, trigger, children }: { label: string; trigger: ReactNode; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (details.current?.open && !details.current.contains(event.target as Node)) details.current.open = false;
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  return (
    <details ref={details} className="relative shrink-0" onKeyDown={(event) => {
      if (event.key === 'Escape' && details.current?.open) {
        details.current.open = false;
        details.current.querySelector('summary')?.focus();
      }
    }}>
      <summary aria-label={label} className="flex cursor-pointer list-none items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-100 md:py-1.5 [&::-webkit-details-marker]:hidden">
        {trigger}
      </summary>
      <div className="absolute top-full right-0 z-20 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
        {children}
      </div>
    </details>
  );
}

interface ChecklistProps {
  label: string;
  options: string[];
  selected: Set<string>;
  onToggle: (value: string) => void;
  onClear: () => void;
}

export function MaterialChecklist({ label, options, selected, onToggle, onClear }: ChecklistProps) {
  const [search, setSearch] = useState('');
  const visible = options.filter((value) => normalizeMaterialSearch(value).includes(normalizeMaterialSearch(search)));

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="sr-only">{label}</legend>
      <div className="flex items-center justify-between px-1 text-xs">
        <span className="font-semibold text-slate-700">{label}</span>
        {selected.size > 0 && <button type="button" className="text-red-700 hover:underline" onClick={onClear}>Bỏ chọn</button>}
      </div>
      <MaterialSearch label={`Tìm ${label.toLowerCase()}`} value={search} onChange={setSearch} />
      <div className="max-h-44 space-y-0.5 overflow-y-auto">
        {visible.map((value) => (
          <label key={value} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-blue-600" checked={selected.has(value)} onChange={() => onToggle(value)} />
            <span className="wrap-anywhere">{value || 'Chưa có thông tin'}</span>
          </label>
        ))}
        {visible.length === 0 && <p className="px-2 py-1 text-xs text-slate-500">Không có lựa chọn phù hợp.</p>}
      </div>
    </fieldset>
  );
}

export function MaterialFilterTrigger({ icon, label, count }: { icon: ReactNode; label: string; count: number }) {
  return (
    <>
      {icon}
      <span className={count ? 'font-semibold whitespace-nowrap text-blue-700' : 'whitespace-nowrap'}>{label}{count > 0 && ` (${count})`}</span>
      <ChevronDown size={14} aria-hidden="true" className="text-slate-400" />
    </>
  );
}
