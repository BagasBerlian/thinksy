import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, requireApiAuth } from "@/lib/auth/server-guard";
import { getWIBDateString } from "@/lib/streak";

type UiPresensiStatus = "hadir" | "izin" | "sakit" | "alpha" | "belum_absen";

function normalizeUiStatus(rawStatus?: string | null): UiPresensiStatus {
  const s = (rawStatus || "").trim().toLowerCase();
  if (!s) return "belum_absen";
  if (s.includes("izin")) return "izin";
  if (s.includes("sakit")) return "sakit";
  if (s.includes("alpa") || s.includes("alpha") || s.includes("tidak hadir")) return "alpha";
  if (s.includes("hadir") || s.includes("terlambat") || s.includes("telat") || s.includes("verifikasi")) {
    return "hadir";
  }
  return "belum_absen";
}

function formatWibTime(isoOrDate?: string | null): string | null {
  if (!isoOrDate) return null;
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return null;
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${formatted.replace(".", ":")} WIB`;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ kelasId: string }> }
) {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const { kelasId } = await params;
    const adminDb = createAdminClient();
    const todayWIB = getWIBDateString();

    const { data: kelasRow, error: kelasErr } = await adminDb
      .from("kelas")
      .select("id, nama_kelas")
      .eq("id", kelasId)
      .maybeSingle();

    if (kelasErr || !kelasRow) {
      return NextResponse.json({ error: "Kelas tidak ditemukan." }, { status: 404 });
    }

    const { data: anggotaRows, error: anggotaErr } = await adminDb
      .from("anggota_kelas")
      .select(`
        siswa_id,
        profil:siswa_id (
          id,
          nama_lengkap,
          nisn,
          nis,
          jenis_kelamin,
          tempat_lahir,
          tanggal_lahir,
          no_wa,
          jurusan,
          tahun_ajaran,
          foto_url,
          poin,
          streak,
          peran
        )
      `)
      .eq("kelas_id", kelasId);

    if (anggotaErr) {
      return NextResponse.json({ error: anggotaErr.message }, { status: 500 });
    }

    const students = (anggotaRows || [])
      .map((r: any) => (Array.isArray(r.profil) ? r.profil[0] : r.profil))
      .filter((p: any) => p && p.peran === "siswa")
      .sort((a: any, b: any) =>
        String(a.nama_lengkap || "").localeCompare(String(b.nama_lengkap || ""), "id")
      );

    const studentIds = students.map((s: any) => String(s.id));

    // Presensi hari ini (WIB)
    const presensiMap = new Map<string, any>();
    if (studentIds.length > 0) {
      const { data: presensiToday } = await adminDb
        .from("presensi")
        .select("id, siswa_id, tanggal, waktu_masuk, status")
        .eq("tanggal", todayWIB)
        .in("siswa_id", studentIds);

      (presensiToday || []).forEach((p: any) => {
        presensiMap.set(String(p.siswa_id), p);
      });
    }

    const presensiList = students.map((s: any) => {
      const pRec = presensiMap.get(String(s.id));
      const rawStatus = pRec?.status || null;
      return {
        siswa_id: String(s.id),
        nama_lengkap: s.nama_lengkap || "Siswa",
        nisn: s.nisn || "-",
        foto_url: s.foto_url || null,
        status: normalizeUiStatus(rawStatus),
        raw_status: rawStatus || "Belum Absen",
        waktu_masuk: pRec?.waktu_masuk ? formatWibTime(pRec.waktu_masuk) : null,
        is_terlambat: Boolean(rawStatus && String(rawStatus).toLowerCase().includes("terlambat")),
      };
    });

    const biodataList = students.map((s: any) => ({
      id: String(s.id),
      nama_lengkap: s.nama_lengkap || "Siswa",
      nisn: s.nisn || "-",
      nis: s.nis || "-",
      jenis_kelamin: s.jenis_kelamin || "-",
      tempat_lahir: s.tempat_lahir || "-",
      tanggal_lahir: s.tanggal_lahir || "-",
      no_wa: s.no_wa || "-",
      jurusan: s.jurusan || "-",
      tahun_ajaran: s.tahun_ajaran || "-",
      foto_url: s.foto_url || null,
      poin: Number(s.poin || 0),
      streak: Number(s.streak || 0),
    }));

    // CBT / Ujian & Sesi Ujian siswa pada kelas ini
    const { data: ujianRows } = await adminDb
      .from("ujian")
      .select("id, judul, mapel, tipe, durasi_menit, kkm, status, dibuat_pada")
      .order("dibuat_pada", { ascending: false });

    let sesiUjianRows: any[] = [];
    if (studentIds.length > 0) {
      const { data: suData } = await adminDb
        .from("sesi_ujian")
        .select("id, siswa_id, ujian_id, status, nilai_akhir, dikumpulkan_pada")
        .in("siswa_id", studentIds);
      if (suData) sesiUjianRows = suData;
    }

    const studentNameMap = new Map<string, { nama: string; nisn: string }>();
    students.forEach((s: any) => {
      studentNameMap.set(String(s.id), {
        nama: s.nama_lengkap || "Siswa",
        nisn: s.nisn || "-",
      });
    });

    const cbtExams = (ujianRows || []).map((u: any) => {
      const sessionsForExam = sesiUjianRows
        .filter((su) => String(su.ujian_id) === String(u.id))
        .map((su) => {
          const stInfo = studentNameMap.get(String(su.siswa_id));
          return {
            id: String(su.id),
            siswa_id: String(su.siswa_id),
            nama_siswa: stInfo?.nama || "Siswa",
            nisn: stInfo?.nisn || "-",
            status: su.status || "belum_mulai",
            nilai_akhir: su.nilai_akhir !== null ? Number(su.nilai_akhir) : null,
            dikumpulkan_pada: su.dikumpulkan_pada || null,
          };
        });

      const selesaiCount = sessionsForExam.filter((s) => s.status === "selesai").length;
      return {
        id: String(u.id),
        judul: u.judul || "Ujian CBT",
        mapel: u.mapel || "Matematika",
        tipe: u.tipe || "ujian",
        durasi_menit: Number(u.durasi_menit || 60),
        kkm: Number(u.kkm || 75),
        status: u.status || "draf",
        total_peserta_kelas: students.length,
        total_selesai: selesaiCount,
        sessions: sessionsForExam,
      };
    });

    return NextResponse.json({
      success: true,
      tanggal: todayWIB,
      kelas: {
        id: String(kelasRow.id),
        nama_kelas: String(kelasRow.nama_kelas),
        total_siswa: students.length,
      },
      presensi: presensiList,
      biodata: biodataList,
      cbt: {
        exams: cbtExams,
        total_sesi: sesiUjianRows.length,
      },
    });
  } catch (err: any) {
    console.error("[ADMIN KELAS DETAIL ERROR]", err);
    return NextResponse.json({ error: err.message || "Server error" }, { status: 500 });
  }
}
