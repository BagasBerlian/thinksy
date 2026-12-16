-- ============================================================================
-- MIGRATION: GURU MAPEL PERSISTENCE & OWNERSHIP
-- Memastikan mapel yang dibuat guru tersimpan ke database Supabase (kelas_aktif_mapel)
-- dan terisolasi per akun guru (guru_id -> profil.id), serta keanggotaan siswa per mapel.
-- ============================================================================

-- 1. Tambahkan kolom kepemilikan guru & metadata classroom pada kelas_aktif_mapel
ALTER TABLE public.kelas_aktif_mapel
  ADD COLUMN IF NOT EXISTS guru_id UUID REFERENCES public.profil(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS nama_tampilan TEXT,
  ADD COLUMN IF NOT EXISTS section TEXT DEFAULT 'Fase D • Kurikulum Merdeka',
  ADD COLUMN IF NOT EXISTS room TEXT DEFAULT 'Ruang Kelas',
  ADD COLUMN IF NOT EXISTS theme_color TEXT DEFAULT '#1967D2',
  ADD COLUMN IF NOT EXISTS bg_gradient TEXT DEFAULT 'from-blue-700 via-indigo-700 to-slate-900',
  ADD COLUMN IF NOT EXISTS banner_type TEXT DEFAULT 'illustration',
  ADD COLUMN IF NOT EXISTS banner_illustration TEXT DEFAULT 'math',
  ADD COLUMN IF NOT EXISTS banner_photo_url TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS due_soon_date TEXT,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS client_key TEXT;

CREATE INDEX IF NOT EXISTS idx_kelas_aktif_mapel_guru_id
  ON public.kelas_aktif_mapel (guru_id);

CREATE INDEX IF NOT EXISTS idx_kelas_aktif_mapel_kode_lower
  ON public.kelas_aktif_mapel (LOWER(kode_mapel));

-- 2. Backfill data awal yang sudah ada agar konsisten dengan akun guru terkait
UPDATE public.kelas_aktif_mapel
SET
  guru_id = COALESCE(guru_id, 'c403ff8b-2422-43c2-9abd-3f88ac55ec87'::uuid),
  nama_tampilan = COALESCE(nama_tampilan, 'Matematika (Kelas 8)'),
  section = COALESCE(section, 'Fase D • Kurikulum Merdeka'),
  room = COALESCE(room, 'Ruang 8-A'),
  theme_color = COALESCE(theme_color, '#1967D2'),
  bg_gradient = COALESCE(bg_gradient, 'from-blue-700 via-indigo-700 to-slate-900'),
  banner_type = COALESCE(banner_type, 'illustration'),
  banner_illustration = COALESCE(banner_illustration, 'math'),
  client_key = COALESCE(client_key, 'mat-8')
WHERE id = '399c7e00-770a-4023-ad0d-f4ac78aa6d0a'::uuid;

-- 3. Tabel relasi siswa <-> mapel yang diikuti via kode mapel (terpisah dari rombel kelas 8A/8B/8C)
CREATE TABLE IF NOT EXISTS public.anggota_mapel (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mapel_id    UUID NOT NULL REFERENCES public.kelas_aktif_mapel(id) ON DELETE CASCADE,
  siswa_id    UUID NOT NULL REFERENCES public.profil(id) ON DELETE CASCADE,
  dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(mapel_id, siswa_id)
);

CREATE INDEX IF NOT EXISTS idx_anggota_mapel_siswa_id
  ON public.anggota_mapel (siswa_id);

ALTER TABLE public.anggota_mapel ENABLE ROW LEVEL SECURITY;

-- 4. Rapikan RLS policies pada kelas_aktif_mapel & anggota_mapel
DROP POLICY IF EXISTS "Allow all for authenticated" ON public.kelas_aktif_mapel;
DROP POLICY IF EXISTS "Public can view kelas_aktif_mapel" ON public.kelas_aktif_mapel;
DROP POLICY IF EXISTS "kelas_aktif_mapel: authenticated select" ON public.kelas_aktif_mapel;
DROP POLICY IF EXISTS "kelas_aktif_mapel: guru insert own" ON public.kelas_aktif_mapel;
DROP POLICY IF EXISTS "kelas_aktif_mapel: guru update own" ON public.kelas_aktif_mapel;
DROP POLICY IF EXISTS "kelas_aktif_mapel: guru delete own" ON public.kelas_aktif_mapel;

CREATE POLICY "kelas_aktif_mapel: public read"
  ON public.kelas_aktif_mapel FOR SELECT
  USING (true);

CREATE POLICY "kelas_aktif_mapel: guru insert own"
  ON public.kelas_aktif_mapel FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran IN ('guru', 'admin_sekolah')
    )
    AND (guru_id IS NULL OR guru_id = auth.uid())
  );

CREATE POLICY "kelas_aktif_mapel: guru update own"
  ON public.kelas_aktif_mapel FOR UPDATE
  USING (
    guru_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran = 'admin_sekolah'
    )
  );

CREATE POLICY "kelas_aktif_mapel: guru delete own"
  ON public.kelas_aktif_mapel FOR DELETE
  USING (
    guru_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran = 'admin_sekolah'
    )
  );

DROP POLICY IF EXISTS "anggota_mapel: select own or staff" ON public.anggota_mapel;
DROP POLICY IF EXISTS "anggota_mapel: siswa insert own" ON public.anggota_mapel;
DROP POLICY IF EXISTS "anggota_mapel: siswa/staff delete" ON public.anggota_mapel;

CREATE POLICY "anggota_mapel: select own or staff"
  ON public.anggota_mapel FOR SELECT
  USING (
    siswa_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran IN ('guru', 'admin_sekolah')
    )
  );

CREATE POLICY "anggota_mapel: siswa insert own"
  ON public.anggota_mapel FOR INSERT
  WITH CHECK (siswa_id = auth.uid());

CREATE POLICY "anggota_mapel: siswa/staff delete"
  ON public.anggota_mapel FOR DELETE
  USING (
    siswa_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profil
      WHERE id = auth.uid() AND peran IN ('guru', 'admin_sekolah')
    )
  );
