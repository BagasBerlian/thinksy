import fs from "fs";
import path from "path";
import {
  getAllSharedClasses,
  isClassArchived,
  isClassDeleted,
  SharedClassRecord,
} from "@/lib/shared-classes";
import { getAllUnenrollRequests } from "@/lib/unenroll-requests";

const DATA_DIR = path.join(process.cwd(), "data");
const ENROLLMENTS_FILE = path.join(DATA_DIR, "student_enrollments.json");

export interface StudentClassSnapshot {
  id: string;
  nama_kelas: string;
  nama_guru: string;
  foto_guru?: string;
  mata_pelajaran?: string;
  ruang?: string;
  kode_kelas?: string;
  banner_color: string;
  banner_pattern?: string;
  bgGradient?: string;
  bannerType?: "illustration" | "photo";
  bannerPhotoUrl?: string;
  description?: string;
}

export interface StudentEnrollmentRecord {
  classId: string;
  kode_kelas?: string;
  joinedAt: string;
  snapshot?: StudentClassSnapshot;
}

type EnrollmentsMap = Record<string, StudentEnrollmentRecord[]>;

function ensureEnrollmentsFile() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(ENROLLMENTS_FILE)) {
      fs.writeFileSync(ENROLLMENTS_FILE, JSON.stringify({}, null, 2), "utf8");
    }
  } catch (err) {
    console.warn("[STUDENT ENROLLMENTS] Gagal inisialisasi file:", err);
  }
}

function readAllEnrollmentsMap(): EnrollmentsMap {
  try {
    ensureEnrollmentsFile();
    if (fs.existsSync(ENROLLMENTS_FILE)) {
      const raw = fs.readFileSync(ENROLLMENTS_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as EnrollmentsMap;
      }
    }
  } catch (err) {
    console.warn("[STUDENT ENROLLMENTS] Gagal membaca file:", err);
  }
  return {};
}

function writeAllEnrollmentsMap(map: EnrollmentsMap) {
  try {
    ensureEnrollmentsFile();
    fs.writeFileSync(ENROLLMENTS_FILE, JSON.stringify(map, null, 2), "utf8");
  } catch (err) {
    console.warn("[STUDENT ENROLLMENTS] Gagal menulis file:", err);
  }
}

function normalizeBannerPattern(
  raw?: string
): "matematika" | "science" | "tech" | "book" | "globe" | "social" | "civics" | "art" {
  const val = (raw || "").toLowerCase();
  if (val === "science" || val === "ipa") return "science";
  if (val === "tech" || val === "coding" || val === "informatika") return "tech";
  if (val === "book" || val === "literature") return "book";
  if (val === "globe" || val === "english") return "globe";
  if (val === "social") return "social";
  if (val === "civics") return "civics";
  if (val === "art") return "art";
  return "matematika";
}

function toSnapshot(cls: SharedClassRecord): StudentClassSnapshot {
  return {
    id: cls.id,
    nama_kelas: cls.nama_kelas || cls.name,
    nama_guru: cls.nama_guru || cls.teacherName || "Ibu Siti Rahmawati, M.Pd.",
    foto_guru: "/images/foto-guru.jpg",
    mata_pelajaran: cls.mata_pelajaran || cls.mapel,
    ruang: cls.ruang || cls.room || "Ruang Kelas",
    kode_kelas: cls.kode_kelas || cls.subjectCode,
    banner_color: cls.banner_color || cls.themeColor || "#1967D2",
    banner_pattern: normalizeBannerPattern(
      cls.banner_pattern || cls.bannerIllustration
    ),
    bgGradient: cls.bgGradient || "from-blue-700 via-indigo-700 to-slate-900",
    bannerType: cls.bannerPhotoUrl ? "photo" : cls.bannerType || "illustration",
    bannerPhotoUrl: cls.bannerPhotoUrl || "",
    description: cls.description || `Kelas ${cls.nama_kelas || cls.name}`,
  };
}

/**
 * Mendaftarkan siswa ke kelas tertentu secara persisten berdasarkan user ID.
 */
export function enrollStudentInClass(
  studentId: string,
  cls: SharedClassRecord
): StudentEnrollmentRecord {
  const map = readAllEnrollmentsMap();
  const current = Array.isArray(map[studentId]) ? map[studentId] : [];
  const snapshot = toSnapshot(cls);
  const cleanId = cls.id.toLowerCase().trim();
  const cleanCode = (cls.kode_kelas || cls.subjectCode || "").toLowerCase().trim();

  const record: StudentEnrollmentRecord = {
    classId: cls.id,
    kode_kelas: cls.kode_kelas || cls.subjectCode,
    joinedAt: new Date().toISOString(),
    snapshot,
  };

  const filtered = current.filter((item) => {
    const itemId = (item.classId || "").toLowerCase().trim();
    const itemCode = (item.kode_kelas || "").toLowerCase().trim();
    if (itemId === cleanId) return false;
    if (cleanCode && itemCode && itemCode === cleanCode) return false;
    return true;
  });

  map[studentId] = [record, ...filtered];
  writeAllEnrollmentsMap(map);
  return record;
}

/**
 * Menghapus keanggotaan siswa dari kelas tertentu (misal saat leave/unenroll disetujui).
 */
export function removeStudentEnrollment(
  studentId: string,
  classIdOrCode: string
): boolean {
  if (!studentId || !classIdOrCode) return false;
  const clean = classIdOrCode.toLowerCase().trim();
  const map = readAllEnrollmentsMap();
  const current = map[studentId];
  if (!Array.isArray(current) || current.length === 0) return false;

  const next = current.filter((item) => {
    const itemId = (item.classId || "").toLowerCase().trim();
    const itemCode = (item.kode_kelas || "").toLowerCase().trim();
    return itemId !== clean && itemCode !== clean;
  });

  if (next.length === current.length) return false;
  map[studentId] = next;
  writeAllEnrollmentsMap(map);
  return true;
}

/**
 * Menghapus kelas tertentu dari seluruh akun siswa (saat guru menghapus kelas permanen).
 */
export function removeClassFromAllStudents(classIdOrCode: string): void {
  if (!classIdOrCode) return;
  const clean = classIdOrCode.toLowerCase().trim();
  const map = readAllEnrollmentsMap();
  let changed = false;

  for (const studentId of Object.keys(map)) {
    const list = map[studentId];
    if (!Array.isArray(list)) continue;
    const next = list.filter((item) => {
      const itemId = (item.classId || "").toLowerCase().trim();
      const itemCode = (item.kode_kelas || "").toLowerCase().trim();
      return itemId !== clean && itemCode !== clean;
    });
    if (next.length !== list.length) {
      map[studentId] = next;
      changed = true;
    }
  }

  if (changed) {
    writeAllEnrollmentsMap(map);
  }
}

/**
 * Mengambil daftar kelas aktif yang diikuti oleh user siswa tertentu.
 * Jika siswa belum pernah join kelas apa pun, mengembalikan array kosong [].
 */
export function getStudentJoinedClasses(
  studentId?: string | null
): StudentClassSnapshot[] {
  if (!studentId) return [];
  const map = readAllEnrollmentsMap();
  const records = map[studentId];
  if (!Array.isArray(records) || records.length === 0) {
    return [];
  }

  const sharedClasses = getAllSharedClasses();
  const unenrollRequests = getAllUnenrollRequests().filter(
    (r) => r.studentId === studentId && r.status === "approved"
  );

  const result: StudentClassSnapshot[] = [];
  const seenIds = new Set<string>();

  for (const rec of records) {
    const recId = (rec.classId || "").toLowerCase().trim();
    const recCode = (rec.kode_kelas || "").toLowerCase().trim();
    if (!recId) continue;

    // Abaikan jika kelas telah dihapus atau diarsipkan oleh guru
    if (
      isClassDeleted(recId) ||
      isClassArchived(recId) ||
      (recCode && (isClassDeleted(recCode) || isClassArchived(recCode)))
    ) {
      continue;
    }

    // Abaikan jika ada approval unenroll yang lebih baru dari waktu join terakhir
    const joinedAtMs = rec.joinedAt ? new Date(rec.joinedAt).getTime() : 0;
    const isApprovedUnenrolled = unenrollRequests.some((r) => {
      const rId = (r.classId || "").toLowerCase().trim();
      const matchesClass = rId === recId || (recCode && rId === recCode);
      if (!matchesClass) return false;
      const processedMs = new Date(
        r.processedAt || r.requestedAt || 0
      ).getTime();
      return processedMs >= joinedAtMs;
    });
    if (isApprovedUnenrolled) continue;

    // Hydrate metadata terbaru dari shared classes registry bila tersedia
    const freshShared = sharedClasses.find((sc) => {
      const scId = (sc.id || "").toLowerCase().trim();
      const scCode = (sc.kode_kelas || sc.subjectCode || "")
        .toLowerCase()
        .trim();
      return scId === recId || (recCode && scCode === recCode);
    });

    if (
      freshShared &&
      (isClassDeleted(freshShared.id) || isClassArchived(freshShared.id))
    ) {
      continue;
    }

    const hydrated: StudentClassSnapshot | null = freshShared
      ? toSnapshot(freshShared)
      : rec.snapshot || null;

    if (!hydrated || seenIds.has(hydrated.id.toLowerCase())) continue;
    seenIds.add(hydrated.id.toLowerCase());
    result.push(hydrated);
  }

  return result;
}
