import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireApiAuth, STAFF_ROLES } from "@/lib/auth/server-guard";
import {
  getAllSubBabProgressForStudent,
  resetSubBabQuizRecord,
} from "@/lib/subbab-quiz-store";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(STAFF_ROLES);
    if (auth.response) return auth.response;

    const { searchParams } = new URL(req.url);
    const siswaId = searchParams.get("siswaId");
    if (!siswaId) {
      return NextResponse.json(
        { error: "siswaId wajib disertakan" },
        { status: 400 }
      );
    }

    const adminDb = createAdminClient();

    // 1. Progres sub-bab (tema) dari database `progres_materi`
    const subBabMap = new Map<
      string,
      {
        materiId: string;
        materiJudul: string;
        subBabUrutan: number;
        babId: string;
        babJudul: string;
        babUrutan: number;
        completedAt: string | null;
        markedManually: boolean;
      }
    >();

    if (UUID_RE.test(siswaId)) {
      const { data: pmRows } = await adminDb
        .from("progres_materi")
        .select(
          `
          id,
          materi_id,
          selesai,
          terakhir_dibaca,
          materi:materi_id (
            id,
            judul,
            urutan,
            bab_id,
            bab:bab_id (
              id,
              judul,
              urutan
            )
          )
        `
        )
        .eq("siswa_id", siswaId)
        .eq("selesai", true);

      (pmRows || []).forEach((row: any) => {
        const mat = Array.isArray(row.materi) ? row.materi[0] : row.materi;
        const bab = Array.isArray(mat?.bab) ? mat.bab[0] : mat?.bab;
        const babId = String(mat?.bab_id || bab?.id || "");
        const materiId = String(row.materi_id);
        if (!babId) return;

        subBabMap.set(`${babId}:${materiId}`, {
          materiId,
          materiJudul: mat?.judul || "Sub-Bab Materi",
          subBabUrutan: Number(mat?.urutan || 1),
          babId,
          babJudul: bab?.judul || "Bab Pembelajaran",
          babUrutan: Number(bab?.urutan || 1),
          completedAt: row.terakhir_dibaca || null,
          markedManually: false,
        });
      });
    }

    // 2. Gabungkan dengan store jawaban kuis per sub-bab (untuk virtual ID & detail mode)
    const storeEntries = getAllSubBabProgressForStudent(siswaId);
    const missingBabIds = Array.from(
      new Set(
        storeEntries
          .map((e) => e.babId)
          .filter((bId) => UUID_RE.test(bId))
      )
    );

    const babInfoMap = new Map<string, { judul: string; urutan: number }>();
    if (missingBabIds.length > 0) {
      const { data: babRows } = await adminDb
        .from("bab")
        .select("id, judul, urutan")
        .in("id", missingBabIds);
      (babRows || []).forEach((b: any) => {
        babInfoMap.set(b.id, { judul: b.judul, urutan: Number(b.urutan || 1) });
      });
    }

    storeEntries.forEach(({ babId, subBabId, record }) => {
      const key = `${babId}:${subBabId}`;
      const existing = subBabMap.get(key);
      if (existing) {
        existing.markedManually = Boolean(record.markedManually);
        if (!existing.completedAt) existing.completedAt = record.completedAt;
      } else {
        const babInfo = babInfoMap.get(babId);
        const generatedUrutanMatch = subBabId.match(/-(\d+)$/);
        const subUrutan = generatedUrutanMatch ? Number(generatedUrutanMatch[1]) : 1;
        subBabMap.set(key, {
          materiId: subBabId,
          materiJudul: `Tema / Sub-Bab ${subUrutan}`,
          subBabUrutan: subUrutan,
          babId,
          babJudul: babInfo?.judul || `Bab (${babId.slice(0, 8)})`,
          babUrutan: babInfo?.urutan || 1,
          completedAt: record.completedAt,
          markedManually: Boolean(record.markedManually),
        });
      }
    });

    const subBabProgress = Array.from(subBabMap.values()).sort(
      (a, b) => a.babUrutan - b.babUrutan || a.subBabUrutan - b.subBabUrutan
    );

    // 3. Sesi kuis/ulangan bab yang sudah selesai (`sesi`)
    let babQuizSessions: Array<{
      sesiId: string;
      babId: string;
      babJudul: string;
      skorAkhir: number | null;
      selesaiPada: string | null;
      tipeSesi: string;
    }> = [];

    if (UUID_RE.test(siswaId)) {
      const { data: sesiRows } = await adminDb
        .from("sesi")
        .select(
          `
          id,
          bab_id,
          tipe_sesi,
          status_sesi,
          skor_akhir,
          selesai_pada,
          bab:bab_id (
            id,
            judul,
            urutan
          )
        `
        )
        .eq("siswa_id", siswaId)
        .eq("status_sesi", "selesai")
        .order("selesai_pada", { ascending: false });

      babQuizSessions = (sesiRows || [])
        .filter((s: any) => Boolean(s.bab_id))
        .map((s: any) => {
          const bab = Array.isArray(s.bab) ? s.bab[0] : s.bab;
          return {
            sesiId: s.id,
            babId: s.bab_id,
            babJudul: bab?.judul || "Kuis Bab",
            skorAkhir:
              s.skor_akhir !== null && s.skor_akhir !== undefined
                ? Number(s.skor_akhir)
                : null,
            selesaiPada: s.selesai_pada || null,
            tipeSesi: s.tipe_sesi || "kuis",
          };
        });
    }

    return NextResponse.json({
      success: true,
      subBabProgress,
      babQuizSessions,
    });
  } catch (err: any) {
    console.error("[GET /api/guru/kuis/reset]", err);
    return NextResponse.json(
      { error: err?.message || "Gagal memuat progres kuis siswa" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth(STAFF_ROLES);
    if (auth.response) return auth.response;

    const body = await req.json().catch(() => ({}));
    const { siswaId, scope, babId, materiId, sesiId } = body as {
      siswaId?: string;
      scope?: "subbab" | "bab_subbabs" | "bab_quiz" | "all_bab";
      babId?: string;
      materiId?: string;
      sesiId?: string;
    };

    if (!siswaId || !scope) {
      return NextResponse.json(
        { error: "siswaId dan scope wajib disertakan" },
        { status: 400 }
      );
    }

    const adminDb = createAdminClient();
    const isStudentUuid = UUID_RE.test(siswaId);

    // Helper: reset progres sub-bab (tema) di DB + store lokal
    const resetSubBabs = async (targetBabId?: string, targetMateriId?: string) => {
      if (isStudentUuid) {
        if (targetMateriId && UUID_RE.test(targetMateriId)) {
          await adminDb
            .from("progres_materi")
            .delete()
            .eq("siswa_id", siswaId)
            .eq("materi_id", targetMateriId);
        } else if (targetBabId && UUID_RE.test(targetBabId)) {
          const { data: matRows } = await adminDb
            .from("materi")
            .select("id")
            .eq("bab_id", targetBabId);
          const matIds = (matRows || []).map((m: any) => m.id);
          if (matIds.length > 0) {
            await adminDb
              .from("progres_materi")
              .delete()
              .eq("siswa_id", siswaId)
              .in("materi_id", matIds);
          }
        }
      }
      resetSubBabQuizRecord(siswaId, targetBabId, targetMateriId);
    };

    // Helper: reset sesi ulangan/kuis bab di DB (`jawaban` + `sesi`)
    const resetBabQuiz = async (targetBabId?: string, targetSesiId?: string) => {
      if (!isStudentUuid) return;

      let sesiIdsToDelete: string[] = [];
      if (targetSesiId && UUID_RE.test(targetSesiId)) {
        sesiIdsToDelete = [targetSesiId];
      } else if (targetBabId && UUID_RE.test(targetBabId)) {
        const { data: sesiRows } = await adminDb
          .from("sesi")
          .select("id")
          .eq("siswa_id", siswaId)
          .eq("bab_id", targetBabId);
        sesiIdsToDelete = (sesiRows || []).map((s: any) => s.id);
      }

      if (sesiIdsToDelete.length > 0) {
        await adminDb
          .from("jawaban")
          .delete()
          .in("sesi_id", sesiIdsToDelete);
        await adminDb
          .from("sesi")
          .delete()
          .in("id", sesiIdsToDelete);
      }
    };

    let actionDesc = "";
    if (scope === "subbab") {
      if (!materiId) {
        return NextResponse.json(
          { error: "materiId wajib diisi untuk reset sub-bab" },
          { status: 400 }
        );
      }
      await resetSubBabs(babId, materiId);
      actionDesc = "Akses kuis sub-bab (tema) berhasil dibuka ulang.";
    } else if (scope === "bab_subbabs") {
      if (!babId) {
        return NextResponse.json(
          { error: "babId wajib diisi untuk reset sub-bab dalam bab" },
          { status: 400 }
        );
      }
      await resetSubBabs(babId);
      actionDesc = "Seluruh kuis tema (sub-bab) di bab ini berhasil di-reset.";
    } else if (scope === "bab_quiz") {
      if (!babId && !sesiId) {
        return NextResponse.json(
          { error: "babId atau sesiId wajib diisi untuk reset ulangan bab" },
          { status: 400 }
        );
      }
      await resetBabQuiz(babId, sesiId);
      actionDesc = "Akses Ulangan Bab berhasil di-reset. Siswa dapat mengulang kembali.";
    } else if (scope === "all_bab") {
      if (!babId) {
        return NextResponse.json(
          { error: "babId wajib diisi" },
          { status: 400 }
        );
      }
      await resetSubBabs(babId);
      await resetBabQuiz(babId, sesiId);
      actionDesc = "Seluruh progres tema dan ulangan bab siswa berhasil di-reset.";
    } else {
      return NextResponse.json(
        { error: "scope tidak valid" },
        { status: 400 }
      );
    }

    // Catat audit log
    try {
      await adminDb.from("audit_log").insert({
        actor_id: auth.user.id,
        role: auth.profil.peran,
        aksi: "QUIZ_RESET_BY_TEACHER",
        target_resource: `siswa:${siswaId}:bab:${babId || "-"}`,
        detail: { siswaId, scope, babId, materiId, sesiId },
      });
    } catch {}

    return NextResponse.json({
      success: true,
      message: actionDesc,
    });
  } catch (err: any) {
    console.error("[POST /api/guru/kuis/reset]", err);
    return NextResponse.json(
      { error: err?.message || "Gagal mereset akses kuis siswa" },
      { status: 500 }
    );
  }
}
