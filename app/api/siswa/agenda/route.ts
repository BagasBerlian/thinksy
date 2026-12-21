import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/server-guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStudentJoinedClasses } from "@/lib/student-enrollments";
import {
  filterAgendasExcludingInactiveClasses,
  filterAgendasForStudent,
  mergeDbAndStoredAgendas,
} from "@/lib/academic-agendas";
import { isClassIdentifierHidden } from "@/lib/mapel-lifecycle";

/**
 * Endpoint read-only khusus siswa untuk membaca Agenda Akademik yang ditargetkan
 * ke semua siswa, ke kelas yang diikuti siswa ini, atau khusus ke ID siswa ini.
 */
export async function GET() {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;

    const adminSupabase = createAdminClient();
    const { data: dbAgendas, error } = await adminSupabase
      .from("agenda_akademik")
      .select("*")
      .order("tanggal", { ascending: true });

    if (error) {
      console.warn("[GET_SISWA_AGENDA_DB_WARNING]", error.message);
    }

    const merged = mergeDbAndStoredAgendas(dbAgendas || []);
    const enrolledClasses = getStudentJoinedClasses(auth.user.id);

    // Ambil jurusan siswa (TKR, TSM, DPIB, RPL, ANIMASI, PBS) dari anggota_kelas -> kelas
    let studentKelasInfo: { id?: string | null; nama_kelas?: string | null } | null = null;
    try {
      const { data: memberKelas } = await adminSupabase
        .from("anggota_kelas")
        .select("kelas ( id, nama_kelas )")
        .eq("siswa_id", auth.user.id)
        .maybeSingle();
      const k = Array.isArray(memberKelas?.kelas)
        ? memberKelas.kelas[0]
        : memberKelas?.kelas;
      if (k) {
        studentKelasInfo = {
          id: (k as any).id || null,
          nama_kelas: (k as any).nama_kelas || null,
        };
      }
    } catch {}

    const visibleAgendas = filterAgendasExcludingInactiveClasses(
      filterAgendasForStudent(
        merged,
        auth.user.id,
        enrolledClasses,
        studentKelasInfo
      ),
      isClassIdentifierHidden
    );

    return NextResponse.json({
      success: true,
      agendas: visibleAgendas,
    });
  } catch (err: any) {
    console.error("[GET_SISWA_AGENDA_ERROR]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat agenda akademik." },
      { status: 500 }
    );
  }
}
