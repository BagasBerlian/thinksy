import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/server-guard";
import { isClassDeleted } from "@/lib/shared-classes";
import {
  enrollStudentInClass,
  removeStudentEnrollment,
} from "@/lib/student-enrollments";
import {
  enrollStudentInMapelDb,
  findMapelByCodeExactFromDb,
  getStudentJoinedClassesFromDb,
  mapelRecordToStudentSnapshot,
  removeStudentEnrollmentByClassDb,
} from "@/lib/guru-mapel-db";
import { cancelUnenrollRequest } from "@/lib/unenroll-requests";

export async function GET() {
  try {
    const auth = await requireApiAuth();
    if (auth.response) return auth.response;

    const classes = await getStudentJoinedClassesFromDb(auth.user.id);
    return NextResponse.json({
      success: true,
      classes,
    });
  } catch (err: any) {
    console.error("[GABUNG KELAS GET ERROR]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat daftar mapel." },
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
        { success: false, error: "Kode mapel wajib diisi." },
        { status: 400 }
      );
    }

    const cleanCode = kodeKelas.trim().toLowerCase();

    if (!/^[a-z0-9_-]{3,24}$/i.test(cleanCode)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Format kode mapel tidak valid. Gunakan 5-8 huruf atau angka tanpa spasi.",
        },
        { status: 400 }
      );
    }

    // Cari strictly di database Supabase (`kelas_aktif_mapel` JOIN `profil` guru pembuat)
    const dbMapel = await findMapelByCodeExactFromDb(cleanCode);
    if (!dbMapel) {
      if (isClassDeleted(cleanCode)) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Mapel dengan kode tersebut telah dihapus secara permanen oleh guru pengampu.",
          },
          { status: 404 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error:
            "Kode mapel tidak ditemukan atau sudah tidak aktif. Minta kode mapel yang benar kepada guru Anda.",
        },
        { status: 404 }
      );
    }

    if (dbMapel.isArchived) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Mapel ini sedang diarsipkan oleh guru pengampu dan tidak menerima pendaftaran siswa baru.",
        },
        { status: 400 }
      );
    }

    await enrollStudentInMapelDb(auth.user.id, dbMapel.dbId);
    try {
      enrollStudentInClass(auth.user.id, dbMapel);
    } catch {}

    try {
      cancelUnenrollRequest(auth.user.id, dbMapel.id);
    } catch {}

    const joinedClass = mapelRecordToStudentSnapshot(dbMapel);

    return NextResponse.json({
      success: true,
      message: `Berhasil bergabung ke mapel ${joinedClass.nama_kelas} (${joinedClass.nama_guru})!`,
      class: joinedClass,
    });
  } catch (err: any) {
    console.error("[GABUNG KELAS ERROR]", err);
    return NextResponse.json(
      {
        success: false,
        error: "Terjadi kesalahan saat memproses kode mapel. Silakan coba lagi.",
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
    await removeStudentEnrollmentByClassDb(auth.user.id, classId);

    return NextResponse.json({
      success: true,
      message: "Berhasil keluar dari mapel.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal keluar dari mapel." },
      { status: 500 }
    );
  }
}
