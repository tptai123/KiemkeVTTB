BEGIN;

CREATE OR REPLACE FUNCTION public.co_quyen_vat_tu_thu_hoi(thao_tac text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH profile AS (
    SELECT coalesce((
      SELECT CASE WHEN u.vai_tro IN ('Quản trị viên', 'Thủ kho') THEN u.vai_tro ELSE 'Người kiểm kê' END
      FROM public.users AS u
      WHERE u.auth_id = auth.uid() OR lower(u.email) = lower(auth.jwt() ->> 'email')
      ORDER BY (u.auth_id = auth.uid()) DESC NULLS LAST, u.id
      LIMIT 1
    ), 'Người kiểm kê') AS role
  ), permissions AS (
    SELECT
      coalesce(p.permissions ->> 'canViewRecovered' <> 'false', true) AS can_view,
      coalesce(p.permissions ->> 'canExcelRecovered' = 'true',
        profile.role IN ('Quản trị viên', 'Thủ kho')) AS can_excel,
      -- Cấu hình cũ sử dụng quyền Excel cho cả thao tác quản lý bản ghi.
      coalesce(p.permissions ->> 'canManageRecovered' = 'true',
        p.permissions ->> 'canExcelRecovered' = 'true',
        profile.role IN ('Quản trị viên', 'Thủ kho')) AS can_manage
    FROM profile LEFT JOIN public.role_permissions AS p ON p.role = profile.role
  )
  SELECT auth.uid() IS NOT NULL AND can_view AND CASE thao_tac
    WHEN 'xem' THEN true
    WHEN 'them' THEN can_manage OR can_excel
    WHEN 'quan_ly' THEN can_manage
    ELSE false
  END FROM permissions;
$$;

-- Hai chính sách xem và nhập cũ tiếp tục dùng cùng hàm kiểm tra quyền.
CREATE OR REPLACE FUNCTION public.co_quyen_vat_tu_thu_hoi(can_excel boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT public.co_quyen_vat_tu_thu_hoi(CASE WHEN can_excel THEN 'them' ELSE 'xem' END);
$$;

DROP POLICY IF EXISTS "Sửa vật tư thu hồi" ON public.vat_tu_thu_hoi;
CREATE POLICY "Sửa vật tư thu hồi" ON public.vat_tu_thu_hoi
FOR UPDATE TO authenticated
USING ((SELECT public.co_quyen_vat_tu_thu_hoi('quan_ly'::text)))
WITH CHECK ((SELECT public.co_quyen_vat_tu_thu_hoi('quan_ly'::text)));

DROP POLICY IF EXISTS "Xóa vật tư thu hồi" ON public.vat_tu_thu_hoi;
CREATE POLICY "Xóa vật tư thu hồi" ON public.vat_tu_thu_hoi
FOR DELETE TO authenticated USING ((SELECT public.co_quyen_vat_tu_thu_hoi('quan_ly'::text)));

COMMIT;
