import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, requireApiAuth } from "@/lib/auth/server-guard";

export async function GET() {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const adminDb = createAdminClient();

    const [{ data: kelasRows, error }, { data: anggotaRows }] = await Promise.all([
      adminDb
        .from("kelas")
        .select("id, nama_kelas, sekolah_id, wali_kelas_id")
        .order("nama_kelas", { ascending: true }),
      adminDb
        .from("anggota_kelas")
        .select("kelas_id, profil:siswa_id ( id, peran )"),
    ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const countMap = new Map<string, number>();
    (anggotaRows || []).forEach((row: any) => {
      const p = Array.isArray(row.profil) ? row.profil[0] : row.profil;
      if (p && p.peran === "siswa") {
        const kId = String(row.kelas_id);
        countMap.set(kId, (countMap.get(kId) || 0) + 1);
      }
    });

    const classes = (kelasRows || []).map((k: any) => ({
      id: String(k.id),
      nama_kelas: String(k.nama_kelas),
      total_siswa: countMap.get(String(k.id)) || 0,
    }));

    return NextResponse.json({ success: true, classes });
  } catch (err: any) {
    console.error("[ADMIN KELAS LIST ERROR]", err);
    return NextResponse.json({ error: err.message || "Server error" }, { status: 500 });
  }
}
