import { supabase } from '../lib/supabase';
import type { User } from '@supabase/supabase-js';
import { UserInfo } from '../types';
import { mapRowToUserInfo, UserRow } from './userService';

export const LOCAL_AUTH_KEY = 'kiem_ke_vttb_auth_user';

function fallbackUserFromAuth(user: User, email = user.email?.toLowerCase() || ''): UserInfo {
  return {
    id: user.id,
    authId: user.id,
    name: user.user_metadata?.ho_va_ten || user.user_metadata?.name || email.split('@')[0],
    email,
    role: user.user_metadata?.vai_tro || 'Chuyên viên Kiểm kê',
    department: user.user_metadata?.phong_ban || 'Bộ phận Kiểm kê',
    avatar: user.user_metadata?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(email)}&background=0284c7&color=fff`,
    status: 'Hoạt động',
  };
}

/**
 * Đăng nhập: Đối chiếu nghiêm ngặt với hệ thống Supabase Auth.
 * Nếu không khớp hoặc không tồn tại trong auth.users -> ném lỗi 'Tài khoản hoặc mật khẩu không đúng'
 */
export async function signIn(email: string, password: string): Promise<UserInfo> {
  const cleanEmail = email.trim().toLowerCase();

  if (!supabase) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }

  // 1. Xác thực trực tiếp với Supabase Auth
  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error) {
    console.error('Supabase signInWithPassword error:', error);
    const errText = (error.message || '').toLowerCase();

    if (errText.includes('email not confirmed') || errText.includes('not confirmed')) {
      throw new Error(
        'Email chưa được xác thực trong Supabase. Vui lòng bật "Auto Confirm" hoặc tắt "Confirm email" trong Supabase Auth Settings.'
      );
    }

    // Lỗi sai thông tin đăng nhập hoặc chưa confirm (Supabase trả về invalid_credentials)
    throw new Error('Tài khoản hoặc mật khẩu không đúng');
  }

  if (!data.user) {
    throw new Error('Tài khoản hoặc mật khẩu không đúng');
  }

  // 2. Lấy thông tin hồ sơ người dùng từ bảng public.users
  const { data: profile } = await supabase
    .from('users')
    .select('*')
    .or(`auth_id.eq.${data.user.id},email.eq.${cleanEmail}`)
    .maybeSingle();

  if (profile) {
    if (profile.trang_thai === 'Tạm khóa') {
      await supabase.auth.signOut();
      throw new Error('Tài khoản của bạn hiện đang bị tạm khóa. Vui lòng liên hệ quản trị viên.');
    }
    const user = mapRowToUserInfo(profile as UserRow);
    localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(user));
    return user;
  }

  // 3. Nếu tài khoản tồn tại trong auth.users nhưng chưa có trong public.users
  const fallbackUser = fallbackUserFromAuth(data.user, cleanEmail);
  localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(fallbackUser));
  return fallbackUser;
}

export async function signOut(): Promise<void> {
  localStorage.removeItem(LOCAL_AUTH_KEY);
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('Supabase sign-out warning:', err);
    }
  }
}

export async function getSavedSessionUser(): Promise<UserInfo | null> {
  if (supabase) {
    try {
      const { data, error } = await supabase.auth.getSession();
      const authUser = data.session?.user;
      if (error || !authUser) {
        localStorage.removeItem(LOCAL_AUTH_KEY);
        return null;
      }

      const email = authUser.email?.toLowerCase();
      const query = supabase.from('users').select('*');
      const { data: profile } = await (email
        ? query.or(`auth_id.eq.${authUser.id},email.eq.${email}`)
        : query.eq('auth_id', authUser.id)).maybeSingle();

      if (profile?.trang_thai === 'Tạm khóa') {
        await signOut();
        return null;
      }

      const user = profile ? mapRowToUserInfo(profile as UserRow) : fallbackUserFromAuth(authUser);
      localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(user));
      return user;
    } catch (e) {
      console.warn('Check Supabase session error:', e);
      localStorage.removeItem(LOCAL_AUTH_KEY);
      return null;
    }
  }

  // Chế độ không cấu hình Supabase mới dùng hồ sơ lưu cục bộ.
  const saved = localStorage.getItem(LOCAL_AUTH_KEY);
  if (saved) {
    try {
      return JSON.parse(saved) as UserInfo;
    } catch {
      localStorage.removeItem(LOCAL_AUTH_KEY);
    }
  }

  return null;
}
