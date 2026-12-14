import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import {
  getSubBabQuizMapForStudent,
  saveSubBabQuizRecord,
} from "@/lib/subbab-quiz-store";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ progress: [], quizAnswers: {} });
    }

    const adminDb = createAdminClient();
    const { searchParams } = new URL(req.url);
    const babId = searchParams.get("babId") || "";

    let query = adminDb
      .from("progres_materi")
      .select("id, materi_id, selesai, terakhir_dibaca")
      .eq("siswa_id", user.id)
      .eq("selesai", true);

    if (babId && UUID_RE.test(babId)) {
      const { data: babMateri } = await adminDb
        .from("materi")
        .select("id")
        .eq("bab_id", babId);

      if (babMateri && babMateri.length > 0) {
        const ids = babMateri.map((m) => m.id);
        query = query.in("materi_id", ids);
      } else {
        query = query.in("materi_id", ["00000000-0000-0000-0000-000000000000"]);
      }
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const storeAnswers = babId ? getSubBabQuizMapForStudent(user.id, babId) : {};
    const seenIds = new Set<string>();
    const progress: Array<{
      id: string;
      materi_id: string;
      status: string;
      selesai: boolean;
      terakhir_dibaca: string | null;
    }> = [];

    (data || []).forEach((row) => {
      const mId = String(row.materi_id);
      seenIds.add(mId);
      progress.push({
        id: row.id,
        materi_id: mId,
        status: "selesai",
        selesai: true,
        terakhir_dibaca: row.terakhir_dibaca,
      });
    });

    // Sertakan progres sub-bab virtual/non-UUID dari store jika ada
    Object.entries(storeAnswers).forEach(([subBabId, rec]) => {
      if (!seenIds.has(subBabId) && !UUID_RE.test(subBabId)) {
        seenIds.add(subBabId);
        progress.push({
          id: `store-${subBabId}`,
          materi_id: subBabId,
          status: "selesai",
          selesai: true,
          terakhir_dibaca: rec.completedAt,
        });
      }
    });

    // Pastikan quizAnswers hanya menyertakan sub-bab yang masih berstatus selesai (ter-reset jika DB dihapus guru)
    const filteredQuizAnswers: Record<string, (typeof storeAnswers)[string]> = {};
    Object.entries(storeAnswers).forEach(([subBabId, rec]) => {
      if (seenIds.has(subBabId) || !UUID_RE.test(subBabId)) {
        filteredQuizAnswers[subBabId] = rec;
      }
    });

    return NextResponse.json({
      progress,
      quizAnswers: filteredQuizAnswers,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const adminDb = createAdminClient();
    const body = await req.json();
    const {
      babId,
      materiId,
      status = "selesai",
      selectedIdx = null,
      markedManually = false,
    } = body as {
      babId?: string;
      materiId?: string;
      status?: string;
      selectedIdx?: number | null;
      markedManually?: boolean;
    };

    if (!materiId) {
      return NextResponse.json(
        { error: "materiId is required" },
        { status: 400 }
      );
    }

    const strMateriId = String(materiId);
    const isSelesai = status === "selesai";

    let resolvedBabId = babId ? String(babId) : "";
    if (!resolvedBabId && UUID_RE.test(strMateriId)) {
      const { data: matRow } = await adminDb
        .from("materi")
        .select("bab_id")
        .eq("id", strMateriId)
        .maybeSingle();
      if (matRow?.bab_id) resolvedBabId = String(matRow.bab_id);
    }

    const existingStore = resolvedBabId
      ? getSubBabQuizMapForStudent(user.id, resolvedBabId)[strMateriId]
      : undefined;

    // Virtual / non-UUID sub-bab
    if (!UUID_RE.test(strMateriId)) {
      if (existingStore) {
        return NextResponse.json({
          success: true,
          isFirstTime: false,
          alreadyCompleted: true,
          message: "Sub-bab sudah selesai dan terkunci.",
        });
      }

      if (resolvedBabId && isSelesai) {
        saveSubBabQuizRecord(user.id, resolvedBabId, strMateriId, {
          selectedIdx: typeof selectedIdx === "number" ? selectedIdx : null,
          isCorrect: true,
          markedManually: Boolean(markedManually),
          completedAt: new Date().toISOString(),
        });
      }

      return NextResponse.json({
        success: true,
        isFirstTime: true,
        message: "Progres materi kustom tercatat",
      });
    }

    // Real UUID materi in DB
    const { data: existing } = await adminDb
      .from("progres_materi")
      .select("id, selesai")
      .eq("siswa_id", user.id)
      .eq("materi_id", strMateriId)
      .maybeSingle();

    if (existing?.selesai) {
      return NextResponse.json({
        success: true,
        isFirstTime: false,
        alreadyCompleted: true,
        message: "Sub-bab sudah selesai dan terkunci.",
      });
    }

    const isFirstTime = !existing;

    if (existing) {
      await adminDb
        .from("progres_materi")
        .update({
          selesai: isSelesai,
          terakhir_dibaca: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      const { error: insertErr } = await adminDb
        .from("progres_materi")
        .insert({
          siswa_id: user.id,
          materi_id: strMateriId,
          selesai: isSelesai,
          terakhir_dibaca: new Date().toISOString(),
        });

      if (insertErr) {
        if (resolvedBabId && isSelesai) {
          saveSubBabQuizRecord(user.id, resolvedBabId, strMateriId, {
            selectedIdx: typeof selectedIdx === "number" ? selectedIdx : null,
            isCorrect: true,
            markedManually: Boolean(markedManually),
            completedAt: new Date().toISOString(),
          });
        }
        return NextResponse.json({
          success: true,
          isFirstTime: true,
          message: "Progres materi tercatat",
        });
      }

      // Reward student with 5 points for first-time completion
      const { data: profil } = await adminDb
        .from("profil")
        .select("poin")
        .eq("id", user.id)
        .single();

      if (profil) {
        await adminDb
          .from("profil")
          .update({ poin: (profil.poin || 0) + 5 })
          .eq("id", user.id);
      }
    }

    if (resolvedBabId && isSelesai) {
      saveSubBabQuizRecord(user.id, resolvedBabId, strMateriId, {
        selectedIdx: typeof selectedIdx === "number" ? selectedIdx : null,
        isCorrect: true,
        markedManually: Boolean(markedManually),
        completedAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      success: true,
      isFirstTime,
      message: isFirstTime
        ? "Sub-bab materi selesai dipelajari! (+5 Poin)"
        : "Progres diperbarui",
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
