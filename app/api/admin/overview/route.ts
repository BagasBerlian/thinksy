import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, requireApiAuth } from "@/lib/auth/server-guard";
import { getWIBDateString } from "@/lib/streak";

function classifyAttendance(rawStatus?: string | null): "hadir" | "izin" | "sakit" | "alpha" {
  const s = (rawStatus || "").trim().toLowerCase();
  if (s.includes("izin")) return "izin";
  if (s.includes("sakit")) return "sakit";
  if (s.includes("alpa") || s.includes("alpha") || s.includes("tidak hadir")) return "alpha";
  return "hadir";
}

export async function GET() {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const adminDb = createAdminClient();
    const todayWIB = getWIBDateString();

    const [guruRes, siswaRes, kelasRes, anggotaRes, presensiRes, ujianRes] =
      await Promise.all([
        adminDb
          .from("profil")
          .select("id", { count: "exact", head: true })
          .eq("peran", "guru"),
        adminDb
          .from("profil")
          .select("id")
          .eq("peran", "siswa"),
        adminDb
          .from("kelas")
          .select("id, nama_kelas")
          .order("nama_kelas", { ascending: true }),
        adminDb.from("anggota_kelas").select("kelas_id, siswa_id"),
        adminDb
          .from("presensi")
          .select("siswa_id, status")
          .eq("tanggal", todayWIB),
        adminDb.from("ujian").select("id, status"),
      ]);

    const studentIds = new Set((siswaRes.data || []).map((s: any) => String(s.id)));
    const presensiByStudent = new Map<string, "hadir" | "izin" | "sakit" | "alpha">();

    let hadir = 0;
    let izin = 0;
    let sakit = 0;
    let alpha = 0;

    (presensiRes.data || []).forEach((p: any) => {
      const sId = String(p.siswa_id);
      if (!studentIds.has(sId)) return;
      const cat = classifyAttendance(p.status);
      presensiByStudent.set(sId, cat);
      if (cat === "hadir") hadir++;
      else if (cat === "izin") izin++;
      else if (cat === "sakit") sakit++;
      else alpha++;
    });

    const totalSiswa = studentIds.size;
    const belumAbsen = Math.max(0, totalSiswa - presensiByStudent.size);

    const studentsInKelas = new Map<string, Set<string>>();
    (anggotaRes.data || []).forEach((row: any) => {
      const sId = String(row.siswa_id);
      const kId = String(row.kelas_id);
      if (!studentIds.has(sId)) return;
      const set = studentsInKelas.get(kId) || new Set<string>();
      set.add(sId);
      studentsInKelas.set(kId, set);
    });

    const kelasSummary = (kelasRes.data || []).map((k: any) => {
      const members = Array.from(studentsInKelas.get(String(k.id)) || []);
      const hadirCount = members.filter((id) => presensiByStudent.get(id) === "hadir").length;
      return {
        id: String(k.id),
        nama_kelas: String(k.nama_kelas),
        totalSiswa: members.length,
        hadirHariIni: hadirCount,
      };
    });

    const ujianList = ujianRes.data || [];
    const activeUjianCount = ujianList.filter((u: any) => u.status === "aktif").length;

    return NextResponse.json({
      success: true,
      tanggal: todayWIB,
      stats: {
        totalGuru: guruRes.count || 0,
        totalKelas: (kelasRes.data || []).length,
        totalSiswa,
        totalUjian: ujianList.length,
        activeUjianCount,
        presensiHariIni: {
          hadir,
          izin,
          sakit,
          alpha,
          belumAbsen,
        },
      },
      kelasSummary,
    });
  } catch (err: any) {
    console.error("[ADMIN OVERVIEW ERROR]", err);
    return NextResponse.json({ error: err.message || "Server error" }, { status: 500 });
  }
}
