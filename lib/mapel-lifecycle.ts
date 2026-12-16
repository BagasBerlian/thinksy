import fs from "fs";
import path from "path";
import { getDbPool } from "@/lib/db";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getAllSharedClasses,
  getArchivedClassIds,
  getArchivedClassRecords,
  getDeletedClassIds,
  getDeletedClassRecords,
} from "@/lib/shared-classes";
import { removeClassFromAllStudents } from "@/lib/student-enrollments";
import { purgeAnnouncementsByClass } from "@/lib/announcement-store";
import { removeClassTargetsFromStoredAgendas } from "@/lib/academic-agendas";
import { purgeBabIdsFromSubBabStore } from "@/lib/subbab-quiz-store";
import { deleteExamPackagesBulk } from "@/lib/exam-questions-store";

export interface MapelLifecycleClassMeta {
  id?: string;
  name?: string;
  mapel?: string;
  subjectCode?: string;
  kode_kelas?: string;
}

export interface PurgeMapelSummary {
  purgedDbForMapel: boolean;
  mapelName: string | null;
  deletedSesiCount: number;
  deletedProgresMateriCount: number;
  deletedSubBabCount: number;
  deletedUjianCount: number;
  deletedSesiUjianCount: number;
  deletedAnnouncementsCount: number;
  deletedAgendasCount: number;
}

/**
 * Menormalkan nama mapel agar "Matematika (Kelas 8)" dan "Matematika" atau
 * "IPA (Ilmu Pengetahuan Alam)" dan "IPA" dapat dicocokkan secara konsisten.
 */
export function normalizeMapelName(raw?: string | null): string {
  if (!raw) return "";
  let s = String(raw).trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/\s*\([^)]*\)/g, "").trim();
  if (s === "ilmu pengetahuan alam" || s === "sains") return "ipa";
  if (s === "ilmu pengetahuan sosial") return "ips";
  if (s === "informatika / tik" || s === "tik") return "informatika";
  return s;
}

/**
 * Mengembalikan himpunan mapel aktif vs mapel yang sedang diarsipkan/dihapus (soft-deleted).
 * Sebuah mapel hanya dianggap tersembunyi/non-aktif jika TIDAK ada lagi kelas aktif
 * (non-archived & non-deleted) yang memakai nama mapel tersebut.
 */
export function getMapelVisibilityState(): {
  activeClassIds: Set<string>;
  inactiveClassIds: Set<string>;
  activeMapels: Set<string>;
  hiddenMapels: Set<string>;
} {
  const allClasses = getAllSharedClasses();
  const archivedIdsList = getArchivedClassIds();
  const archivedSet = new Set(archivedIdsList.map((id) => id.toLowerCase().trim()));
  const deletedSet = new Set(getDeletedClassIds().map((id) => id.toLowerCase().trim()));

  const activeClassIds = new Set<string>();
  const activeMapels = new Set<string>();
  const inactiveClassIds = new Set<string>(archivedSet);

  for (const d of deletedSet) {
    inactiveClassIds.add(d);
  }

  for (const c of allClasses) {
    const tokens = [c.id, c.subjectCode, c.kode_kelas]
      .filter(Boolean)
      .map((v) => String(v).toLowerCase().trim());

    const isArch = tokens.some((t) => archivedSet.has(t));
    const normMapel = normalizeMapelName(c.mapel || c.mata_pelajaran || c.nama_kelas || c.name);

    if (isArch) {
      tokens.forEach((t) => inactiveClassIds.add(t));
      if (normMapel) {
        // Kandidat hidden jika tidak ada kelas aktif lain dengan mapel sama
      }
    } else {
      tokens.forEach((t) => activeClassIds.add(t));
      if (normMapel) {
        activeMapels.add(normMapel);
      }
    }
  }

  const hiddenMapels = new Set<string>();

  for (const arch of getArchivedClassRecords()) {
    const candidate = normalizeMapelName(arch.mapel || arch.name);
    if (candidate && !activeMapels.has(candidate)) {
      hiddenMapels.add(candidate);
    }
  }

  for (const del of getDeletedClassRecords()) {
    // Hindari catatan duplikat lama yang hanya berlabel "Test ..." jika bukan nama mapel sebenarnya
    const candidate = normalizeMapelName(del.mapel || del.name);
    if (
      candidate &&
      !candidate.startsWith("test ") &&
      !activeMapels.has(candidate)
    ) {
      hiddenMapels.add(candidate);
    }
  }

  // Juga periksa kelas yang ada di allClasses namun masuk archivedSet
  for (const c of allClasses) {
    const tokens = [c.id, c.subjectCode, c.kode_kelas]
      .filter(Boolean)
      .map((v) => String(v).toLowerCase().trim());
    if (tokens.some((t) => archivedSet.has(t))) {
      const m = normalizeMapelName(c.mapel || c.mata_pelajaran || c.nama_kelas || c.name);
      if (m && !activeMapels.has(m)) {
        hiddenMapels.add(m);
      }
    }
  }

  return {
    activeClassIds,
    inactiveClassIds,
    activeMapels,
    hiddenMapels,
  };
}

export function isMapelHidden(mapelName?: string | null): boolean {
  const norm = normalizeMapelName(mapelName);
  if (!norm) return false;
  const { activeMapels, hiddenMapels } = getMapelVisibilityState();
  if (activeMapels.has(norm)) return false;
  return hiddenMapels.has(norm);
}

export function isClassIdentifierHidden(idOrCodeOrName?: string | null): boolean {
  if (!idOrCodeOrName) return false;
  const clean = String(idOrCodeOrName).toLowerCase().trim();
  const { activeClassIds, inactiveClassIds } = getMapelVisibilityState();
  if (activeClassIds.has(clean)) return false;
  if (inactiveClassIds.has(clean)) return true;
  return isMapelHidden(idOrCodeOrName);
}

function cleanDeletedUjianFile(ujianIds: string[]): void {
  if (ujianIds.length === 0) return;
  try {
    const filePath = path.join(process.cwd(), "data", "deleted_ujian.json");
    if (!fs.existsSync(filePath)) return;
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!Array.isArray(raw)) return;
    const idSet = new Set(ujianIds.map((id) => String(id).trim()));
    const next = raw.filter((id: string) => !idSet.has(String(id).trim()));
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2), "utf8");
  } catch (err) {
    console.warn("[MAPEL LIFECYCLE] Gagal membersihkan deleted_ujian.json:", err);
  }
}

/**
 * Menghapus permanen seluruh data terkait mapel yang dihapus (kecuali tabel `presensi`
 * karena presensi bersifat 1 sekolah, bukan per mapel).
 * Dipanggil ketika guru melakukan Hapus Permanen dari menu Arsip Kelas.
 */
export async function purgeMapelDataPermanently(
  classIdOrCode: string,
  meta?: MapelLifecycleClassMeta | null
): Promise<PurgeMapelSummary> {
  const identifiers = Array.from(
    new Set(
      [
        classIdOrCode,
        meta?.id,
        meta?.subjectCode,
        meta?.kode_kelas,
        meta?.name,
        meta?.mapel,
      ]
        .filter(Boolean)
        .map((v) => String(v).trim())
    )
  );

  // 1. Cabut dari seluruh enrollment siswa, pengumuman, dan agenda target mapel ini
  removeClassFromAllStudents(classIdOrCode);
  if (meta?.subjectCode) removeClassFromAllStudents(meta.subjectCode);

  const deletedAnnouncementsCount = purgeAnnouncementsByClass(identifiers);
  const agendaCleanup = removeClassTargetsFromStoredAgendas(identifiers);

  const rawMapel = meta?.mapel || meta?.name || "";
  const normMapel = normalizeMapelName(rawMapel);

  const summary: PurgeMapelSummary = {
    purgedDbForMapel: false,
    mapelName: normMapel || null,
    deletedSesiCount: 0,
    deletedProgresMateriCount: 0,
    deletedSubBabCount: 0,
    deletedUjianCount: 0,
    deletedSesiUjianCount: 0,
    deletedAnnouncementsCount,
    deletedAgendasCount: agendaCleanup.deletedAgendaIds.length,
  };

  if (!normMapel) {
    return summary;
  }

  // Pastikan tidak ada kelas lain di registry yang masih memakai mapel yang sama
  const remainingClassesWithSameMapel = getAllSharedClasses().filter((c) => {
    const m = normalizeMapelName(c.mapel || c.mata_pelajaran || c.nama_kelas || c.name);
    return m === normMapel;
  });

  if (remainingClassesWithSameMapel.length > 0) {
    return summary;
  }

  summary.purgedDbForMapel = true;

  // 2. Hapus data aktivitas & asesmen terkait mapel di Supabase (TIDAK menyentuh `presensi`)
  let babIds: string[] = [];
  let ujianIds: string[] = [];

  try {
    const pool = getDbPool();

    // 2a. Cari semua bab untuk mapel ini -> hapus sesi, jawaban, percakapan_tutor, progres_materi
    const babRes = await pool.query<{ id: string; mapel: string | null }>(
      "SELECT id, mapel FROM public.bab"
    );
    babIds = babRes.rows
      .filter((r) => normalizeMapelName(r.mapel) === normMapel)
      .map((r) => r.id);

    if (babIds.length > 0) {
      const sesiRes = await pool.query<{ id: string }>(
        "SELECT id FROM public.sesi WHERE bab_id = ANY($1::uuid[])",
        [babIds]
      );
      const sesiIds = sesiRes.rows.map((r) => r.id);

      if (sesiIds.length > 0) {
        await pool.query(
          "DELETE FROM public.percakapan_tutor WHERE sesi_id = ANY($1::uuid[])",
          [sesiIds]
        );
        await pool.query(
          "DELETE FROM public.jawaban WHERE sesi_id = ANY($1::uuid[])",
          [sesiIds]
        );
        const delSesi = await pool.query(
          "DELETE FROM public.sesi WHERE id = ANY($1::uuid[])",
          [sesiIds]
        );
        summary.deletedSesiCount = delSesi.rowCount || sesiIds.length;
      }

      const matRes = await pool.query<{ id: string }>(
        "SELECT id FROM public.materi WHERE bab_id = ANY($1::uuid[])",
        [babIds]
      );
      const materiIds = matRes.rows.map((r) => r.id);
      if (materiIds.length > 0) {
        const delPm = await pool.query(
          "DELETE FROM public.progres_materi WHERE materi_id = ANY($1::uuid[])",
          [materiIds]
        );
        summary.deletedProgresMateriCount = delPm.rowCount || 0;
      }
    }

    // 2b. Cari semua ulangan/ujian untuk mapel ini -> hapus jawaban_ujian, sesi_ujian, ujian_soal, ujian
    const ujianRes = await pool.query<{ id: string; mapel: string | null }>(
      "SELECT id, mapel FROM public.ujian"
    );
    ujianIds = ujianRes.rows
      .filter((r) => normalizeMapelName(r.mapel) === normMapel)
      .map((r) => r.id);

    if (ujianIds.length > 0) {
      const suRes = await pool.query<{ id: string }>(
        "SELECT id FROM public.sesi_ujian WHERE ujian_id = ANY($1::uuid[])",
        [ujianIds]
      );
      const suIds = suRes.rows.map((r) => r.id);

      if (suIds.length > 0) {
        await pool.query(
          "DELETE FROM public.jawaban_ujian WHERE sesi_ujian_id = ANY($1::uuid[])",
          [suIds]
        );
        const delSu = await pool.query(
          "DELETE FROM public.sesi_ujian WHERE id = ANY($1::uuid[])",
          [suIds]
        );
        summary.deletedSesiUjianCount = delSu.rowCount || suIds.length;
      }

      await pool.query(
        "DELETE FROM public.ujian_soal WHERE ujian_id = ANY($1::uuid[])",
        [ujianIds]
      );
      const delUj = await pool.query(
        "DELETE FROM public.ujian WHERE id = ANY($1::uuid[])",
        [ujianIds]
      );
      summary.deletedUjianCount = delUj.rowCount || ujianIds.length;
    }

    // 2c. Hapus baris agenda di DB yang khusus berasal dari agenda store yang dihapus
    if (agendaCleanup.deletedAgendaIds.length > 0) {
      const uuidAgendas = agendaCleanup.deletedAgendaIds.filter((id) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      );
      if (uuidAgendas.length > 0) {
        await pool.query(
          "DELETE FROM public.agenda_akademik WHERE id = ANY($1::uuid[])",
          [uuidAgendas]
        );
      }
    }
  } catch (pgErr) {
    console.warn("[MAPEL LIFECYCLE] PG purge fallback ke Supabase client:", pgErr);
    try {
      const adminDb = createAdminClient();
      const { data: babs } = await adminDb.from("bab").select("id, mapel");
      babIds = (babs || [])
        .filter((b: any) => normalizeMapelName(b.mapel) === normMapel)
        .map((b: any) => b.id);

      if (babIds.length > 0) {
        const { data: sesiRows } = await adminDb
          .from("sesi")
          .select("id")
          .in("bab_id", babIds);
        const sesiIds = (sesiRows || []).map((s: any) => s.id);
        if (sesiIds.length > 0) {
          await adminDb.from("percakapan_tutor").delete().in("sesi_id", sesiIds);
          await adminDb.from("jawaban").delete().in("sesi_id", sesiIds);
          await adminDb.from("sesi").delete().in("id", sesiIds);
          summary.deletedSesiCount = sesiIds.length;
        }
        const { data: matRows } = await adminDb
          .from("materi")
          .select("id")
          .in("bab_id", babIds);
        const materiIds = (matRows || []).map((m: any) => m.id);
        if (materiIds.length > 0) {
          await adminDb.from("progres_materi").delete().in("materi_id", materiIds);
        }
      }

      const { data: uRows } = await adminDb.from("ujian").select("id, mapel");
      ujianIds = (uRows || [])
        .filter((u: any) => normalizeMapelName(u.mapel) === normMapel)
        .map((u: any) => u.id);

      if (ujianIds.length > 0) {
        const { data: suRows } = await adminDb
          .from("sesi_ujian")
          .select("id")
          .in("ujian_id", ujianIds);
        const suIds = (suRows || []).map((s: any) => s.id);
        if (suIds.length > 0) {
          await adminDb.from("jawaban_ujian").delete().in("sesi_ujian_id", suIds);
          await adminDb.from("sesi_ujian").delete().in("id", suIds);
          summary.deletedSesiUjianCount = suIds.length;
        }
        await adminDb.from("ujian_soal").delete().in("ujian_id", ujianIds);
        await adminDb.from("ujian").delete().in("id", ujianIds);
        summary.deletedUjianCount = ujianIds.length;
      }
    } catch (sbErr) {
      console.error("[MAPEL LIFECYCLE] Gagal purge via Supabase fallback:", sbErr);
    }
  }

  // 3. Bersihkan store lokal JSON untuk mapel ini
  if (babIds.length > 0) {
    summary.deletedSubBabCount = purgeBabIdsFromSubBabStore(babIds);
  }
  deleteExamPackagesBulk(ujianIds, (pkgMapel) => normalizeMapelName(pkgMapel) === normMapel);
  cleanDeletedUjianFile(ujianIds);

  return summary;
}
