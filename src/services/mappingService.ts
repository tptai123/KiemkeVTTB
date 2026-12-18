import { supabase } from '../lib/supabase';
import { MappingItem } from '../types';

const TABLE_NAME = 'mapping_vttb';

export interface MappingItemRow {
  id: string;
  ma_erp: string;
  ten_erp: string;
  dvt_erp: string;
  ma_evn_goc: string;
  ten_evn_goc: string;
  dvt_evn: string;
  ma_evn_moi: string;
  ten_evn_moi: string;
  dvt_moi: string;
  kho: string;
  vi_tri: string;
  so_luong: number;
  don_gia: number;
  cho_tao: boolean;
}

export const mapRowToMappingItem = (row: MappingItemRow): MappingItem => ({
  id: row.id,
  erpCode: row.ma_erp || '',
  erpName: row.ten_erp || '',
  erpUnit: row.dvt_erp || '',
  evnOriginalCode: row.ma_evn_goc || '',
  evnOriginalName: row.ten_evn_goc || '',
  evnUnit: row.dvt_evn || '',
  evnNewCode: row.ma_evn_moi || '',
  evnNewName: row.ten_evn_moi || '',
  newUnit: row.dvt_moi || '',
  warehouse: row.kho || '',
  location: row.vi_tri || '',
  quantity: Number(row.so_luong ?? 0),
  unitPrice: Number(row.don_gia ?? 0),
  waitingToCreate: Boolean(row.cho_tao),
});

const toRow = (item: Partial<MappingItem>): Partial<MappingItemRow> => ({
  ...(item.erpCode !== undefined ? { ma_erp: item.erpCode } : {}),
  ...(item.erpName !== undefined ? { ten_erp: item.erpName } : {}),
  ...(item.erpUnit !== undefined ? { dvt_erp: item.erpUnit } : {}),
  ...(item.evnOriginalCode !== undefined ? { ma_evn_goc: item.evnOriginalCode } : {}),
  ...(item.evnOriginalName !== undefined ? { ten_evn_goc: item.evnOriginalName } : {}),
  ...(item.evnUnit !== undefined ? { dvt_evn: item.evnUnit } : {}),
  ...(item.evnNewCode !== undefined ? { ma_evn_moi: item.evnNewCode } : {}),
  ...(item.evnNewName !== undefined ? { ten_evn_moi: item.evnNewName } : {}),
  ...(item.newUnit !== undefined ? { dvt_moi: item.newUnit } : {}),
  ...(item.warehouse !== undefined ? { kho: item.warehouse } : {}),
  ...(item.location !== undefined ? { vi_tri: item.location } : {}),
  ...(item.quantity !== undefined ? { so_luong: item.quantity } : {}),
  ...(item.unitPrice !== undefined ? { don_gia: item.unitPrice } : {}),
  ...(item.waitingToCreate !== undefined ? { cho_tao: item.waitingToCreate } : {}),
});

export async function fetchMappingItems(): Promise<MappingItem[]> {
  if (!supabase) throw new Error('Supabase chưa được cấu hình.');
  const { data, error } = await supabase.from(TABLE_NAME).select('*').order('ma_erp');
  if (error) throw error;
  return (data as MappingItemRow[]).map(mapRowToMappingItem);
}

export async function bulkCreateMappingItems(items: Partial<MappingItem>[]): Promise<MappingItem[]> {
  if (!supabase) throw new Error('Supabase chưa được cấu hình.');
  if (!items.length) return [];
  const { data, error } = await supabase.from(TABLE_NAME).insert(items.map(toRow)).select('*');
  if (error) throw error;
  return (data as MappingItemRow[]).map(mapRowToMappingItem);
}

export async function updateMappingItem(id: string, updates: Partial<MappingItem>): Promise<MappingItem> {
  if (!supabase) throw new Error('Supabase chưa được cấu hình.');
  const { data, error } = await supabase.from(TABLE_NAME).update(toRow(updates)).eq('id', id).select('*').single();
  if (error) throw error;
  return mapRowToMappingItem(data as MappingItemRow);
}
