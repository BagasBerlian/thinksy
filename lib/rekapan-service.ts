import fs from "fs";
import path from "path";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAllSharedClasses } from "@/lib/shared-classes";
import { getStudentJoinedClasses } from "@/lib/student-enrollments";
import { isMapelHidden } from "@/lib/mapel-lifecycle";

export type RekapanTabId = "presensi" | "kuis" | "ulangan" | "ujian";

export interface RekapanColumnDef {
  id: string;
  label: string;
  shortLabel?: string;
  mapel?: string | null;
  kkm?: number;
}

export interface DailyAttendanceCell {
  date: string;
  code: "H" | "T" | "I" | "S" | "A" | "-";
  status: string;
  waktuMasuk: string | null;
}

export interface RekapanStudentRow {
  no: number;
  id: string;
  nama: string;
  nisn: string;
  kelas: string;
  enrolledClassIds: string[];
  foto: string | null;
  presensi: {
    hadir: number;
    terlambat: number;
    izin: number;
    sakit: number;
    alpa: number;
    totalTercatat: number;
    persenKehadiran: number;
    dailyByDate: Record<string, DailyAttendanceCell>;
  };
  kuis: {
    scores: Record<string, number | null>;
    completedCount: number;
    totalCount: number;
    average: number | null;
  };
  ulangan: {
    scores: Record<string, number | null>;
    completedCount: number;
    totalCount: number;
    average: number | null;
    statusKKM: "Tuntas" | "Remedial" | "Belum";
  };
  ujian: {
    scores: Record<string, number | null>;
    completedCount: number;
    totalCount: number;
    average: number | null;
    statusKKM: "Tuntas" | "Remedial" | "Belum";
  };
}

export interface RekapanPayload {
  sekolahNama: string;
  month: string; // YYYY-MM
  availableClasses: { id: string; name: string }[];
  attendanceDates: string[]; // sorted YYYY-MM-DD in selected month
  quizColumns: RekapanColumnDef[];
  ulanganColumns: RekapanColumnDef[];
  ujianColumns: RekapanColumnDef[];
  students: RekapanStudentRow[];
  kkmStandar: number;
}

function getDeletedUjianIds(): Set<string> {
  try {
    const filePath = path.join(process.cwd(), "data", "deleted_ujian.json");
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      if (Array.isArray(parsed)) {
        return new Set(parsed.map(String));
      }
    }
  } catch {}
  return new Set();
}

export function getDefaultMonthStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getMonthDateRange(monthStr: string): {
  month: string;
  startDate: string;
  endDate: string;
} {
  const valid = /^\d{4}-\d{2}$/.test(monthStr)
    ? monthStr
    : getDefaultMonthStr();
  const [y, m] = valid.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    month: valid,
    startDate: `${valid}-01`,
    endDate: `${valid}-${String(lastDay).padStart(2, "0")}`,
  };
}

function normalizeAttendanceCode(
  statusRaw?: string | null
): "H" | "T" | "S" | "I" | "A" {
  const s = (statusRaw || "").toLowerCase();
  if (s.includes("terlambat") || s.includes("telat")) return "T";
  if (s.includes("sakit")) return "S";
  if (s.includes("izin")) return "I";
  if (s.includes("alpa") || s.includes("alpha") || s.includes("tidak hadir")) {
    return "A";
  }
  return "H";
}

function formatTimeWib(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return null;
    return dt.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    });
  } catch {
    return null;
  }
}

export async function getGuruRekapanData(options?: {
  sekolahId?: string | null;
  month?: string | null;
}): Promise<RekapanPayload> {
  const adminDb = createAdminClient();
  const KKM = 75;
  const { month, startDate, endDate } = getMonthDateRange(
    options?.month || getDefaultMonthStr()
  );

  // 1. Sekolah info
  let sekolahNama = "Sekolah Thinksy";
  if (options?.sekolahId) {
    try {
      const { data: sek } = await adminDb
        .from("sekolah")
        .select("nama")
        .eq("id", options.sekolahId)
        .maybeSingle();
      if (sek?.nama) sekolahNama = sek.nama;
    } catch {}
  }

  // 2. Real students from `profil`
  let dbStudents: any[] = [];
  try {
    if (options?.sekolahId) {
      const { data } = await adminDb
        .from("profil")
        .select("id, nama_lengkap, nisn, foto_url, sekolah_id")
        .eq("peran", "siswa")
        .eq("sekolah_id", options.sekolahId)
        .order("nama_lengkap", { ascending: true });
      if (data && data.length > 0) dbStudents = data;
    }
    if (dbStudents.length === 0) {
      const { data } = await adminDb
        .from("profil")
        .select("id, nama_lengkap, nisn, foto_url, sekolah_id")
        .eq("peran", "siswa")
        .order("nama_lengkap", { ascending: true });
      if (data) dbStudents = data;
    }
  } catch (err) {
    console.warn("[REKAPAN PROFIL QUERY]", err);
  }

  const studentIds = dbStudents.map((s) => s.id);

  // 3. Homeroom class (`anggota_kelas`) & joined classes
  const homeroomMap = new Map<string, string>();
  if (studentIds.length > 0) {
    try {
      const { data: members } = await adminDb
        .from("anggota_kelas")
        .select("siswa_id, kelas:kelas_id ( id, nama_kelas )")
        .in("siswa_id", studentIds);

      (members || []).forEach((m: any) => {
        const kObj = Array.isArray(m.kelas) ? m.kelas[0] : m.kelas;
        if (m.siswa_id && kObj?.nama_kelas && !homeroomMap.has(m.siswa_id)) {
          homeroomMap.set(m.siswa_id, kObj.nama_kelas);
        }
      });
    } catch {}
  }

  const sharedClasses = getAllSharedClasses();
  const availableClassesMap = new Map<string, { id: string; name: string }>();
  sharedClasses.forEach((c) => {
    availableClassesMap.set(c.id, {
      id: c.id,
      name: c.nama_kelas || c.name,
    });
  });

  // 4. Daily attendance (`presensi`) for selected month
  const presensiRowsByStudent = new Map<string, Map<string, DailyAttendanceCell>>();
  const dateSet = new Set<string>();

  if (studentIds.length > 0) {
    try {
      const { data: presRows } = await adminDb
        .from("presensi")
        .select("id, siswa_id, tanggal, waktu_masuk, status")
        .in("siswa_id", studentIds)
        .gte("tanggal", startDate)
        .lte("tanggal", endDate)
        .order("tanggal", { ascending: true });

      (presRows || []).forEach((p: any) => {
        const dateStr = String(p.tanggal || "").split("T")[0];
        if (!dateStr) return;
        dateSet.add(dateStr);

        let stMap = presensiRowsByStudent.get(p.siswa_id);
        if (!stMap) {
          stMap = new Map();
          presensiRowsByStudent.set(p.siswa_id, stMap);
        }

        const code = normalizeAttendanceCode(p.status);
        stMap.set(dateStr, {
          date: dateStr,
          code,
          status: p.status || "Hadir",
          waktuMasuk: formatTimeWib(p.waktu_masuk),
        });
      });
    } catch (err) {
      console.warn("[REKAPAN PRESENSI QUERY]", err);
    }
  }

  const attendanceDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));

  // 5. Quiz columns (`bab`) and completed sessions (`sesi`)
  let babRows: any[] = [];
  try {
    const { data: babs } = await adminDb
      .from("bab")
      .select("id, judul, urutan, mapel, sekolah_id")
      .order("urutan", { ascending: true });

    if (babs) {
      babRows = (options?.sekolahId
        ? babs.filter(
            (b) => !b.sekolah_id || b.sekolah_id === options.sekolahId
          )
        : babs
      ).filter((b) => !isMapelHidden(b.mapel || "Matematika"));
    }
  } catch {}

  const visibleBabIds = new Set(babRows.map((b) => b.id));
  const quizScoreMap = new Map<string, Map<string, number>>();
  if (studentIds.length > 0 && visibleBabIds.size > 0) {
    try {
      const { data: sesiRows } = await adminDb
        .from("sesi")
        .select("id, siswa_id, bab_id, status_sesi, skor_akhir, selesai_pada")
        .in("siswa_id", studentIds)
        .eq("status_sesi", "selesai")
        .order("selesai_pada", { ascending: true });

      (sesiRows || []).forEach((s: any) => {
        if (!s.bab_id || !visibleBabIds.has(s.bab_id) || s.skor_akhir === null || s.skor_akhir === undefined) {
          return;
        }
        const score = Math.round(Number(s.skor_akhir));
        if (Number.isNaN(score)) return;

        let stMap = quizScoreMap.get(s.siswa_id);
        if (!stMap) {
          stMap = new Map();
          quizScoreMap.set(s.siswa_id, stMap);
        }
        // Simpan skor terbaik jika siswa mengerjakan lebih dari 1 kali
        const prev = stMap.get(s.bab_id);
        if (prev === undefined || score > prev) {
          stMap.set(s.bab_id, score);
        }
      });
    } catch (err) {
      console.warn("[REKAPAN SESI KUIS QUERY]", err);
    }
  }

  const quizColumns: RekapanColumnDef[] = babRows.map((b, idx) => ({
    id: b.id,
    label: b.judul || `Bab ${b.urutan || idx + 1}`,
    shortLabel: `Bab ${b.urutan || idx + 1}`,
    mapel: b.mapel || "Matematika",
  }));

  // 6. Ulangan & Ujian columns (`ujian`) + results (`sesi_ujian`)
  const deletedUjianIds = getDeletedUjianIds();
  let examRows: any[] = [];
  try {
    const { data: ujianData } = await adminDb
      .from("ujian")
      .select("id, judul, mapel, tipe, passing_grade, status, sekolah_id, dibuat_pada")
      .order("dibuat_pada", { ascending: true });

    if (ujianData) {
      examRows = ujianData.filter((u) => {
        if (deletedUjianIds.has(u.id)) return false;
        if (isMapelHidden(u.mapel || "Matematika")) return false;
        if (options?.sekolahId && u.sekolah_id && u.sekolah_id !== options.sekolahId) {
          return false;
        }
        return true;
      });
    }
  } catch {}

  const ulanganColumns: RekapanColumnDef[] = [];
  const ujianColumns: RekapanColumnDef[] = [];

  for (const u of examRows) {
    const col: RekapanColumnDef = {
      id: u.id,
      label: u.judul || "Asesmen",
      mapel: u.mapel || "Matematika",
      kkm: u.passing_grade || KKM,
    };
    const isUjian =
      u.tipe === "ujian" ||
      (/ujian resmi|pts|pas|pat/i.test(u.judul || "") && u.tipe !== "ulangan");
    if (isUjian) {
      ujianColumns.push(col);
    } else {
      ulanganColumns.push(col);
    }
  }

  const examScoreMap = new Map<string, Map<string, number>>();
  if (studentIds.length > 0) {
    try {
      const { data: suRows } = await adminDb
        .from("sesi_ujian")
        .select("id, siswa_id, ujian_id, status, nilai_akhir")
        .in("siswa_id", studentIds)
        .eq("status", "selesai");

      (suRows || []).forEach((su: any) => {
        if (
          !su.ujian_id ||
          su.nilai_akhir === null ||
          su.nilai_akhir === undefined
        ) {
          return;
        }
        const score = Math.round(Number(su.nilai_akhir));
        if (Number.isNaN(score)) return;

        let stMap = examScoreMap.get(su.siswa_id);
        if (!stMap) {
          stMap = new Map();
          examScoreMap.set(su.siswa_id, stMap);
        }
        stMap.set(su.ujian_id, score);
      });
    } catch (err) {
      console.warn("[REKAPAN SESI UJIAN QUERY]", err);
    }
  }

  // 7. Assemble strictly real student rows
  const students: RekapanStudentRow[] = dbStudents.map((st, idx) => {
    const joinedClasses = getStudentJoinedClasses(st.id);
    const enrolledClassIds = joinedClasses.map((c) => c.id);

    joinedClasses.forEach((jc) => {
      if (!availableClassesMap.has(jc.id)) {
        availableClassesMap.set(jc.id, { id: jc.id, name: jc.nama_kelas });
      }
    });

    const homeroom = homeroomMap.get(st.id);
    const kelasLabel =
      homeroom ||
      (joinedClasses.length > 0
        ? joinedClasses.map((c) => c.nama_kelas).join(", ")
        : "Belum Masuk Kelas");

    // Presensi harian untuk siswa ini
    const stPresMap = presensiRowsByStudent.get(st.id) || new Map();
    let hadir = 0;
    let terlambat = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;
    const dailyByDate: Record<string, DailyAttendanceCell> = {};

    attendanceDates.forEach((dt) => {
      const cell = stPresMap.get(dt);
      if (cell) {
        dailyByDate[dt] = cell;
        if (cell.code === "H") hadir++;
        else if (cell.code === "T") terlambat++;
        else if (cell.code === "S") sakit++;
        else if (cell.code === "I") izin++;
        else if (cell.code === "A") alpa++;
      } else {
        dailyByDate[dt] = {
          date: dt,
          code: "-",
          status: "Belum Tercatat",
          waktuMasuk: null,
        };
      }
    });

    const totalTercatat = hadir + terlambat + sakit + izin + alpa;
    const persenKehadiran =
      totalTercatat > 0
        ? Math.round(((hadir + terlambat) / totalTercatat) * 100)
        : 0;

    // Nilai kuis per bab
    const stQuizMap = quizScoreMap.get(st.id) || new Map();
    const quizScores: Record<string, number | null> = {};
    let quizSum = 0;
    let quizCompletedCount = 0;

    quizColumns.forEach((col) => {
      const val = stQuizMap.has(col.id) ? stQuizMap.get(col.id)! : null;
      quizScores[col.id] = val;
      if (val !== null) {
        quizSum += val;
        quizCompletedCount++;
      }
    });

    const quizAverage =
      quizCompletedCount > 0 ? Math.round(quizSum / quizCompletedCount) : null;

    // Nilai ulangan & ujian
    const stExamMap = examScoreMap.get(st.id) || new Map();

    const ulanganScores: Record<string, number | null> = {};
    let ulanganSum = 0;
    let ulanganCompletedCount = 0;
    ulanganColumns.forEach((col) => {
      const val = stExamMap.has(col.id) ? stExamMap.get(col.id)! : null;
      ulanganScores[col.id] = val;
      if (val !== null) {
        ulanganSum += val;
        ulanganCompletedCount++;
      }
    });
    const ulanganAverage =
      ulanganCompletedCount > 0
        ? Math.round(ulanganSum / ulanganCompletedCount)
        : null;
    const ulanganStatus: "Tuntas" | "Remedial" | "Belum" =
      ulanganAverage === null
        ? "Belum"
        : ulanganAverage >= KKM
        ? "Tuntas"
        : "Remedial";

    const ujianScores: Record<string, number | null> = {};
    let ujianSum = 0;
    let ujianCompletedCount = 0;
    ujianColumns.forEach((col) => {
      const val = stExamMap.has(col.id) ? stExamMap.get(col.id)! : null;
      ujianScores[col.id] = val;
      if (val !== null) {
        ujianSum += val;
        ujianCompletedCount++;
      }
    });
    const ujianAverage =
      ujianCompletedCount > 0
        ? Math.round(ujianSum / ujianCompletedCount)
        : null;
    const ujianStatus: "Tuntas" | "Remedial" | "Belum" =
      ujianAverage === null
        ? "Belum"
        : ujianAverage >= KKM
        ? "Tuntas"
        : "Remedial";

    return {
      no: idx + 1,
      id: st.id,
      nama: st.nama_lengkap || "Siswa",
      nisn: st.nisn ? String(st.nisn) : "-",
      kelas: kelasLabel,
      enrolledClassIds,
      foto: st.foto_url || null,
      presensi: {
        hadir,
        terlambat,
        izin,
        sakit,
        alpa,
        totalTercatat,
        persenKehadiran,
        dailyByDate,
      },
      kuis: {
        scores: quizScores,
        completedCount: quizCompletedCount,
        totalCount: quizColumns.length,
        average: quizAverage,
      },
      ulangan: {
        scores: ulanganScores,
        completedCount: ulanganCompletedCount,
        totalCount: ulanganColumns.length,
        average: ulanganAverage,
        statusKKM: ulanganStatus,
      },
      ujian: {
        scores: ujianScores,
        completedCount: ujianCompletedCount,
        totalCount: ujianColumns.length,
        average: ujianAverage,
        statusKKM: ujianStatus,
      },
    };
  });

  return {
    sekolahNama,
    month,
    availableClasses: Array.from(availableClassesMap.values()),
    attendanceDates,
    quizColumns,
    ulanganColumns,
    ujianColumns,
    students,
    kkmStandar: KKM,
  };
}
