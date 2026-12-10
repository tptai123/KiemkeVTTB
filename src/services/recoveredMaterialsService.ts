import { supabase } from '../lib/supabase';
import type { RecoveredMaterial } from './recoveredMaterialsExcel';
import { ConcurrencyConflictError } from './errors';

interface RecoveryRow {
  hinh_anh: string;
  ma_vat_tu: string;
  ten_vat_tu: string;
  dvt: string;
  so_luong: number;
  quy_doi_kg: number | null;
  vi_tri: string;
  ghi_chu: string;
}

export interface StoredRecoveredMaterial extends RecoveredMaterial {
  recordNumber: number;
  signature: string;
}

interface LocalMaterialRecord {
  signature: string;
  item: RecoveredMaterial;
}

export interface RecoveredMaterialList {
  items: StoredRecoveredMaterial[];
  storage: 'supabase' | 'local';
}

export class RecoveredMaterialsAccessError extends Error {
  constructor(public readonly reason: 'session' | 'permission') {
    super(reason === 'session'
      ? 'Phiên Supabase đã hết hạn hoặc chưa được khôi phục.'
      : 'Tài khoản đã đăng nhập nhưng Supabase chưa cấp quyền đọc bảng Vật tư thu hồi.');
    this.name = 'RecoveredMaterialsAccessError';
  }
}

const table = 'vat_tu_thu_hoi';
const localStore = 'materials';
const pageSize = 500;
const photoUploads = new WeakMap<Blob, Promise<string>>();

export async function storeRecoveredMaterialPhoto(photo: Blob, storage: RecoveredMaterialList['storage']): Promise<string> {
  if (storage === 'local') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
      reader.readAsDataURL(photo);
    });
  }

  const client = supabase;
  if (!client) throw new Error('Chưa cấu hình kết nối Supabase.');
  const uploaded = photoUploads.get(photo);
  if (uploaded) return uploaded;
  const upload = (async () => {
    const id = crypto.subtle
      ? new Uint8Array(await crypto.subtle.digest('SHA-256', await photo.arrayBuffer()))
      : crypto.getRandomValues(new Uint8Array(16));
    const fileName = Array.from(id, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const bucket = client.storage.from('File all');
    const path = `vat_tu_thu_hoi/${fileName}.jpg`;
    const { error } = await bucket.upload(path, photo, { contentType: 'image/jpeg', cacheControl: '3600', upsert: true });
    if (error) throw new Error(`Không thể tải ảnh lên Supabase. ${error.message}`);
    return bucket.getPublicUrl(path).data.publicUrl;
  })();
  photoUploads.set(photo, upload);
  try {
    return await upload;
  } catch (error) {
    photoUploads.delete(photo);
    throw error;
  }
}

const toRow = (item: RecoveredMaterial): RecoveryRow => ({
  hinh_anh: item.image,
  ma_vat_tu: item.code,
  ten_vat_tu: item.name,
  dvt: item.unit,
  so_luong: item.quantity,
  quy_doi_kg: item.weightKg,
  vi_tri: item.location,
  ghi_chu: item.notes,
});

const fromRow = (row: RecoveryRow & { id: string; stt: number }): StoredRecoveredMaterial => ({
  recordNumber: row.stt,
  signature: row.id,
  image: row.hinh_anh,
  code: row.ma_vat_tu,
  name: row.ten_vat_tu,
  unit: row.dvt,
  quantity: Number(row.so_luong),
  weightKg: row.quy_doi_kg === null ? null : Number(row.quy_doi_kg),
  location: row.vi_tri,
  notes: row.ghi_chu,
});

function openLocalDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(table, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(localStore, { autoIncrement: true });
      store.createIndex('signature', 'signature', { unique: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function fetchLocalMaterials(): Promise<RecoveredMaterialList> {
  const database = await openLocalDatabase();
  try {
    const items = await new Promise<StoredRecoveredMaterial[]>((resolve, reject) => {
      const items: StoredRecoveredMaterial[] = [];
      const request = database.transaction(localStore).objectStore(localStore).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { resolve(items); return; }
        const { item, signature } = cursor.value as LocalMaterialRecord;
        items.push({ ...item, recordNumber: Number(cursor.primaryKey), signature });
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
    return { items, storage: 'local' };
  } finally {
    database.close();
  }
}

export async function fetchRecoveredMaterials(): Promise<RecoveredMaterialList> {
  const client = supabase;
  if (!client) return fetchLocalMaterials();

  const { data: { session }, error: sessionError } = await client.auth.getSession();
  if (sessionError || !session) throw new RecoveredMaterialsAccessError('session');

  const items: StoredRecoveredMaterial[] = [];
  for (let lastId = 0; ; ) {
    const { data, error, status } = await client.from(table).select('*').gt('stt', lastId).order('stt').limit(pageSize);
    if (error) {
      if (lastId === 0 && ['42P01', 'PGRST205'].includes(error.code)) return fetchLocalMaterials();
      if (status === 401) throw new RecoveredMaterialsAccessError('session');
      if (status === 403 || error.code === '42501') throw new RecoveredMaterialsAccessError('permission');
      throw new Error(error.message);
    }
    if (data.length === 0) return { items, storage: 'supabase' };
    items.push(...data.map(fromRow));
    lastId = data[data.length - 1].stt;
  }
}

export async function changeRecoveredMaterial(
  target: StoredRecoveredMaterial,
  storage: RecoveredMaterialList['storage'],
  replacement: RecoveredMaterial | null,
): Promise<void> {
  const conflict = () => new ConcurrencyConflictError('Vật tư vừa được sửa hoặc xóa. Hãy đóng hộp thoại rồi mở lại từ danh sách mới.');
  const duplicate = () => new Error('Vật tư thu hồi có cùng thông tin đã tồn tại.');
  if (storage === 'supabase') {
    if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
    const source = supabase.from(table);
    const query = replacement ? source.update(toRow(replacement)) : source.delete();
    const { data, error } = await query.eq('stt', target.recordNumber).eq('id', target.signature).select('stt');
    if (error?.code === '23505') throw duplicate();
    if (error) throw new Error(error.message);
    if (!data?.length) throw conflict();
    return;
  }

  const database = await openLocalDatabase();
  try {
    const changed = await new Promise<boolean>((resolve, reject) => {
      const transaction = database.transaction(localStore, 'readwrite');
      const store = transaction.objectStore(localStore);
      const request = store.get(target.recordNumber);
      let changed = false;
      request.onsuccess = () => {
        const current = request.result as LocalMaterialRecord | undefined;
        if (current?.signature !== target.signature) return;
        if (replacement) {
          store.put({ item: replacement, signature: JSON.stringify(toRow(replacement)) }, target.recordNumber);
        } else {
          store.delete(target.recordNumber);
        }
        changed = true;
      };
      transaction.oncomplete = () => resolve(changed);
      transaction.onabort = () => reject(transaction.error?.name === 'ConstraintError' ? duplicate() : transaction.error);
    });
    if (!changed) throw conflict();
  } finally {
    database.close();
  }
}

export async function insertRecoveredMaterials(materials: RecoveredMaterial[], storage: RecoveredMaterialList['storage']): Promise<number> {
  const unique = new Map(materials.map((item) => [JSON.stringify(toRow(item)), item]));
  if (storage === 'supabase') {
    if (!supabase) throw new Error('Chưa cấu hình kết nối Supabase.');
    const { count, error } = await supabase.from(table).upsert([...unique.values()].map(toRow), {
      onConflict: 'id', ignoreDuplicates: true, count: 'exact',
    });
    if (error) throw new Error(error.message);
    return count ?? 0;
  }

  const database = await openLocalDatabase();
  try {
    return await new Promise<number>((resolve, reject) => {
      const transaction = database.transaction(localStore, 'readwrite');
      const store = transaction.objectStore(localStore);
      const index = store.index('signature');
      let added = 0;
      for (const [signature, item] of unique) {
        const request = index.getKey(signature);
        request.onsuccess = () => {
          if (request.result !== undefined) return;
          store.add({ signature, item });
          added++;
        };
      }
      transaction.oncomplete = () => resolve(added);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
