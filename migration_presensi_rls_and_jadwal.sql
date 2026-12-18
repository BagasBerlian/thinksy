-- ============================================================================
-- MIGRATION: PRESENSI RLS POLICIES & JADWAL KELAS PER HARI
-- 1. Menambahkan RLS policy INSERT & UPDATE pada tabel `presensi` untuk guru & admin_sekolah.
-- 2. Membuat tabel `jadwal_kelas` untuk menyimpan jadwal mapel harian per kelas (8A/8B/8C)
--    dan guru pengajarnya, sehingga otorisasi presensi harian mengikuti Wali Kelas + Jadwal Hari Ini.
-- ============================================================================

-- 1. Perbaiki RLS Policy pada public.presensi untuk Guru & Admin Sekolah
DROP POLICY IF EXISTS "presensi: guru & admin kelola semua" ON public.presensi;
DROP POLICY IF EXISTS "presensi: guru & admin insert" ON public.presensi;
DROP POLICY IF EXISTS "presensi: guru & admin update" ON public.presensi;

CREATE POLICY "presensi: guru & admin insert"
  ON public.presensi FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran IN ('guru', 'admin_sekolah')
    )
  );

CREATE POLICY "presensi: guru & admin update"
  ON public.presensi FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran IN ('guru', 'admin_sekolah')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran IN ('guru', 'admin_sekolah')
    )
  );

-- 2. Buat tabel jadwal_kelas untuk jadwal mapel harian per rombel kelas
CREATE TABLE IF NOT EXISTS public.jadwal_kelas (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sekolah_id     UUID REFERENCES public.sekolah(id) ON DELETE CASCADE,
  kelas_id       UUID NOT NULL REFERENCES public.kelas(id) ON DELETE CASCADE,
  guru_id        UUID REFERENCES public.profil(id) ON DELETE SET NULL,
  mapel_id       UUID REFERENCES public.kelas_aktif_mapel(id) ON DELETE SET NULL,
  mata_pelajaran TEXT NOT NULL,
  nama_guru      TEXT NOT NULL,
  hari           TEXT NOT NULL,
  jam_mulai      TIME NOT NULL DEFAULT '07:30:00',
  jam_selesai    TIME NOT NULL DEFAULT '09:00:00',
  ruangan        TEXT NOT NULL DEFAULT 'Ruang Kelas',
  urutan         INT DEFAULT 1,
  dibuat_pada    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jadwal_kelas_kelas_hari
  ON public.jadwal_kelas (kelas_id, LOWER(hari));

CREATE INDEX IF NOT EXISTS idx_jadwal_kelas_guru_hari
  ON public.jadwal_kelas (guru_id, LOWER(hari));

ALTER TABLE public.jadwal_kelas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "jadwal_kelas: public read" ON public.jadwal_kelas;
DROP POLICY IF EXISTS "jadwal_kelas: admin kelola" ON public.jadwal_kelas;

CREATE POLICY "jadwal_kelas: public read"
  ON public.jadwal_kelas FOR SELECT
  USING (true);

CREATE POLICY "jadwal_kelas: admin kelola"
  ON public.jadwal_kelas FOR ALL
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
