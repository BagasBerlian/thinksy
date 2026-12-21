-- ============================================================================
-- MIGRATION: ADMIN MANAGEMENT DATA (PRESENSI CONFIG & PRESENSI PEGAWAI)
-- 1. Tambah kolom jadwal hari aktif presensi siswa & jam kerja guru/staf pada `sekolah`.
-- 2. Buat tabel `presensi_pegawai` terpisah dari `presensi` siswa untuk cek/kelola
--    absensi harian guru, staf, dan karyawan sekolah.
-- ============================================================================

ALTER TABLE public.sekolah
  ADD COLUMN IF NOT EXISTS hari_aktif_presensi JSONB DEFAULT '["Senin","Selasa","Rabu","Kamis","Jumat"]'::jsonb,
  ADD COLUMN IF NOT EXISTS jam_masuk_guru TIME DEFAULT '07:00:00',
  ADD COLUMN IF NOT EXISTS jam_terlambat_guru TIME DEFAULT '07:15:00',
  ADD COLUMN IF NOT EXISTS jam_pulang_guru TIME DEFAULT '15:00:00',
  ADD COLUMN IF NOT EXISTS hari_aktif_guru JSONB DEFAULT '["Senin","Selasa","Rabu","Kamis","Jumat"]'::jsonb;

CREATE TABLE IF NOT EXISTS public.presensi_pegawai (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pegawai_id      UUID NOT NULL REFERENCES public.profil(id) ON DELETE CASCADE,
  sekolah_id      UUID REFERENCES public.sekolah(id) ON DELETE CASCADE,
  tanggal         DATE NOT NULL DEFAULT CURRENT_DATE,
  waktu_masuk     TIMESTAMPTZ,
  waktu_pulang    TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'Hadir',
  catatan         TEXT,
  dibuat_pada     TIMESTAMPTZ NOT NULL DEFAULT now(),
  diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(pegawai_id, tanggal)
);

CREATE INDEX IF NOT EXISTS idx_presensi_pegawai_tanggal
  ON public.presensi_pegawai (tanggal, pegawai_id);

ALTER TABLE public.presensi_pegawai ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "presensi_pegawai: admin kelola" ON public.presensi_pegawai;
DROP POLICY IF EXISTS "presensi_pegawai: pegawai baca sendiri" ON public.presensi_pegawai;

CREATE POLICY "presensi_pegawai: admin kelola"
  ON public.presensi_pegawai FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran = 'admin_sekolah'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran = 'admin_sekolah'
    )
  );

CREATE POLICY "presensi_pegawai: pegawai baca sendiri"
  ON public.presensi_pegawai FOR SELECT
  TO authenticated
  USING (pegawai_id = auth.uid());
