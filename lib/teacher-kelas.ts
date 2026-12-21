import fs from "fs";
import path from "path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDbPool } from "@/lib/db";
import { getWIBDayName } from "@/lib/streak";

export type TeacherKelasAccessReason =
  | "wali_kelas"
  | "jadwal_hari_ini"
  | "penugasan_admin"
  | "admin_sekolah";

export interface TeacherKelasItem {
  id: string;
  nama_kelas: string;
  sekolah_id: string | null;
  accessReason?: TeacherKelasAccessReason;
  todayDayName?: string;
}

const ASSIGNMENTS_FILE = path.join(
  process.cwd(),
  "data",
  "guru_kelas_assignments.json"
);

export function readTeacherAssignmentsMap(): Record<string, string[]> {
  try {
    if (!fs.existsSync(ASSIGNMENTS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(ASSIGNMENTS_FILE, "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string[]>;
    }
  } catch (err) {
    console.warn("[TEACHER KELAS] Gagal membaca guru_kelas_assignments.json:", err);
  }
  return {};
}

export function writeTeacherAssignmentsMap(map: Record<string, string[]>) {
  const dir = path.dirname(ASSIGNMENTS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(ASSIGNMENTS_FILE, JSON.stringify(map, null, 2), "utf8");
}

/**
 * Mengambil daftar jurusan/rombel (TKR, TSM, DPIB, RPL, ANIMASI, PBS) yang boleh diakses oleh guru pada hari ini:
 * 1. Admin sekolah -> semua jurusan.
 * 2. Wali kelas (`kelas.wali_kelas_id === teacherId`) -> selalu punya akses ke jurusan perwaliannya.
 * 3. Guru mapel yang memiliki jadwal pada hari ini (WIB) di tabel `jadwal_kelas` untuk jurusan tersebut.
 * 4. Fallback transisi: jika suatu jurusan BELUM memiliki jadwal sama sekali di `jadwal_kelas`,
 *    gunakan pemetaan pengampu di `data/guru_kelas_assignments.json`.
 */
export async function getTeacherAssignedKelas(
  adminDb: SupabaseClient,
  teacherId: string,
  options?: { role?: string | null; date?: Date }
): Promise<TeacherKelasItem[]> {
  if (!teacherId) return [];

  const todayDayName = getWIBDayName(options?.date);
  const todayNorm = todayDayName.toLowerCase().trim();

  let allKelas: Array<{
    id: string;
    nama_kelas: string;
    sekolah_id: string | null;
    wali_kelas_id: string | null;
  }> = [];

  try {
    const pool = getDbPool();
    const { rows } = await pool.query(
      `SELECT id, nama_kelas, sekolah_id, wali_kelas_id
       FROM public.kelas
       ORDER BY array_position(ARRAY['TKR','TSM','DPIB','RPL','ANIMASI','PBS'], upper(trim(nama_kelas))), nama_kelas ASC`
    );
    allKelas = rows.map((r: any) => ({
      id: String(r.id),
      nama_kelas: String(r.nama_kelas),
      sekolah_id: r.sekolah_id ? String(r.sekolah_id) : null,
      wali_kelas_id: r.wali_kelas_id ? String(r.wali_kelas_id) : null,
    }));
  } catch {
    const { data, error } = await adminDb
      .from("kelas")
      .select("id, nama_kelas, sekolah_id, wali_kelas_id")
      .order("nama_kelas", { ascending: true });
    if (error || !data) {
      console.error("[TEACHER KELAS] Error fetching kelas:", error);
      return [];
    }
    allKelas = data.map((k: any) => ({
      id: String(k.id),
      nama_kelas: String(k.nama_kelas),
      sekolah_id: k.sekolah_id ? String(k.sekolah_id) : null,
      wali_kelas_id: k.wali_kelas_id ? String(k.wali_kelas_id) : null,
    }));
  }

  if (options?.role === "admin_sekolah") {
    return allKelas.map((k) => ({
      id: k.id,
      nama_kelas: k.nama_kelas,
      sekolah_id: k.sekolah_id,
      accessReason: "admin_sekolah" as const,
      todayDayName,
    }));
  }

  // Ambil jadwal pelajaran dari public.jadwal_kelas untuk menentukan kelas yang diajar hari ini
  const classesWithAnySchedule = new Set<string>();
  const classesScheduledTodayForTeacher = new Set<string>();
  try {
    const pool = getDbPool();
    const { rows: jadwalRows } = await pool.query(
      `SELECT kelas_id, guru_id, LOWER(TRIM(hari)) AS hari_norm
       FROM public.jadwal_kelas`
    );
    for (const row of jadwalRows) {
      if (!row.kelas_id) continue;
      const kId = String(row.kelas_id);
      classesWithAnySchedule.add(kId);
      if (
        row.guru_id &&
        String(row.guru_id) === teacherId &&
        String(row.hari_norm || "") === todayNorm
      ) {
        classesScheduledTodayForTeacher.add(kId);
      }
    }
  } catch (err) {
    console.warn("[TEACHER KELAS] jadwal_kelas query skipped:", err);
  }

  const assignmentsMap = readTeacherAssignmentsMap();
  const explicitTargets = new Set(
    (assignmentsMap[teacherId] || []).map((val) => String(val).trim().toLowerCase())
  );

  const allowed: TeacherKelasItem[] = [];
  for (const k of allKelas) {
    if (k.wali_kelas_id && k.wali_kelas_id === teacherId) {
      allowed.push({
        id: k.id,
        nama_kelas: k.nama_kelas,
        sekolah_id: k.sekolah_id,
        accessReason: "wali_kelas",
        todayDayName,
      });
      continue;
    }

    if (classesScheduledTodayForTeacher.has(k.id)) {
      allowed.push({
        id: k.id,
        nama_kelas: k.nama_kelas,
        sekolah_id: k.sekolah_id,
        accessReason: "jadwal_hari_ini",
        todayDayName,
      });
      continue;
    }

    // Jika kelas ini belum memiliki jadwal di jadwal_kelas, fallback ke penugasan Admin
    if (!classesWithAnySchedule.has(k.id)) {
      const idMatch = explicitTargets.has(k.id.toLowerCase());
      const nameMatch = explicitTargets.has(k.nama_kelas.toLowerCase());
      if (idMatch || nameMatch) {
        allowed.push({
          id: k.id,
          nama_kelas: k.nama_kelas,
          sekolah_id: k.sekolah_id,
          accessReason: "penugasan_admin",
          todayDayName,
        });
      }
    }
  }

  return allowed.sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, "id"));
}

export function setTeacherAssignedKelasNames(
  teacherId: string,
  kelasNames: string[]
): string[] {
  const map = readTeacherAssignmentsMap();
  const cleaned = Array.from(
    new Set(kelasNames.map((k) => String(k).trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, "id"));
  map[teacherId] = cleaned;
  writeTeacherAssignmentsMap(map);
  return cleaned;
}
