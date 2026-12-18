CREATE TABLE IF NOT EXISTS public.mapping_vttb (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ma_erp text NOT NULL DEFAULT '',
  ten_erp text NOT NULL DEFAULT '',
  dvt_erp text NOT NULL DEFAULT '',
  ma_evn_goc text NOT NULL DEFAULT '',
  ten_evn_goc text NOT NULL DEFAULT '',
  dvt_evn text NOT NULL DEFAULT '',
  ma_evn_moi text NOT NULL DEFAULT '',
  ten_evn_moi text NOT NULL DEFAULT '',
  dvt_moi text NOT NULL DEFAULT '',
  kho text NOT NULL DEFAULT '',
  vi_tri text NOT NULL DEFAULT '',
  so_luong numeric(18, 3) NOT NULL DEFAULT 0,
  don_gia numeric(18, 2) NOT NULL DEFAULT 0,
  cho_tao boolean NOT NULL DEFAULT false,
  ngay_tao timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mapping_vttb ADD COLUMN IF NOT EXISTS cho_tao boolean NOT NULL DEFAULT false;

ALTER TABLE public.mapping_vttb ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mapping_vttb_authenticated_read" ON public.mapping_vttb;
DROP POLICY IF EXISTS "mapping_vttb_authenticated_write" ON public.mapping_vttb;
CREATE POLICY "mapping_vttb_authenticated_read" ON public.mapping_vttb
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "mapping_vttb_authenticated_write" ON public.mapping_vttb
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'mapping_vttb'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mapping_vttb;
  END IF;
END $$;
