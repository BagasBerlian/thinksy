-- =========================================================================
-- MIGRASI: Ganti rombel kelas 8A, 8B, 8C menjadi Jurusan SMK
-- Daftar Jurusan: TKR, TSM, DPIB, RPL, ANIMASI, PBS
-- =========================================================================

DO $$
DECLARE
  v_sekolah RECORD;
BEGIN
  FOR v_sekolah IN SELECT id FROM public.sekolah LOOP
    -- 1. Rename existing 8A -> TKR, 8B -> TSM, 8C -> DPIB agar relasi anggota_kelas tetap utuh
    IF EXISTS (
      SELECT 1 FROM public.kelas
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = '8A'
    ) AND NOT EXISTS (
      SELECT 1 FROM public.kelas
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = 'TKR'
    ) THEN
      UPDATE public.kelas
      SET nama_kelas = 'TKR'
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = '8A';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.kelas
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = '8B'
    ) AND NOT EXISTS (
      SELECT 1 FROM public.kelas
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = 'TSM'
    ) THEN
      UPDATE public.kelas
      SET nama_kelas = 'TSM'
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = '8B';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.kelas
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = '8C'
    ) AND NOT EXISTS (
      SELECT 1 FROM public.kelas
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = 'DPIB'
    ) THEN
      UPDATE public.kelas
      SET nama_kelas = 'DPIB'
      WHERE sekolah_id = v_sekolah.id AND upper(trim(nama_kelas)) = '8C';
    END IF;

    -- 2. Pastikan seluruh 6 jurusan (TKR, TSM, DPIB, RPL, ANIMASI, PBS) tersedia
    INSERT INTO public.kelas (sekolah_id, nama_kelas)
    SELECT v_sekolah.id, j.nama_jurusan
    FROM (VALUES ('TKR'), ('TSM'), ('DPIB'), ('RPL'), ('ANIMASI'), ('PBS')) AS j(nama_jurusan)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.kelas k
      WHERE k.sekolah_id = v_sekolah.id
        AND upper(trim(k.nama_kelas)) = j.nama_jurusan
    );
  END LOOP;
END $$;
