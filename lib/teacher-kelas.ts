import fs from "fs";
import path from "path";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface TeacherKelasItem {
  id: string;
  nama_kelas: string;
  sekolah_id: string | null;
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
 * Mengambil daftar kelas rombel (mis. 8A, 8B, 8C) yang benar-benar diampu
 * atau dipegang oleh guru tertentu (`wali_kelas_id` di tabel `kelas` atau
 * pemetaan pengampu di `data/guru_kelas_assignments.json`).
 */
export async function getTeacherAssignedKelas(
  adminDb: SupabaseClient,
  teacherId: string
): Promise<TeacherKelasItem[]> {
  if (!teacherId) return [];

  const { data: allKelas, error } = await adminDb
    .from("kelas")
    .select("id, nama_kelas, sekolah_id, wali_kelas_id")
    .order("nama_kelas", { ascending: true });

  if (error || !allKelas) {
    console.error("[TEACHER KELAS] Error fetching kelas:", error);
    return [];
  }

  const assignmentsMap = readTeacherAssignmentsMap();
  const explicitTargets = new Set(
    (assignmentsMap[teacherId] || []).map((val) => String(val).trim().toLowerCase())
  );

  return allKelas
    .filter((k) => {
      if (k.wali_kelas_id && k.wali_kelas_id === teacherId) return true;
      const idMatch = explicitTargets.has(String(k.id).trim().toLowerCase());
      const nameMatch = explicitTargets.has(String(k.nama_kelas).trim().toLowerCase());
      return idMatch || nameMatch;
    })
    .map((k) => ({
      id: String(k.id),
      nama_kelas: String(k.nama_kelas),
      sekolah_id: k.sekolah_id ? String(k.sekolah_id) : null,
    }))
    .sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, "id"));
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
