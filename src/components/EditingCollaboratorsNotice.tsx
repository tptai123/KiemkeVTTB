import { Users } from 'lucide-react';
import type { CollaboratorPresence } from '../types';

const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function EditingCollaboratorsNotice({ editors }: { editors: CollaboratorPresence[] }) {
  if (!editors.length) return null;

  return (
    <div role="status" aria-live="polite" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
      <p className="flex items-center gap-2 font-semibold"><Users size={16} aria-hidden="true" /> {editors.length} tài khoản khác đang mở form sửa bản ghi này</p>
      <ul className="mt-1 space-y-0.5 pl-6">
        {editors.map((editor) => {
          const start = editor.editingStartedAt ? Date.parse(editor.editingStartedAt) : NaN;
          return (
            <li key={editor.userId} className="wrap-anywhere">
              <strong>{editor.userName || editor.userId}</strong>{editor.userRole && ` · ${editor.userRole}`}
              {Number.isFinite(start) && ` · Mở lúc ${timeFormat.format(start)}`}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
