import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { AppModule, CollaboratorPresence, UserInfo } from '../types';

export interface EditingRecord {
  id: string;
  code?: string;
  name?: string;
}

export function getCollaboratorId(user: UserInfo | null) {
  return user?.email?.toLowerCase() || user?.authId || user?.id || null;
}

export function groupCollaborators(sessions: CollaboratorPresence[]): CollaboratorPresence[] {
  const users = new Map<string, CollaboratorPresence>();
  for (const session of sessions) {
    const key = session.userId?.toLowerCase();
    if (!key) continue;
    const prior = users.get(key);
    const editing = Boolean(session.editingItemId && session.editingStartedAt);
    const priorEditing = Boolean(prior?.editingItemId && prior.editingStartedAt);
    if (!prior || (editing && !priorEditing) || (
      editing === priorEditing &&
      (session.onlineAt ?? '') > (prior.onlineAt ?? '')
    )) users.set(key, session);
  }
  return [...users.values()];
}

export function getRecordEditors(sessions: CollaboratorPresence[], userId: string | null, module: AppModule, recordId?: string) {
  if (!recordId) return [];
  return groupCollaborators(sessions.filter((session) =>
    session.userId?.toLowerCase() !== userId?.toLowerCase() &&
    session.activeModule === module && session.editingItemId === recordId && Boolean(session.editingStartedAt),
  ));
}

export function useCollaboratorPresence(user: UserInfo | null, activeModule: AppModule, editing: EditingRecord | null) {
  const userId = getCollaboratorId(user);
  const userName = user?.name || userId || '';
  const userRole = user?.role;
  const editingId = editing?.id ?? null;
  const editingCode = editing?.code ?? null;
  const editingName = editing?.name ?? null;
  const latest = useRef<CollaboratorPresence | null>(null);
  const connection = useRef<{ channel: RealtimeChannel; subscribed: boolean } | null>(null);
  const [sessions, setSessions] = useState<CollaboratorPresence[]>([]);

  useEffect(() => {
    const prior = latest.current;
    const now = new Date().toISOString();
    const sameEditor = prior?.userId === userId && prior.activeModule === activeModule && prior.editingItemId === editingId;
    const payload = userId ? {
      userId, userName, userRole, activeModule, editingItemId: editingId,
      editingItemCode: editingCode, editingItemName: editingName,
      editingStartedAt: editingId ? (sameEditor ? prior.editingStartedAt ?? now : now) : null,
      onlineAt: now,
    } : null;
    latest.current = payload;
    const current = connection.current;
    if (payload && current?.subscribed) void current.channel.track(payload).catch(() => {});
  }, [userId, userName, userRole, activeModule, editingId, editingCode, editingName]);

  useEffect(() => {
    const client = supabase;
    setSessions([]);
    if (!client || !userId) return;
    const channel = client.channel('vttb_collaborators_presence', { config: { presence: { key: userId } } });
    const current = { channel, subscribed: false };
    connection.current = current;

    channel.on('presence', { event: 'sync' }, () => {
      if (connection.current !== current) return;
      setSessions(Object.values(channel.presenceState<CollaboratorPresence>()).flat());
    }).subscribe((status) => {
      if (connection.current !== current) return;
      current.subscribed = status === 'SUBSCRIBED';
      if (current.subscribed && latest.current) void channel.track(latest.current).catch(() => {});
      if (!current.subscribed) setSessions([]);
    });

    return () => {
      connection.current = null;
      void client.removeChannel(channel).catch(() => {});
    };
  }, [userId]);

  return sessions;
}
