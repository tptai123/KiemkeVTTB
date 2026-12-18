import React, { useState, useEffect, useMemo, useRef } from 'react';
import { downloadExcelRecords } from './services/excelExport';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { InventoryModule } from './components/InventoryModule';
import { DCDNModule } from './components/DCDNModule';
import { MappingModule } from './components/MappingModule';
import { RecoveredMaterialsModule, type RecoveredMaterialsControls } from './components/RecoveredMaterialsModule';
import { SurplusModule } from './components/SurplusModule';
import { UsersModule } from './components/UsersModule';
import { PermissionsModule } from './components/PermissionsModule';
import { InventoryModal } from './components/InventoryModal';
import { DCDNModal } from './components/DCDNModal';
import { SurplusModal } from './components/SurplusModal';
import { ImportModal } from './components/ImportModal';
import { MappingImportModal } from './components/MappingImportModal';
import { DetailModal } from './components/DetailModal';
import { Toast, ToastMessage } from './components/Toast';
import { LoginScreen } from './components/LoginScreen';
import { getSavedSessionUser, signOut as authSignOut, LOCAL_AUTH_KEY } from './services/authService';
import { mapRowToUserInfo, UserRow } from './services/userService';
import {
  INITIAL_INVENTORY_ITEMS,
  INITIAL_DCDN_ITEMS,
  INITIAL_SURPLUS_ITEMS,
  INITIAL_USER,
} from './mockData';
import {
  AppModule,
  AppRole,
  RolePermissions,
  InventoryItem,
  DCDNItem,
  SurplusItem,
  UserInfo,
  MappingItem,
} from './types';
import { getCollaboratorId, getRecordEditors, groupCollaborators, useCollaboratorPresence, type EditingRecord } from './services/collaboratorPresence';
import { ConcurrencyConflictError } from './services/errors';
import {
  fetchRolePermissionsFromSupabase,
  saveAllRolePermissionsToSupabase,
  DEFAULT_ROLE_PERMISSIONS,
} from './services/permissionService';
import { isSupabaseConfigured } from './lib/supabase';
import {
  fetchInventoryItems,
  updateInventoryItemInSupabase,
  createInventoryItemInSupabase,
  bulkCreateInventoryItemsInSupabase,
  deleteInventoryItemInSupabase,
  uploadInventoryImageToSupabase,
  mapRowToInventoryItem,
} from './services/inventoryService';
import {
  fetchDCDNItems,
  updateDCDNItemInSupabase,
  createDCDNItemInSupabase,
  bulkCreateDCDNItemsInSupabase,
  deleteDCDNItemInSupabase,
  uploadDCDNImageToSupabase,
  mapRowToDCDNItem,
} from './services/dcdnService';
import {
  fetchSurplusItemsFromSupabase,
  createSurplusItemInSupabase,
  updateSurplusItemInSupabase,
  deleteSurplusItemInSupabase,
  uploadSurplusImageToSupabase,
  mapRowToSurplusItem,
  SurplusRow,
} from './services/surplusService';
import { supabase } from './lib/supabase';
import { bulkCreateMappingItems, fetchMappingItems, updateMappingItem } from './services/mappingService';

export default function App() {
  const [activeModule, setActiveModule] = useState<AppModule>('inventory');
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  // User Auth State
  const [currentUser, setCurrentUser] = useState<UserInfo | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  // Check existing session on mount
  useEffect(() => {
    let isMounted = true;
    getSavedSessionUser()
      .then((user) => {
        if (isMounted) {
          setCurrentUser(user);
          setIsAuthChecking(false);
        }
      })
      .catch(() => {
        if (isMounted) setIsAuthChecking(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleLogout = async () => {
    await authSignOut();
    setCurrentUser(null);
    showToast('Đã đăng xuất khỏi hệ thống', 'info');
  };

  // Role Permissions State
  const [rolePermissions, setRolePermissions] = useState<Record<AppRole, RolePermissions>>(
    DEFAULT_ROLE_PERMISSIONS
  );

  // Load role permissions from Supabase on mount
  useEffect(() => {
    fetchRolePermissionsFromSupabase()
      .then((data) => {
        if (data) setRolePermissions(data);
      })
      .catch((err) => console.warn('Lỗi tải quyền từ Supabase:', err));
  }, []);

  // Resolve current user permissions
  const userRole = (currentUser?.role || 'Người kiểm kê') as AppRole;
  const currentUserPermissions: RolePermissions =
    rolePermissions[userRole] ||
    DEFAULT_ROLE_PERMISSIONS[userRole] ||
    DEFAULT_ROLE_PERMISSIONS['Người kiểm kê'];

  // Enforce module access restriction
  useEffect(() => {
    if (activeModule === 'users' && !currentUserPermissions.canManageUsers) {
      setActiveModule('inventory');
    } else if (activeModule === 'permissions' && !currentUserPermissions.canManagePermissions) {
      setActiveModule('inventory');
    } else if (activeModule === 'recovered' && !currentUserPermissions.canViewRecovered) {
      setActiveModule('inventory');
    }
  }, [activeModule, currentUserPermissions]);

  // Sidebar collapsed state with localStorage persistence
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    const saved = localStorage.getItem('vttb_sidebar_collapsed');
    return saved !== null ? JSON.parse(saved) : false;
  });

  useEffect(() => {
    localStorage.setItem('vttb_sidebar_collapsed', JSON.stringify(isCollapsed));
  }, [isCollapsed]);

  // Data states - VTTB
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>(
    isSupabaseConfigured ? [] : INITIAL_INVENTORY_ITEMS
  );
  const [isSupabaseConnected, setIsSupabaseConnected] = useState(false);
  const [isLoadingInventory, setIsLoadingInventory] = useState(isSupabaseConfigured);

  // Data states - DCĐN
  const [dcdnItems, setDcdnItems] = useState<DCDNItem[]>(
    isSupabaseConfigured ? [] : INITIAL_DCDN_ITEMS
  );
  const [isDCDNConnected, setIsDCDNConnected] = useState(false);
  const [isLoadingDCDN, setIsLoadingDCDN] = useState(isSupabaseConfigured);

  const [surplusItems, setSurplusItems] = useState<SurplusItem[]>(INITIAL_SURPLUS_ITEMS);
  const [mappingItems, setMappingItems] = useState<MappingItem[]>(isSupabaseConfigured ? [] : []);
  const [isMappingConnected, setIsMappingConnected] = useState(false);
  const [mappingStatFilter, setMappingStatFilter] = useState<'all' | 'processed' | 'pending' | 'duplicate' | 'waiting'>('all');

  // Stat filter state for navbar
  const [statFilter, setStatFilter] = useState<'all' | 'audited' | 'pending' | 'discrepancy' | 'needed'>('all');
  const [dcdnStatFilter, setDcdnStatFilter] = useState<'all' | 'audited' | 'pending' | 'discrepancy' | 'needed'>('all');

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let mounted = true;
    fetchMappingItems()
      .then((data) => {
        if (mounted) {
          setMappingItems(data);
          setIsMappingConnected(true);
        }
      })
      .catch((err) => {
        if (mounted) {
          setIsMappingConnected(false);
          console.warn('Chưa kết nối bảng mapping_vttb:', err);
        }
      });
    return () => { mounted = false; };
  }, []);

  // Modal states
  const [isInvModalOpen, setIsInvModalOpen] = useState(false);
  const [editingInvItem, setEditingInvItem] = useState<InventoryItem | null>(null);

  const [isDCDNModalOpen, setIsDCDNModalOpen] = useState(false);
  const [editingDCDNItem, setEditingDCDNItem] = useState<DCDNItem | null>(null);

  const [isSurModalOpen, setIsSurModalOpen] = useState(false);
  const [editingSurItem, setEditingSurItem] = useState<SurplusItem | null>(null);

  const [recoveredEditing, setRecoveredEditing] = useState<EditingRecord | null>(null);

  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isMappingImportOpen, setIsMappingImportOpen] = useState(false);
  const [importModuleType, setImportModuleType] = useState<'inventory' | 'dcdn' | 'surplus'>('inventory');

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedDetailItem, setSelectedDetailItem] = useState<InventoryItem | SurplusItem | null>(null);
  const [detailType, setDetailType] = useState<'inventory' | 'surplus'>('inventory');

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const newToast: ToastMessage = {
      id: Math.random().toString(36).substring(2, 9),
      message,
      type,
    };
    setToasts((prev) => [...prev, newToast]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Memoize available proposals list — recalculates only when inventoryItems changes
  const availableProposals = useMemo(
    () => inventoryItems.map((i) => i.proposal || '').filter((p) => p.trim() !== ''),
    [inventoryItems]
  );

  // Load inventory data from Supabase on mount
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let isMounted = true;
    const loadInventory = async () => {
      setIsLoadingInventory(true);
      try {
        const data = await fetchInventoryItems();
        if (!isMounted) return;
        setInventoryItems(data);
        setIsSupabaseConnected(true);
      } catch (err: unknown) {
        if (!isMounted) return;
        console.error('Supabase fetch error:', err);
        setIsSupabaseConnected(false);
        setInventoryItems(INITIAL_INVENTORY_ITEMS);
        const msg =
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Chưa thể kết nối bảng inventory_items trên Supabase';
        showToast(`Dùng dữ liệu mẫu tạm thời (${msg})`, 'info');
      } finally {
        if (isMounted) setIsLoadingInventory(false);
      }
    };

    loadInventory();
    return () => {
      isMounted = false;
    };
  }, []);

  // Supabase Realtime — subscribe to kiem_ke_vttb changes after connected
  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConnected || !client) return;

    const channel = client
      .channel('kiem_ke_vttb_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'kiem_ke_vttb' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newItem = mapRowToInventoryItem(payload.new as Parameters<typeof mapRowToInventoryItem>[0]);
            setInventoryItems((prev) => {
              if (prev.some((i) => i.id === newItem.id)) return prev;
              return [newItem, ...prev];
            });
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapRowToInventoryItem(payload.new as Parameters<typeof mapRowToInventoryItem>[0]);
            setInventoryItems((prev) =>
              prev.map((i) => (i.id === updated.id ? updated : i))
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id: string }).id;
            setInventoryItems((prev) => prev.filter((i) => i.id !== deletedId));
          }
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [isSupabaseConnected]);

  // Memoize available proposals for DCDN
  const availableDCDNProposals = useMemo(
    () => dcdnItems.map((i) => i.proposal || '').filter((p) => p.trim() !== ''),
    [dcdnItems]
  );

  // Load DCĐN data from Supabase on mount
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let isMounted = true;
    const loadDCDN = async () => {
      setIsLoadingDCDN(true);
      try {
        const data = await fetchDCDNItems();
        if (!isMounted) return;
        setDcdnItems(data);
        setIsDCDNConnected(true);
      } catch (err: unknown) {
        if (!isMounted) return;
        console.warn('Chưa kết nối bảng kiem_ke_dcdn, sử dụng dữ liệu mẫu:', err);
        setIsDCDNConnected(false);
        setDcdnItems(INITIAL_DCDN_ITEMS);
      } finally {
        if (isMounted) setIsLoadingDCDN(false);
      }
    };

    loadDCDN();
    return () => {
      isMounted = false;
    };
  }, []);

  // Supabase Realtime for kiem_ke_dcdn (Delta sync to optimize multi-user performance)
  useEffect(() => {
    const client = supabase;
    if (!isDCDNConnected || !client) return;

    const channel = client
      .channel('kiem_ke_dcdn_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'kiem_ke_dcdn' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newItem = mapRowToDCDNItem(payload.new as Parameters<typeof mapRowToDCDNItem>[0]);
            setDcdnItems((prev) => {
              if (prev.some((i) => i.id === newItem.id)) return prev;
              return [newItem, ...prev];
            });
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapRowToDCDNItem(payload.new as Parameters<typeof mapRowToDCDNItem>[0]);
            setDcdnItems((prev) =>
              prev.map((i) => (i.id === updated.id ? updated : i))
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id: string }).id;
            setDcdnItems((prev) => prev.filter((i) => i.id !== deletedId));
          }
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [isDCDNConnected]);

  // Supabase Realtime — subscribe to role_permissions changes
  useEffect(() => {
    const client = supabase;
    if (!client) return;

    const channel = client
      .channel('role_permissions_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'role_permissions' },
        () => {
          fetchRolePermissionsFromSupabase()
            .then((data) => {
              if (data) setRolePermissions(data);
            })
            .catch(() => {});
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, []);

  // Surplus connection state
  const [isSurplusConnected, setIsSurplusConnected] = useState(false);

  // Load Surplus data from Supabase on mount
  useEffect(() => {
    if (!isSupabaseConfigured || !currentUser) return;
    let isMounted = true;
    fetchSurplusItemsFromSupabase()
      .then((data) => {
        if (!isMounted) return;
        setSurplusItems(data);
        setIsSurplusConnected(true);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('Chưa kết nối bảng hang_du Supabase, sử dụng dữ liệu mẫu:', err);
        setIsSurplusConnected(false);
      });
    return () => {
      isMounted = false;
    };
  }, [currentUser?.authId, currentUser?.email, currentUser?.id]);

  // Supabase Realtime — subscribe to hang_du changes
  useEffect(() => {
    const client = supabase;
    if (!isSurplusConnected || !client) return;

    const channel = client
      .channel('hang_du_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hang_du' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newItem = mapRowToSurplusItem(payload.new as SurplusRow);
            setSurplusItems((prev) => {
              if (prev.some((i) => i.id === newItem.id)) return prev;
              return [newItem, ...prev];
            });
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapRowToSurplusItem(payload.new as SurplusRow);
            setSurplusItems((prev) =>
              prev.map((i) => (i.id === updated.id ? updated : i))
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id: string }).id;
            setSurplusItems((prev) => prev.filter((i) => i.id !== deletedId));
          }
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [isSurplusConnected]);

  // Realtime subscription for current user profile changes in Supabase
  useEffect(() => {
    const client = supabase;
    if (!client || !currentUser?.email) return;

    const channel = client
      .channel('current_user_profile_navbar_realtime')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'users' },
        (payload) => {
          if (payload.new) {
            const updated = mapRowToUserInfo(payload.new as UserRow);
            const isMatch =
              updated.email.toLowerCase() === currentUser.email.toLowerCase() ||
              (currentUser.id && updated.id === currentUser.id) ||
              (currentUser.authId && updated.authId === currentUser.authId);
            if (isMatch) {
              setCurrentUser(updated);
              localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(updated));
            }
          }
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [currentUser?.email, currentUser?.id, currentUser?.authId]);

  const editableRecords: Partial<Record<AppModule, EditingRecord | null>> = {
    inventory: isInvModalOpen && currentUserPermissions.canAuditInventory && isSupabaseConnected ? editingInvItem : null,
    dcdn: isDCDNModalOpen && currentUserPermissions.canAuditDCDN && isDCDNConnected ? editingDCDNItem : null,
    surplus: isSurModalOpen && currentUserPermissions.canManageSurplus && editingSurItem?.source === 'supabase' ? editingSurItem : null,
    recovered: currentUserPermissions.canViewRecovered && currentUserPermissions.canManageRecovered ? recoveredEditing : null,
  };
  const activeEditing = editableRecords[activeModule] ?? null;
  const collaboratorSessions = useCollaboratorPresence(currentUser, activeModule, activeEditing);
  const collaborators = useMemo(() => groupCollaborators(collaboratorSessions), [collaboratorSessions]);
  const activeEditors = getRecordEditors(collaboratorSessions, getCollaboratorId(currentUser), activeModule, activeEditing?.id);

  // State & Handler for Syncing Data from Supabase
  const [isSyncing, setIsSyncing] = useState(false);
  const recoveredMaterials = useRef<RecoveredMaterialsControls>(null);

  const handleSyncAllData = async () => {
    setIsSyncing(true);
    try {
      if (!isSupabaseConfigured) {
        if (recoveredMaterials.current) {
          const refreshed = await recoveredMaterials.current.reload();
          showToast(refreshed ? 'Đã làm mới dữ liệu vật tư thu hồi trên trình duyệt.' : 'Không thể tải lại vật tư thu hồi.', refreshed ? 'success' : 'error');
        } else {
          showToast('Chưa cấu hình Supabase, không thể đồng bộ', 'info');
        }
        return;
      }
      const results = await Promise.allSettled([
        fetchInventoryItems(),
        fetchDCDNItems(),
        fetchRolePermissionsFromSupabase(),
        getSavedSessionUser(),
        fetchSurplusItemsFromSupabase(),
        recoveredMaterials.current?.reload(),
      ]);
      const mappingResult = await fetchMappingItems().catch(() => null);

      if (results[0].status === 'fulfilled') {
        setInventoryItems(results[0].value);
        setIsSupabaseConnected(true);
      }
      if (results[1].status === 'fulfilled') {
        setDcdnItems(results[1].value);
        setIsDCDNConnected(true);
      }
      if (results[2].status === 'fulfilled' && results[2].value) {
        setRolePermissions(results[2].value);
      }
      if (results[3].status === 'fulfilled' && results[3].value) {
        setCurrentUser(results[3].value);
      }
      if (results[4].status === 'fulfilled') {
        setSurplusItems(results[4].value);
        setIsSurplusConnected(true);
      }
      if (mappingResult) {
        setMappingItems(mappingResult);
        setIsMappingConnected(true);
      }

      if (results.some((result) => result.status === 'rejected') || (results[5].status === 'fulfilled' && results[5].value === false)) {
        showToast('Một số dữ liệu chưa được đồng bộ. Vui lòng thử lại.', 'error');
      } else {
        showToast('Đồng bộ dữ liệu Supabase mới nhất thành công!', 'success');
      }
    } catch (err) {
      console.error('Lỗi khi đồng bộ dữ liệu:', err);
      showToast('Đồng bộ dữ liệu thất bại', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  // --- INVENTORY HANDLERS ---
  const handleSaveInventory = async (
    itemData: Partial<InventoryItem>,
    imageFile?: File | null
  ) => {
    let resolvedImage = itemData.image;
    const itemCodeForFile = editingInvItem
      ? editingInvItem.code
      : itemData.code || `VT-${Date.now()}`;

    if (isSupabaseConnected && imageFile) {
      try {
        resolvedImage = await uploadInventoryImageToSupabase(imageFile, itemCodeForFile);
      } catch (err) {
        console.error('Supabase storage upload error:', err);
        showToast(
          `Lỗi tải ảnh lên bucket "File all" (${itemCodeForFile}). Kiểm tra quyền Storage Policy.`,
          'error'
        );
        return;
      }
    }

    const payloadToSave: Partial<InventoryItem> = {
      ...itemData,
      image: resolvedImage,
    };

    if (editingInvItem) {
      if (isSupabaseConnected) {
        try {
          const updated = await updateInventoryItemInSupabase(
            editingInvItem.id,
            payloadToSave,
            editingInvItem.updatedAt
          );
          setInventoryItems((prev) =>
            prev.map((item) => (item.id === editingInvItem.id ? updated : item))
          );
          showToast(`Đã lưu vật tư ${updated.code} lên Supabase`);
        } catch (err) {
          if (err instanceof ConcurrencyConflictError) {
            showToast(err.message, 'error');
          } else {
            console.error('Supabase update error:', err);
            showToast(`Lỗi lưu Supabase cho vật tư ${editingInvItem.code}`, 'error');
          }
        }
      } else {
        setInventoryItems((prev) =>
          prev.map((item) =>
            item.id === editingInvItem.id
              ? ({ ...item, ...payloadToSave } as InventoryItem)
              : item
          )
        );
        showToast(`Đã cập nhật thành công vật tư ${itemData.code}`);
      }
    } else {
      if (isSupabaseConnected) {
        try {
          const created = await createInventoryItemInSupabase({
            code: itemCodeForFile,
            name: payloadToSave.name || 'Vật tư mới',
            group: payloadToSave.group || 'Thiết bị IT',
            model: payloadToSave.model || '',
            unit: payloadToSave.unit || 'Chiếc',
            warehouse: payloadToSave.warehouse || 'Kho A',
            location: payloadToSave.location || 'Tầng 1 - Kệ IT 01',
            bookQty: payloadToSave.bookQty || 1,
            actualQty: payloadToSave.actualQty !== undefined ? payloadToSave.actualQty : null,
            importQty: payloadToSave.importQty ?? null,
            exportQty: payloadToSave.exportQty ?? null,
            proposal: payloadToSave.proposal || '',
            proposalReason: payloadToSave.proposalReason || '',
            notFound: Boolean(payloadToSave.notFound),
            image: payloadToSave.image,
            notes: payloadToSave.notes || '',
            auditedAt: payloadToSave.auditedAt,
            auditor: payloadToSave.auditor || currentUser?.name || INITIAL_USER.name,
          });
          setInventoryItems((prev) => [created, ...prev]);
          showToast(`Đã thêm mới vật tư ${created.code} lên Supabase`);
        } catch (err) {
          console.error('Supabase insert error:', err);
          showToast('Lỗi thêm mới vật tư lên Supabase', 'error');
        }
      } else {
        const newItem: InventoryItem = {
          id: `inv-${Date.now()}`,
          code: itemData.code || 'VT-NEW',
          name: itemData.name || 'Vật tư mới',
          group: itemData.group || 'Thiết bị IT',
          model: itemData.model || '',
          unit: itemData.unit || 'Chiếc',
          warehouse: itemData.warehouse || 'Kho A',
          location: itemData.location || 'Tầng 1 - Kệ IT 01',
          bookQty: itemData.bookQty || 1,
          actualQty: itemData.actualQty !== undefined ? itemData.actualQty : null,
          image: payloadToSave.image,
          notes: itemData.notes || '',
          auditedAt: itemData.actualQty !== null ? new Date().toLocaleString('vi-VN') : undefined,
          auditor: currentUser?.name || INITIAL_USER.name,
        };
        setInventoryItems((prev) => [newItem, ...prev]);
        showToast(`Đã thêm mới vật tư ${newItem.code} thành công`);
      }
    }
    setEditingInvItem(null);
  };

  // --- DCDN HANDLERS ---
  const handleSaveDCDN = async (
    itemData: Partial<DCDNItem>,
    imageFile?: File | null
  ) => {
    let resolvedImage = itemData.image;
    const itemCodeForFile = editingDCDNItem
      ? editingDCDNItem.code
      : itemData.code || `DC-${Date.now()}`;

    if (isDCDNConnected && imageFile) {
      try {
        resolvedImage = await uploadDCDNImageToSupabase(imageFile, itemCodeForFile);
      } catch (uploadErr) {
        console.error('Supabase DCDN image upload error:', uploadErr);
        showToast('Lỗi tải ảnh dụng cụ lên Supabase', 'error');
      }
    }

    const payloadToSave: Partial<DCDNItem> = {
      ...itemData,
      image: resolvedImage,
    };

    if (editingDCDNItem) {
      if (isDCDNConnected) {
        try {
          const updated = await updateDCDNItemInSupabase(
            editingDCDNItem.id,
            payloadToSave,
            editingDCDNItem.updatedAt
          );
          setDcdnItems((prev) =>
            prev.map((item) => (item.id === editingDCDNItem.id ? updated : item))
          );
          showToast(`Đã cập nhật dụng cụ ${updated.code || editingDCDNItem.code || itemData.code} lên Supabase`);
        } catch (err) {
          if (err instanceof ConcurrencyConflictError) {
            showToast(err.message, 'error');
          } else {
            console.error('Supabase update DCDN error:', err);
            setDcdnItems((prev) =>
              prev.map((item) =>
                item.id === editingDCDNItem.id
                  ? ({ ...item, ...payloadToSave } as DCDNItem)
                  : item
              )
            );
            showToast(`Lỗi lưu Supabase cho dụng cụ ${editingDCDNItem.code}`, 'error');
          }
        }
      } else {
        setDcdnItems((prev) =>
          prev.map((item) =>
            item.id === editingDCDNItem.id
              ? ({ ...item, ...payloadToSave } as DCDNItem)
              : item
          )
        );
        showToast(`Đã cập nhật thành công dụng cụ ${editingDCDNItem.code || itemData.code}`);
      }
    } else {
      if (isDCDNConnected) {
        try {
          const created = await createDCDNItemInSupabase({
            code: itemCodeForFile,
            name: payloadToSave.name || 'Dụng cụ mới',
            group: payloadToSave.group || 'Dụng cụ đo nghiệm',
            model: payloadToSave.model || '',
            unit: payloadToSave.unit || 'Bộ',
            warehouse: payloadToSave.warehouse || 'Kho DCĐN',
            location: payloadToSave.location || 'Tủ đo lường A1',
            bookQty: payloadToSave.bookQty || 1,
            actualQty: payloadToSave.actualQty !== undefined ? payloadToSave.actualQty : null,
            proposal: payloadToSave.proposal || '',
            proposalReason: payloadToSave.proposalReason || '',
            notFound: Boolean(payloadToSave.notFound),
            image: payloadToSave.image,
            notes: payloadToSave.notes || '',
            auditedAt: payloadToSave.auditedAt,
            auditor: payloadToSave.auditor || currentUser?.name || INITIAL_USER.name,
          });
          setDcdnItems((prev) => [created, ...prev]);
          showToast(`Đã thêm mới dụng cụ ${created.code} lên Supabase`);
        } catch (err) {
          console.error('Supabase insert DCDN error:', err);
          showToast('Lỗi thêm mới dụng cụ lên Supabase', 'error');
        }
      } else {
        const newItem: DCDNItem = {
          id: `dcdn-${Date.now()}`,
          code: itemData.code || 'DC-NEW',
          name: itemData.name || 'Dụng cụ mới',
          group: itemData.group || 'Dụng cụ đo nghiệm',
          model: itemData.model || '',
          unit: itemData.unit || 'Bộ',
          warehouse: itemData.warehouse || 'Kho DCĐN',
          location: itemData.location || 'Tủ đo lường A1',
          bookQty: itemData.bookQty || 1,
          actualQty: itemData.actualQty !== undefined ? itemData.actualQty : null,
          image: payloadToSave.image,
          notes: itemData.notes || '',
          auditedAt: itemData.actualQty !== null ? new Date().toLocaleString('vi-VN') : undefined,
          auditor: currentUser?.name || INITIAL_USER.name,
        };
        setDcdnItems((prev) => [newItem, ...prev]);
        showToast(`Đã thêm mới dụng cụ ${newItem.code} thành công`);
      }
    }
    setEditingDCDNItem(null);
  };

  // --- SURPLUS HANDLERS ---
  const handleSaveSurplus = async (
    itemData: Partial<SurplusItem>,
    imageFile?: File | null
  ) => {
    let resolvedImage = itemData.image;
    const itemCodeForFile = editingSurItem
      ? editingSurItem.code
      : itemData.code || `SD-${Date.now()}`;

    if (imageFile) {
      if (isSurplusConnected || isSupabaseConnected) {
        try {
          resolvedImage = await uploadSurplusImageToSupabase(imageFile, itemCodeForFile);
        } catch (err) {
          console.warn('Storage upload error for surplus image:', err);
        }
      }
    }

    const payloadToSave: Partial<SurplusItem> = {
      ...itemData,
      image: resolvedImage,
    };

    if (isSurplusConnected) {
      try {
        if (editingSurItem) {
          const updated = await updateSurplusItemInSupabase(
            editingSurItem.id,
            payloadToSave,
            editingSurItem.updatedAt
          );
          setSurplusItems((prev) =>
            prev.map((item) => (item.id === editingSurItem.id ? updated : item))
          );
          const targetName = updated.name || editingSurItem.name || itemData.name || editingSurItem.code || '';
          showToast(`Đã cập nhật thông tin vật tư ${targetName}`);
        } else {
          const created = await createSurplusItemInSupabase(payloadToSave);
          setSurplusItems((prev) => [created, ...prev]);
          showToast(`Đã thêm mới vật tư ${created.name || created.code} thành công`);
        }
      } catch (err) {
        if (err instanceof ConcurrencyConflictError) {
          showToast(err.message, 'error');
        } else {
          console.error('Lỗi lưu vật tư hàng dư vào Supabase:', err);
          showToast('Lỗi khi lưu vào Supabase, đang lưu tạm cục bộ', 'error');
          // Fallback local update
          if (editingSurItem) {
            setSurplusItems((prev) =>
              prev.map((item) =>
                item.id === editingSurItem.id
                  ? ({ ...item, ...payloadToSave } as SurplusItem)
                  : item
              )
            );
          } else {
            const newItem: SurplusItem = {
              id: `sur-${Date.now()}`,
              code: itemData.code || `SD-${Date.now().toString().slice(-6)}`,
              name: itemData.name || 'Hàng dư mới',
              group: itemData.group || 'Hàng dư',
              model: itemData.model || '',
              unit: itemData.unit || 'Cái',
              quantity: itemData.quantity || 1,
              condition: itemData.condition || 'Mới 100%',
              location: itemData.location || '',
              reason: itemData.reason || '',
              notes: itemData.notes || '',
              image: resolvedImage,
              createdAt: new Date().toISOString(),
            };
            setSurplusItems((prev) => [newItem, ...prev]);
          }
        }
      }
    } else {
      if (editingSurItem) {
        setSurplusItems((prev) =>
          prev.map((item) =>
            item.id === editingSurItem.id
              ? ({ ...item, ...payloadToSave } as SurplusItem)
              : item
          )
        );
        const targetName = editingSurItem.name || itemData.name || editingSurItem.code || '';
        showToast(`Đã cập nhật thông tin vật tư ${targetName}`);
      } else {
        const newItem: SurplusItem = {
          id: `sur-${Date.now()}`,
          code: itemData.code || `SD-${Date.now().toString().slice(-6)}`,
          name: itemData.name || 'Hàng dư mới',
          group: itemData.group || 'Hàng dư',
          model: itemData.model || '',
          unit: itemData.unit || 'Cái',
          quantity: itemData.quantity || 1,
          condition: itemData.condition || 'Mới 100%',
          location: itemData.location || '',
          reason: itemData.reason || '',
          notes: itemData.notes || '',
          image: resolvedImage,
          createdAt: new Date().toISOString(),
        };
        setSurplusItems((prev) => [newItem, ...prev]);
        showToast(`Đã thêm mới vật tư ${newItem.name || newItem.code} thành công`);
      }
    }
    setEditingSurItem(null);
  };

  const handleDeleteInventory = async (id: string) => {
    if (isSupabaseConnected) {
      try {
        await deleteInventoryItemInSupabase(id);
        setInventoryItems((prev) => prev.filter((item) => item.id !== id));
        showToast('Đã xóa vật tư kiểm kê thành công', 'info');
        return;
      } catch (err) {
        console.error('Lỗi khi xóa vật tư trên Supabase:', err);
        showToast('Lỗi khi xóa vật tư trên Supabase', 'error');
        return;
      }
    }
    setInventoryItems((prev) => prev.filter((item) => item.id !== id));
    showToast('Đã xóa vật tư kiểm kê thành công', 'info');
  };

  const handleDeleteDCDN = async (id: string) => {
    if (isDCDNConnected) {
      try {
        await deleteDCDNItemInSupabase(id);
        setDcdnItems((prev) => prev.filter((item) => item.id !== id));
        showToast('Đã xóa dụng cụ DCĐN thành công', 'info');
        return;
      } catch (err) {
        console.error('Lỗi khi xóa dụng cụ trên Supabase:', err);
        showToast('Lỗi khi xóa dụng cụ trên Supabase', 'error');
        return;
      }
    }
    setDcdnItems((prev) => prev.filter((item) => item.id !== id));
    showToast('Đã xóa dụng cụ DCĐN thành công', 'info');
  };

  const handleDeleteSurplus = async (id: string): Promise<boolean> => {
    if (!currentUserPermissions.canManageSurplus) {
      showToast('Tài khoản hiện tại chưa có quyền xóa hàng dư.', 'error');
      return false;
    }
    const item = surplusItems.find((entry) => entry.id === id);
    if (!item) {
      showToast('Bản ghi hàng dư không còn trong danh sách.', 'info');
      return true;
    }

    if (item.source === 'supabase') {
      try {
        await deleteSurplusItemInSupabase(id);
      } catch (err) {
        console.error('Lỗi khi xóa hàng dư trên Supabase:', err);
        showToast(err instanceof Error ? err.message : 'Lỗi khi xóa hàng dư trên Supabase.', 'error');
        return false;
      }
    }
    setSurplusItems((prev) => prev.filter((entry) => entry.id !== id));
    showToast(`Đã xóa ${item.name}.`, 'success');
    return true;
  };

  const handleImportInventoryItems = async (itemsToImport: Partial<InventoryItem>[]) => {
    if (itemsToImport.length === 0) return;

    if (isSupabaseConnected) {
      await bulkCreateInventoryItemsInSupabase(itemsToImport);
      const reloaded = await fetchInventoryItems();
      setInventoryItems(reloaded);
    } else {
      const now = Date.now();
      const localCreated: InventoryItem[] = itemsToImport.map((item, idx) => ({
        id: `inv-imp-${now}-${idx}`,
        code: item.code || `VT-${now}-${idx}`,
        name: item.name || 'Vật tư mới',
        group: item.group || 'Thiết bị IT',
        model: item.model || '',
        unit: item.unit || 'Chiếc',
        warehouse: item.warehouse || 'Kho chính',
        location: item.location || '',
        bookQty: item.bookQty ?? 0,
        actualQty: null,
        proposal: '',
        notes: '',
      }));
      setInventoryItems((prev) => [...localCreated, ...prev]);
    }
  };

  const handleImportDCDNItems = async (itemsToImport: Partial<DCDNItem>[]) => {
    if (itemsToImport.length === 0) return;

    if (isDCDNConnected) {
      const insertedCount = await bulkCreateDCDNItemsInSupabase(itemsToImport);
      const reloaded = await fetchDCDNItems();
      setDcdnItems(reloaded);
      showToast(`Đã import thành công ${insertedCount} dụng cụ lên Supabase!`, 'success');
    } else {
      const now = Date.now();
      const localCreated: DCDNItem[] = itemsToImport.map((item, idx) => ({
        id: `dcdn-imp-${now}-${idx}`,
        code: item.code || `DC-${now}-${idx}`,
        name: item.name || 'Dụng cụ mới',
        group: item.group || 'Dụng cụ đo nghiệm',
        model: item.model || '',
        unit: item.unit || 'Bộ',
        warehouse: item.warehouse || 'Kho DCĐN',
        location: item.location || '',
        bookQty: item.bookQty ?? 0,
        actualQty: null,
        proposal: '',
        notes: '',
      }));
      setDcdnItems((prev) => [...localCreated, ...prev]);
      showToast(`Đã import thành công ${itemsToImport.length} dụng cụ!`, 'success');
    }
  };

  const handleImportMappingItems = async (itemsToImport: Partial<MappingItem>[]) => {
    if (!itemsToImport.length) return;
    if (isMappingConnected) {
      await bulkCreateMappingItems(itemsToImport);
      setMappingItems(await fetchMappingItems());
    } else {
      const now = Date.now();
      const localItems: MappingItem[] = itemsToImport.map((item, index) => ({
        id: `mapping-${now}-${index}`,
        erpCode: item.erpCode || '', erpName: item.erpName || '', erpUnit: item.erpUnit || '',
        evnOriginalCode: item.evnOriginalCode || '', evnOriginalName: item.evnOriginalName || '', evnUnit: item.evnUnit || '',
        evnNewCode: item.evnNewCode || '', evnNewName: item.evnNewName || '', newUnit: item.newUnit || '',
        warehouse: item.warehouse || '', location: item.location || '', quantity: item.quantity ?? 0, unitPrice: item.unitPrice ?? 0,
        waitingToCreate: Boolean(item.waitingToCreate),
      }));
      setMappingItems((prev) => [...localItems, ...prev]);
    }
    showToast(`Đã import thành công ${itemsToImport.length} bản ghi Mapping VTTB`, 'success');
  };

  const handleToggleMappingWaiting = async (item: MappingItem, waitingToCreate: boolean) => {
    if (isMappingConnected) {
      try {
        const updated = await updateMappingItem(item.id, { waitingToCreate });
        setMappingItems((prev) => prev.map((entry) => entry.id === item.id ? updated : entry));
      } catch (error) {
        console.error('Lỗi cập nhật trạng thái chờ tạo:', error);
        showToast('Không thể cập nhật trạng thái Chờ tạo lên Supabase', 'error');
      }
      return;
    }
    setMappingItems((prev) => prev.map((entry) => entry.id === item.id ? { ...entry, waitingToCreate } : entry));
  };

  const handleUpdateMappingItem = async (item: MappingItem, updates: Partial<MappingItem>): Promise<MappingItem> => {
    if (isMappingConnected) {
      try {
        const updated = await updateMappingItem(item.id, updates);
        setMappingItems((prev) => prev.map((entry) => entry.id === item.id ? updated : entry));
        return updated;
      } catch (error) {
        console.error('Lỗi cập nhật thông tin Mapping:', error);
        showToast('Không thể cập nhật thông tin Mapping lên Supabase', 'error');
        throw error;
      }
    }
    const updated = { ...item, ...updates };
    setMappingItems((prev) => prev.map((entry) => entry.id === item.id ? updated : entry));
    return updated;
  };

  const handleImportSuccess = (count: number) => {
    const modLabel =
      importModuleType === 'inventory'
        ? 'Kiểm kê VTTB'
        : importModuleType === 'dcdn'
        ? 'Kiểm kê DCĐN'
        : 'Hàng dư';
    showToast(`Đã import thành công ${count} bản ghi vào ${modLabel}`, 'success');
  };

  const exportInventoryExcel = async (items: InventoryItem[] | DCDNItem[], module: 'inventory' | 'dcdn') => {
    if (items.length === 0) {
      showToast('Không có dữ liệu để xuất Excel', 'info');
      return;
    }

    const isDCDN = module === 'dcdn';
    const exportData = items.map((item, index) => ({
      Stt: index + 1,
      [isDCDN ? 'Mã DCĐN' : 'Mã vật tư']: item.code || '',
      [isDCDN ? 'Tên dụng cụ đo nghiệm / đồ nghề' : 'Tên vật tư']: item.name || '',
      Kho: item.warehouse || '',
      ĐVT: item.unit || '',
      [isDCDN ? 'SL tồn' : 'SL sổ sách']: item.bookQty ?? 0,
      [isDCDN ? 'SL kiểm' : 'SL kiểm kê']: item.actualQty ?? null,
      'Vị trí': item.location || '',
      'Ghi chú': item.notes || '',
      'Đề xuất xử lý': item.proposal || '',
      'Lý do đề xuất': item.proposalReason || '',
      'Tìm hàng': item.notFound ? 'Có' : '',
    }));

    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yy = String(now.getFullYear()).slice(-2);
    const sheetName = isDCDN ? 'Kiem_Ke_DCDN' : 'Kiem_Ke_VTTB';
    try {
      await downloadExcelRecords(`${sheetName}_${dd}-${mm}-${yy}.xlsx`, sheetName, exportData);
      showToast(`Đã xuất ${exportData.length} dòng ra file Excel thành công!`, 'success');
    } catch (error) {
      console.error('Lỗi khi xuất Excel:', error);
      showToast('Lỗi khi xuất file Excel', 'error');
    }
  };

  const exportMappingExcel = async (items: MappingItem[]) => {
    if (!items.length) {
      showToast('Không có dữ liệu để xuất Excel', 'info');
      return;
    }
    const exportData = items.map((item, index) => ({
      Stt: index + 1, 'Mã ERP': item.erpCode, 'Tên ERP': item.erpName, 'ĐVT ERP': item.erpUnit,
      'Mã EVN gốc': item.evnOriginalCode, 'Tên EVN gốc': item.evnOriginalName, 'ĐVT EVN': item.evnUnit,
      'Mã EVN mới': item.evnNewCode, 'Tên EVN mới': item.evnNewName, 'ĐVT mới': item.newUnit,
      Kho: item.warehouse, 'Vị trí': item.location, 'Số lượng': item.quantity, 'Đơn giá': item.unitPrice, 'Chờ tạo': item.waitingToCreate ? 'Có' : '',
    }));
    const date = new Date().toISOString().slice(0, 10).split('-').reverse().join('-');
    await downloadExcelRecords(`Mapping_VTTB_${date}.xlsx`, 'Mapping_VTTB', exportData);
    showToast(`Đã xuất ${items.length} dòng ra Excel thành công!`, 'success');
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <div className="w-10 h-10 border-3 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
        <div className="text-white text-xs sm:text-sm font-semibold tracking-wide">
          Đang kiểm tra phiên làm việc...
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginScreen
          onLoginSuccess={(user) => {
            setCurrentUser(user);
            showToast(`Xin chào ${user.name}!`, 'success');
          }}
          onShowToast={showToast}
        />
        <Toast toasts={toasts} onClose={removeToast} />
      </>
    );
  }

  const hasScrollableTable = activeModule === 'inventory' || activeModule === 'mapping' || activeModule === 'dcdn' || activeModule === 'recovered';

  return (
    <div
      className={`bg-slate-50 flex font-sans text-slate-800 antialiased selection:bg-blue-600 selection:text-white ${
        hasScrollableTable ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Sidebar Navigation */}
      <Sidebar
        activeModule={activeModule}
        setActiveModule={setActiveModule}
        isCollapsed={isCollapsed}
        setIsCollapsed={setIsCollapsed}
        isMobileOpen={isMobileOpen}
        setIsMobileOpen={setIsMobileOpen}
        userPermissions={currentUserPermissions}
      />

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col transition-all duration-300 ease-in-out min-w-0 ${
          hasScrollableTable ? 'h-full overflow-hidden' : ''
        } ${isCollapsed ? 'lg:ml-20' : 'lg:ml-64'}`}
      >
        <Header
          activeModule={activeModule}
          setIsMobileOpen={setIsMobileOpen}
          setIsCollapsed={setIsCollapsed}
          inventoryItems={activeModule === 'dcdn' ? dcdnItems : inventoryItems}
          mappingItems={mappingItems}
          onStatClick={(filter) => {
            if (activeModule === 'dcdn') setDcdnStatFilter(filter as 'all' | 'audited' | 'pending' | 'discrepancy' | 'needed');
            else if (activeModule === 'mapping') setMappingStatFilter(filter as 'all' | 'processed' | 'pending' | 'duplicate' | 'waiting');
            else setStatFilter(filter as 'all' | 'audited' | 'pending' | 'discrepancy' | 'needed');
          }}
          activeStatFilter={activeModule === 'dcdn' ? dcdnStatFilter : activeModule === 'mapping' ? mappingStatFilter : statFilter}
          currentUser={currentUser}
          onLogout={handleLogout}
          onSync={handleSyncAllData}
          isSyncing={isSyncing}
          collaborators={collaborators}
        />

        <main
          className={`flex-1 p-1 sm:p-2 lg:p-2.5 max-w-[1920px] w-full mx-auto relative ${
            hasScrollableTable ? 'min-h-0 overflow-hidden flex flex-col' : ''
          }`}
        >
          {/* Loading overlay hiển thị tại giao diện module khi đang đồng bộ dữ liệu */}
          {isSyncing && (
            <div className="absolute inset-0 z-50 bg-white/80 backdrop-blur-xs flex flex-col items-center justify-center gap-3 animate-fade-in pointer-events-auto select-none">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200/80 shadow-lg flex items-center justify-center">
                <div className="w-7 h-7 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
              </div>
              <div className="text-center">
                <h4 className="font-bold text-sm text-slate-800">Đang đồng bộ dữ liệu với Supabase...</h4>
                <p className="text-xs text-slate-500 mt-0.5">Vui lòng chờ trong giây lát</p>
              </div>
            </div>
          )}

          {activeModule === 'inventory' && (
            <InventoryModule
              items={inventoryItems}
              onEditItem={(item) => {
                setEditingInvItem(item);
                setIsInvModalOpen(true);
              }}
              statFilter={statFilter}
              onStatFilterChange={setStatFilter}
              onOpenImport={() => {
                setImportModuleType('inventory');
                setIsImportOpen(true);
              }}
              onExportExcel={(items) => exportInventoryExcel(items, 'inventory')}
              userPermissions={currentUserPermissions}
            />
          )}

          {activeModule === 'mapping' && currentUserPermissions.canViewMapping && (
            <MappingModule
              items={mappingItems}
              statFilter={mappingStatFilter}
              onStatFilterChange={setMappingStatFilter}
              onImport={handleImportMappingItems}
              onOpenImport={() => setIsMappingImportOpen(true)}
              onExport={exportMappingExcel}
              onToggleWaiting={handleToggleMappingWaiting}
              onUpdate={handleUpdateMappingItem}
              canManage={currentUserPermissions.canManageMapping}
              canExcel={currentUserPermissions.canExcelMapping}
            />
          )}

          {activeModule === 'dcdn' && (
            <DCDNModule
              items={dcdnItems}
              onEditItem={(item) => {
                setEditingDCDNItem(item);
                setIsDCDNModalOpen(true);
              }}
              statFilter={dcdnStatFilter}
              onStatFilterChange={setDcdnStatFilter}
              onOpenImport={() => {
                setImportModuleType('dcdn');
                setIsImportOpen(true);
              }}
              onExportExcel={(items) => exportInventoryExcel(items, 'dcdn')}
              userPermissions={currentUserPermissions}
            />
          )}

          {activeModule === 'recovered' && currentUserPermissions.canViewRecovered && (
            <RecoveredMaterialsModule
              ref={recoveredMaterials}
              canManage={currentUserPermissions.canManageRecovered}
              canUseExcel={currentUserPermissions.canExcelRecovered}
              editingCollaborators={activeEditors}
              onEditingRecordChange={setRecoveredEditing}
              onReauthenticate={handleLogout}
              onShowToast={showToast}
            />
          )}

          {activeModule === 'surplus' && (
            <SurplusModule
              items={surplusItems}
              onAddItem={() => {
                setEditingSurItem(null);
                setIsSurModalOpen(true);
              }}
              onEditItem={(item) => {
                setEditingSurItem(item);
                setIsSurModalOpen(true);
              }}
              onDeleteItem={handleDeleteSurplus}
              onViewDetail={(item) => {
                setSelectedDetailItem(item);
                setDetailType('surplus');
                setDetailModalOpen(true);
              }}
              onOpenImport={() => {
                setImportModuleType('surplus');
                setIsImportOpen(true);
              }}
              onShowToast={showToast}
              userPermissions={currentUserPermissions}
            />
          )}

          {activeModule === 'users' && (
            <UsersModule
              onShowToast={showToast}
              currentUser={currentUser}
              onCurrentUserUpdated={(updated) => {
                setCurrentUser(updated);
                localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(updated));
              }}
            />
          )}

          {activeModule === 'permissions' && (
            <PermissionsModule
              onShowToast={showToast}
              rolePermissions={rolePermissions}
              onSavePermissions={async (updated) => {
                await saveAllRolePermissionsToSupabase(updated);
                setRolePermissions(updated);
              }}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {isInvModalOpen && (
        <InventoryModal
          isOpen={isInvModalOpen}
          onClose={() => setIsInvModalOpen(false)}
          onSave={handleSaveInventory}
          onDelete={handleDeleteInventory}
          editingItem={editingInvItem}
          availableProposals={availableProposals}
          currentUserName={currentUser?.name || INITIAL_USER.name}
          isReadOnly={!currentUserPermissions.canAuditInventory}
          canDelete={currentUserPermissions.canManageInventoryItems}
          otherEditors={activeEditors}
        />
      )}

      {isDCDNModalOpen && (
        <DCDNModal
          isOpen={isDCDNModalOpen}
          onClose={() => setIsDCDNModalOpen(false)}
          onSave={handleSaveDCDN}
          onDelete={handleDeleteDCDN}
          editingItem={editingDCDNItem}
          availableProposals={availableDCDNProposals}
          currentUserName={currentUser?.name || INITIAL_USER.name}
          isReadOnly={!currentUserPermissions.canAuditDCDN}
          canDelete={currentUserPermissions.canManageDCDNItems}
          otherEditors={activeEditors}
        />
      )}

      <SurplusModal
        isOpen={isSurModalOpen}
        onClose={() => setIsSurModalOpen(false)}
        onSave={handleSaveSurplus}
        editingItem={editingSurItem}
        isReadOnly={
          editingSurItem
            ? !currentUserPermissions.canManageSurplus
            : !currentUserPermissions.canAddSurplus
        }
        otherEditors={activeEditors}
      />

      <ImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImportSuccess={handleImportSuccess}
        moduleName={
          importModuleType === 'inventory'
            ? 'Kiểm Kê VTTB'
            : importModuleType === 'dcdn'
            ? 'Kiểm kê DCĐN'
            : 'Hàng Dư'
        }
        existingItems={
          importModuleType === 'inventory'
            ? inventoryItems
            : importModuleType === 'dcdn'
            ? dcdnItems
            : []
        }
        onImportInventoryItems={
          importModuleType === 'inventory'
            ? handleImportInventoryItems
            : importModuleType === 'dcdn'
            ? handleImportDCDNItems
            : undefined
        }
      />

      <MappingImportModal
        isOpen={isMappingImportOpen}
        onClose={() => setIsMappingImportOpen(false)}
        existingItems={mappingItems}
        onImport={handleImportMappingItems}
        onImportSuccess={(count) => showToast(`Đã import thành công ${count} bản ghi Mapping VTTB`, 'success')}
      />

      <DetailModal
        isOpen={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        item={selectedDetailItem}
        type={detailType}
      />

      {/* Toast Notifications */}
      <Toast toasts={toasts} onClose={removeToast} />
    </div>
  );
}
