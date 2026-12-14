import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/server-guard";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  findSharedClassByCodeExact,
  isClassArchived,
  isClassDeleted,
} from "@/lib/shared-classes";
import {
  enrollStudentInClass,
  getStudentJoinedClasses,
  removeStudentEnrollment,
} from "@/lib/student-enrollments";
import { cancelUnenrollRequest } from "@/lib/unenroll-requests";

export async function GET() {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;

    const classes = getStudentJoinedClasses(auth.user.id);
    return NextResponse.json({
      success: true,
      classes,
    });
  } catch (err: any) {
    console.error("[GABUNG KELAS GET ERROR]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat daftar kelas." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;

    const body = await req.json().catch(() => ({}));
    const { kodeKelas } = body;

    if (!kodeKelas || typeof kodeKelas !== "string" || !kodeKelas.trim()) {
      return NextResponse.json(
        { success: false, error: "Kode kelas wajib diisi." },
        { status: 400 }
      );
    }

    const cleanCode = kodeKelas.trim().toLowerCase();

    if (!/^[a-z0-9_-]{3,24}$/i.test(cleanCode)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Format kode kelas tidak valid. Gunakan 5-8 huruf atau angka tanpa spasi.",
        },
        { status: 400 }
      );
    }

    // Pastikan kelas belum dihapus atau diarsipkan oleh guru
    if (isClassDeleted(cleanCode)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Kelas dengan kode tersebut telah dihapus secara permanen oleh guru pengampu.",
        },
        { status: 404 }
      );
    }
    if (isClassArchived(cleanCode)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Kelas ini sedang diarsipkan oleh guru pengampu dan tidak menerima pendaftaran siswa baru.",
        },
        { status: 400 }
      );
    }

    // Pencarian strict hanya berdasarkan kode kelas persis dari registry kelas guru
    const sharedClass = findSharedClassByCodeExact(cleanCode);

    if (!sharedClass) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Kode kelas tidak ditemukan atau sudah tidak aktif. Minta kode kelas yang benar kepada guru Anda.",
        },
        { status: 404 }
      );
    }

    // Simpan keanggotaan siswa secara persisten berdasarkan user.id
    const enrollment = enrollStudentInClass(auth.user.id, sharedClass);

    // Bersihkan pending unenroll lama untuk kelas ini jika siswa gabung ulang
    try {
      cancelUnenrollRequest(auth.user.id, sharedClass.id);
    } catch {}

    const joinedClass = enrollment.snapshot!;

    return NextResponse.json({
      success: true,
      message: `Berhasil bergabung ke kelas ${joinedClass.nama_kelas}!`,
      class: joinedClass,
    });
  } catch (err: any) {
    console.error("[GABUNG KELAS ERROR]", err);
    return NextResponse.json(
      {
        success: false,
        error: "Terjadi kesalahan saat memproses kode kelas. Silakan coba lagi.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;

    const url = new URL(req.url);
    const classId = url.searchParams.get("classId");

    if (!classId) {
      return NextResponse.json(
        { success: false, error: "classId wajib disertakan." },
        { status: 400 }
      );
    }

    removeStudentEnrollment(auth.user.id, classId);

    try {
      const adminDb = createAdminClient();
      await adminDb
        .from("anggota_kelas")
        .delete()
        .eq("siswa_id", auth.user.id)
        .eq("kelas_id", classId);
    } catch {}

    return NextResponse.json({
      success: true,
      message: "Berhasil keluar dari kelas.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal keluar dari kelas." },
      { status: 500 }
    );
  }
}
