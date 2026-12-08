BEGIN;

CREATE TABLE IF NOT EXISTS public.vat_tu_thu_hoi (
  id uuid PRIMARY KEY,
  stt bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  hinh_anh text NOT NULL DEFAULT '',
  ma_vat_tu text NOT NULL DEFAULT '',
  ten_vat_tu text NOT NULL CHECK (btrim(ten_vat_tu) <> ''),
  dvt text NOT NULL DEFAULT '',
  so_luong numeric NOT NULL CHECK (so_luong >= 0 AND so_luong < 'Infinity'::numeric),
  quy_doi_kg numeric CHECK (quy_doi_kg >= 0 AND quy_doi_kg < 'Infinity'::numeric),
  vi_tri text NOT NULL DEFAULT '',
  ghi_chu text NOT NULL DEFAULT ''
);

-- Dòng giống hệt nhau có cùng ID để nhập lại tệp mà không tạo bản sao.
CREATE OR REPLACE FUNCTION public.tao_id_vat_tu_thu_hoi()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.id := md5(jsonb_build_array(
    NEW.hinh_anh, NEW.ma_vat_tu, NEW.ten_vat_tu, NEW.dvt,
    trim_scale(NEW.so_luong), trim_scale(NEW.quy_doi_kg), NEW.vi_tri, NEW.ghi_chu
  )::text)::uuid;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tao_id_vat_tu_thu_hoi ON public.vat_tu_thu_hoi;
CREATE TRIGGER trg_tao_id_vat_tu_thu_hoi
BEFORE INSERT ON public.vat_tu_thu_hoi
FOR EACH ROW EXECUTE FUNCTION public.tao_id_vat_tu_thu_hoi();

CREATE OR REPLACE FUNCTION public.co_quyen_vat_tu_thu_hoi(can_excel boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH profile AS (
    SELECT coalesce((
      SELECT CASE WHEN u.vai_tro IN ('Quản trị viên', 'Thủ kho') THEN u.vai_tro ELSE 'Người kiểm kê' END
      FROM public.users AS u
      WHERE u.auth_id = auth.uid() OR lower(u.email) = lower(auth.jwt() ->> 'email')
      ORDER BY (u.auth_id = auth.uid()) DESC NULLS LAST, u.id
      LIMIT 1
    ), 'Người kiểm kê') AS role
  )
  SELECT auth.uid() IS NOT NULL
    AND coalesce(p.permissions -> 'canViewRecovered' <> 'false'::jsonb, true)
    AND (NOT can_excel OR coalesce(p.permissions -> 'canExcelRecovered' = 'true'::jsonb,
      profile.role IN ('Quản trị viên', 'Thủ kho')))
  FROM profile LEFT JOIN public.role_permissions AS p ON p.role = profile.role;
$$;

ALTER TABLE public.vat_tu_thu_hoi ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vat_tu_thu_hoi FROM anon, authenticated;
GRANT SELECT, INSERT ON public.vat_tu_thu_hoi TO authenticated;

DROP POLICY IF EXISTS "Xem vật tư thu hồi" ON public.vat_tu_thu_hoi;
CREATE POLICY "Xem vật tư thu hồi" ON public.vat_tu_thu_hoi
FOR SELECT TO authenticated USING ((SELECT public.co_quyen_vat_tu_thu_hoi(false)));

DROP POLICY IF EXISTS "Nhập vật tư thu hồi" ON public.vat_tu_thu_hoi;
CREATE POLICY "Nhập vật tư thu hồi" ON public.vat_tu_thu_hoi
FOR INSERT TO authenticated WITH CHECK ((SELECT public.co_quyen_vat_tu_thu_hoi(true)));

COMMIT;
