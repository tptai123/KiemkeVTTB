-- Migration bảo mật cho tài khoản và thao tác quản trị.
-- Chạy file này trong Supabase Dashboard -> SQL Editor.

BEGIN;

-- Hàm kiểm tra quản trị viên chạy dưới quyền owner để không bị RLS đệ quy.
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users
    WHERE auth_id = auth.uid()
      AND vai_tro = 'Quản trị viên'
      AND trang_thai = 'Hoạt động'
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;

-- Không để tài khoản chưa đăng nhập đọc hoặc sửa hồ sơ người dùng.
REVOKE ALL ON TABLE public.users FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO authenticated;

DROP POLICY IF EXISTS "Allow anon and auth read users" ON public.users;
DROP POLICY IF EXISTS "Allow anon and auth insert users" ON public.users;
DROP POLICY IF EXISTS "Allow anon and auth update users" ON public.users;
DROP POLICY IF EXISTS "Allow anon and auth delete users" ON public.users;
DROP POLICY IF EXISTS "Authenticated users read users" ON public.users;
DROP POLICY IF EXISTS "Admins manage users" ON public.users;

CREATE POLICY "Authenticated users read users"
ON public.users FOR SELECT TO authenticated
USING (true);

CREATE POLICY "Admins manage users"
ON public.users FOR ALL TO authenticated
USING ((SELECT public.is_active_admin()))
WITH CHECK ((SELECT public.is_active_admin()));

-- RPC thay đổi mật khẩu phải được gọi bởi quản trị viên đang hoạt động.
REVOKE ALL ON FUNCTION public.admin_create_user(text, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_user(text, text, text, text, text, text)
  TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_user_password(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_password(text, text)
  TO authenticated;

COMMIT;
