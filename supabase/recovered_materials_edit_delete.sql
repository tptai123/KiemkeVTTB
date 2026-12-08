BEGIN;

-- stt nhận diện bản ghi; id phản ánh nội dung để kiểm tra trùng và phiên bản.
DROP TRIGGER IF EXISTS trg_tao_id_vat_tu_thu_hoi ON public.vat_tu_thu_hoi;
CREATE TRIGGER trg_tao_id_vat_tu_thu_hoi
BEFORE INSERT OR UPDATE ON public.vat_tu_thu_hoi
FOR EACH ROW EXECUTE FUNCTION public.tao_id_vat_tu_thu_hoi();

GRANT UPDATE (hinh_anh, ma_vat_tu, ten_vat_tu, dvt, so_luong, quy_doi_kg, vi_tri, ghi_chu), DELETE
ON public.vat_tu_thu_hoi TO authenticated;

DROP POLICY IF EXISTS "Sửa vật tư thu hồi" ON public.vat_tu_thu_hoi;
CREATE POLICY "Sửa vật tư thu hồi" ON public.vat_tu_thu_hoi
FOR UPDATE TO authenticated
USING ((SELECT public.co_quyen_vat_tu_thu_hoi(true)))
WITH CHECK ((SELECT public.co_quyen_vat_tu_thu_hoi(true)));

DROP POLICY IF EXISTS "Xóa vật tư thu hồi" ON public.vat_tu_thu_hoi;
CREATE POLICY "Xóa vật tư thu hồi" ON public.vat_tu_thu_hoi
FOR DELETE TO authenticated USING ((SELECT public.co_quyen_vat_tu_thu_hoi(true)));

COMMIT;
