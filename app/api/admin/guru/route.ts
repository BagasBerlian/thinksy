import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ROLES, requireApiAuth } from "@/lib/auth/server-guard";
import {
  readTeacherAssignmentsMap,
  setTeacherAssignedKelasNames,
} from "@/lib/teacher-kelas";

export async function GET() {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const adminDb = createAdminClient();

    const [{ data: teachers, error }, { data: kelasRows }] = await Promise.all([
      adminDb
        .from("profil")
        .select(`
          id,
          nama_lengkap,
          nisn,
          nis,
          no_wa,
          jenis_kelamin,
          foto_url,
          dibuat_pada,
          sekolah:sekolah_id (
            id,
            nama
          )
        `)
        .eq("peran", "guru")
        .order("nama_lengkap", { ascending: true }),
      adminDb
        .from("kelas")
        .select("id, nama_kelas, wali_kelas_id")
        .order("nama_kelas", { ascending: true }),
    ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const assignmentsMap = readTeacherAssignmentsMap();
    const kelasList = (kelasRows || []).map((k: any) => ({
      id: String(k.id),
      nama_kelas: String(k.nama_kelas),
      wali_kelas_id: k.wali_kelas_id ? String(k.wali_kelas_id) : null,
    }));

    const formattedTeachers = (teachers || []).map((t: any) => {
      const sekolahObj = Array.isArray(t.sekolah) ? t.sekolah[0] : t.sekolah;
      const explicit = new Set(
        (assignmentsMap[t.id] || []).map((v) => String(v).trim().toLowerCase())
      );

      const assignedKelas = kelasList
        .filter((k) => {
          if (k.wali_kelas_id && k.wali_kelas_id === t.id) return true;
          return (
            explicit.has(k.id.toLowerCase()) ||
            explicit.has(k.nama_kelas.toLowerCase())
          );
        })
        .map((k) => k.nama_kelas);

      return {
        id: String(t.id),
        nama_lengkap: t.nama_lengkap || "Guru",
        nip_nisn: t.nisn || t.nis || "-",
        no_wa: t.no_wa || "-",
        jenis_kelamin: t.jenis_kelamin || "-",
        foto_url: t.foto_url || null,
        sekolah_nama: sekolahObj?.nama || "SMK Muhammadiyah 1",
        assigned_kelas: assignedKelas,
        dibuat_pada: t.dibuat_pada,
      };
    });

    return NextResponse.json({
      success: true,
      teachers: formattedTeachers,
      availableKelas: kelasList.map((k) => ({
        id: k.id,
        nama_kelas: k.nama_kelas,
      })),
    });
  } catch (err: any) {
    console.error("[ADMIN GURU GET ERROR]", err);
    return NextResponse.json({ error: err.message || "Server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const body = await req.json().catch(() => ({}));
    const teacherId = String(body.teacherId || "").trim();
    const kelasNames: string[] = Array.isArray(body.kelasNames)
      ? body.kelasNames.map(String)
      : [];

    if (!teacherId) {
      return NextResponse.json({ error: "teacherId wajib disertakan." }, { status: 400 });
    }

    const adminDb = createAdminClient();
    const { data: teacher } = await adminDb
      .from("profil")
      .select("id, nama_lengkap, peran")
      .eq("id", teacherId)
      .eq("peran", "guru")
      .maybeSingle();

    if (!teacher) {
      return NextResponse.json({ error: "Akun guru tidak ditemukan." }, { status: 404 });
    }

    const updated = setTeacherAssignedKelasNames(teacherId, kelasNames);

    return NextResponse.json({
      success: true,
      teacherId,
      assigned_kelas: updated,
      message: `Kelas pengampuan untuk ${teacher.nama_lengkap} berhasil diperbarui.`,
    });
  } catch (err: any) {
    console.error("[ADMIN GURU POST ERROR]", err);
    return NextResponse.json({ error: err.message || "Server error" }, { status: 500 });
  }
}
