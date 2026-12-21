import crypto from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireApiAuth, STAFF_ROLES } from "@/lib/auth/server-guard";
import { getMapelsByTeacherFromDb, getStudentJoinedClassesFromDb } from "@/lib/guru-mapel-db";
import { getStudentJoinedClasses } from "@/lib/student-enrollments";
import {
  deleteStoredAgenda,
  filterAgendasExcludingInactiveClasses,
  isAgendaVisibleToStudent,
  mergeDbAndStoredAgendas,
  normalizeTargetType,
  TargetedAgendaRecord,
  upsertStoredAgenda,
} from "@/lib/academic-agendas";
import { isClassIdentifierHidden } from "@/lib/mapel-lifecycle";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatIndonesianDate(dateStr: string): string {
  if (!dateStr) return "";
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

async function sendTargetedAgendaNotifications(
  supabase: ReturnType<typeof createAdminClient>,
  agenda: TargetedAgendaRecord,
  isNew: boolean,
  teacherName?: string
) {
  try {
    const { data: students } = await supabase
      .from("profil")
      .select("id")
      .eq("peran", "siswa");

    if (!students || students.length === 0) return;

    // Jika target_type === "kelas", ambil daftar jurusan siswa (TKR, TSM, DPIB, RPL, ANIMASI, PBS) dari anggota_kelas
    const studentKelasMap = new Map<string, { id: string; nama_kelas: string }>();
    if (agenda.target_type === "kelas") {
      try {
        const { data: anggotaRows } = await supabase
          .from("anggota_kelas")
          .select("siswa_id, kelas:kelas_id ( id, nama_kelas )");
        (anggotaRows || []).forEach((row: any) => {
          const k = Array.isArray(row.kelas) ? row.kelas[0] : row.kelas;
          if (row.siswa_id && k?.id) {
            studentKelasMap.set(row.siswa_id, {
              id: String(k.id),
              nama_kelas: String(k.nama_kelas || ""),
            });
          }
        });
      } catch {}
    }

    // Jika target_type === "class", muat daftar keanggotaan mapel siswa dari DB (`anggota_mapel`)
    const studentMapelMap = new Map<string, any[]>();
    if (agenda.target_type === "class") {
      await Promise.all(
        students.map(async (s) => {
          const [dbJoined, localJoined] = await Promise.all([
            getStudentJoinedClassesFromDb(s.id),
            Promise.resolve(getStudentJoinedClasses(s.id)),
          ]);
          studentMapelMap.set(s.id, [...dbJoined, ...localJoined]);
        })
      );
    }

    const targetStudents = students.filter((s) => {
      if (agenda.target_type === "all") return true;
      if (agenda.target_type === "student") {
        return isAgendaVisibleToStudent(agenda, s.id, []);
      }
      if (agenda.target_type === "kelas") {
        return isAgendaVisibleToStudent(
          agenda,
          s.id,
          [],
          studentKelasMap.get(s.id) || null
        );
      }
      if (agenda.target_type === "class") {
        const joined = studentMapelMap.get(s.id) || [];
        return isAgendaVisibleToStudent(agenda, s.id, joined);
      }
      return false;
    });

    if (targetStudents.length === 0) return;

    const title = isNew
      ? "Agenda Akademik Baru 📅"
      : "Jadwal Akademik Diperbarui 📅";
    const actionText = isNew ? "menambahkan jadwal baru" : "memperbarui jadwal";
    const senderName = teacherName?.trim() || "Guru Pengampu";
    const dateFormatted = formatIndonesianDate(agenda.tanggal) || agenda.tanggal;
    const timeLabel = agenda.jam || agenda.jam_mulai || "Waktu KBM";

    const notifInserts = targetStudents.map((s) => ({
      user_id: s.id,
      judul: title,
      pesan: `${senderName} ${actionText}: "${agenda.judul}" pada ${dateFormatted} (${timeLabel}).`,
      tipe: "info",
      dibaca: false,
      link_url: "/dashboard?tab=calendar",
    }));

    await supabase.from("notifikasi").insert(notifInserts);
  } catch (notifErr) {
    console.warn("[AGENDA NOTIF INSERT WARNING]", notifErr);
  }
}

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(STAFF_ROLES);
    if (auth.response) return auth.response;

    const { searchParams } = new URL(req.url);
    const includeTargets = searchParams.get("includeTargets") === "1";

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("agenda_akademik")
      .select("*")
      .order("tanggal", { ascending: true });

    if (error) {
      console.warn("[GET_AGENDA_DB_WARNING]", error.message);
    }

    const agendas = filterAgendasExcludingInactiveClasses(
      mergeDbAndStoredAgendas(data || []),
      isClassIdentifierHidden
    );

    if (!includeTargets) {
      return NextResponse.json({ success: true, agendas });
    }

    // 1. Daftar Mapel aktif milik guru yang sedang login dari Supabase
    const { activeClasses: teacherMapels } = await getMapelsByTeacherFromDb(auth.user.id);
    const sharedClasses = teacherMapels.map((c) => {
      const rawLabel = c.mata_pelajaran || c.mapel || c.nama_kelas || c.name || "";
      const cleanMapel = rawLabel.replace(/\s*\([^)]*\)/g, "").trim() || rawLabel;
      return {
        id: c.id,
        name: cleanMapel,
        mapel: cleanMapel,
        code: c.kode_kelas || c.subjectCode,
      };
    });

    // 2. Daftar Jurusan (TKR, TSM, DPIB, RPL, ANIMASI, PBS) dari tabel `kelas`
    let availableKelas: { id: string; name: string }[] = [];
    const JURUSAN_ORDER = ["TKR", "TSM", "DPIB", "RPL", "ANIMASI", "PBS"];
    try {
      const { data: dbKelas } = await supabase
        .from("kelas")
        .select("id, nama_kelas")
        .order("nama_kelas", { ascending: true });
      if (Array.isArray(dbKelas)) {
        availableKelas = dbKelas
          .filter((k) => Boolean(k.nama_kelas))
          .map((k) => ({
            id: String(k.id),
            name: String(k.nama_kelas),
          }))
          .sort((a, b) => {
            const ia = JURUSAN_ORDER.indexOf(a.name.trim().toUpperCase());
            const ib = JURUSAN_ORDER.indexOf(b.name.trim().toUpperCase());
            if (ia !== -1 && ib !== -1) return ia - ib;
            if (ia !== -1) return -1;
            if (ib !== -1) return 1;
            return a.name.localeCompare(b.name);
          });
      }
    } catch (kErr) {
      console.warn("[GET_AGENDA_KELAS_WARNING]", kErr);
    }

    // 3. Daftar siswa riil dari DB untuk selector target guru (mendukung pencarian nama, NISN, atau ID/UUID parsial)
    const studentQuery = (searchParams.get("studentQuery") || "").trim().toLowerCase();
    let studentsList: {
      id: string;
      nama_lengkap: string;
      nisn?: string | null;
      nama_kelas?: string | null;
    }[] = [];
    try {
      const [{ data: dbStudents }, { data: anggotaRows }] = await Promise.all([
        supabase
          .from("profil")
          .select("id, nama_lengkap, nisn")
          .eq("peran", "siswa")
          .order("nama_lengkap", { ascending: true }),
        supabase
          .from("anggota_kelas")
          .select("siswa_id, kelas:kelas_id ( nama_kelas )"),
      ]);

      const kelasBySiswa = new Map<string, string>();
      (anggotaRows || []).forEach((row: any) => {
        const k = Array.isArray(row.kelas) ? row.kelas[0] : row.kelas;
        if (row.siswa_id && k?.nama_kelas) {
          kelasBySiswa.set(String(row.siswa_id), String(k.nama_kelas));
        }
      });

      if (Array.isArray(dbStudents)) {
        const mapped = dbStudents.map((s) => ({
          id: String(s.id),
          nama_lengkap: s.nama_lengkap || "Siswa",
          nisn: s.nisn || null,
          nama_kelas: kelasBySiswa.get(String(s.id)) || null,
        }));

        studentsList = studentQuery
          ? mapped.filter(
              (s) =>
                s.nama_lengkap.toLowerCase().includes(studentQuery) ||
                s.id.toLowerCase().includes(studentQuery) ||
                (s.nisn && s.nisn.toLowerCase().includes(studentQuery)) ||
                (s.nama_kelas && s.nama_kelas.toLowerCase().includes(studentQuery))
            )
          : mapped;
      }
    } catch (stErr) {
      console.warn("[GET_AGENDA_STUDENTS_WARNING]", stErr);
    }

    return NextResponse.json({
      success: true,
      teacherName: auth.profil?.nama_lengkap || "Guru Pengampu",
      agendas,
      availableClasses: sharedClasses,
      availableKelas,
      availableStudents: studentsList,
    });
  } catch (err: any) {
    console.error("[GET_AGENDA_EXCEPTION]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth(STAFF_ROLES);
    if (auth.response) return auth.response;

    const body = await req.json();
    const {
      id: rawId,
      judul,
      deskripsi,
      kategori = "agenda",
      tanggal,
      jam_mulai = "07:30:00",
      jam_selesai = "09:00:00",
      jam,
      lokasi = "Ruang Kelas",
      sekolah_id = auth.profil?.sekolah_id || "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
      target_type: rawTargetType = "all",
      target_class_ids = [],
      target_class_names = [],
      target_kelas_ids = [],
      target_kelas_names = [],
      target_student_ids = [],
      target_student_names = [],
    } = body;

    if (!judul || !tanggal) {
      return NextResponse.json(
        { error: "Judul dan tanggal wajib diisi." },
        { status: 400 }
      );
    }

    const targetType = normalizeTargetType(rawTargetType);
    if (targetType === "class" && (!Array.isArray(target_class_ids) || target_class_ids.length === 0)) {
      return NextResponse.json(
        { error: "Pilih minimal satu Classes (mata pelajaran) tujuan." },
        { status: 400 }
      );
    }
    if (targetType === "kelas" && (!Array.isArray(target_kelas_ids) || target_kelas_ids.length === 0)) {
      return NextResponse.json(
        { error: "Pilih minimal satu Jurusan (TKR/TSM/DPIB/RPL/ANIMASI/PBS) tujuan." },
        { status: 400 }
      );
    }
    if (targetType === "student" && (!Array.isArray(target_student_ids) || target_student_ids.length === 0)) {
      return NextResponse.json(
        { error: "Pilih minimal satu siswa tujuan." },
        { status: 400 }
      );
    }

    const validId =
      typeof rawId === "string" && UUID_REGEX.test(rawId.trim())
        ? rawId.trim()
        : crypto.randomUUID();

    const storedRecord = upsertStoredAgenda({
      id: validId,
      judul,
      deskripsi: deskripsi || `Jadwal kegiatan ${judul}.`,
      kategori,
      tanggal,
      jam_mulai: jam_mulai || jam || "07:30 WIB",
      jam_selesai,
      jam: jam || jam_mulai || "07:30 WIB",
      lokasi,
      sekolah_id,
      target_type: targetType,
      target_class_ids,
      target_class_names,
      target_kelas_ids,
      target_kelas_names,
      target_student_ids,
      target_student_names,
      created_by: auth.user.id,
    });

    const supabase = createAdminClient();
    const { error: dbErr } = await supabase
      .from("agenda_akademik")
      .insert({
        id: validId,
        sekolah_id,
        judul: storedRecord.judul,
        deskripsi: storedRecord.deskripsi,
        kategori: storedRecord.kategori,
        tanggal: storedRecord.tanggal,
        jam_mulai: storedRecord.jam_mulai,
        jam_selesai: storedRecord.jam_selesai,
        lokasi: storedRecord.lokasi,
      });

    if (dbErr) {
      console.warn("[POST_AGENDA_DB_WARNING]", dbErr.message);
    }

    const teacherName = auth.profil?.nama_lengkap || "Guru Pengampu";
    await sendTargetedAgendaNotifications(supabase, storedRecord, true, teacherName);

    return NextResponse.json({
      success: true,
      message: "Agenda akademik berhasil disimpan dan dikirim sesuai target!",
      teacherName,
      agenda: storedRecord,
    });
  } catch (err: any) {
    console.error("[POST_AGENDA_EXCEPTION]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireApiAuth(STAFF_ROLES);
    if (auth.response) return auth.response;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID wajib disertakan." }, { status: 400 });
    }

    deleteStoredAgenda(id);

    const supabase = createAdminClient();
    if (UUID_REGEX.test(id.trim())) {
      const { error } = await supabase
        .from("agenda_akademik")
        .delete()
        .eq("id", id.trim());

      if (error) {
        console.warn("[DELETE_AGENDA_DB_WARNING]", error.message);
      }
    }

    return NextResponse.json({
      success: true,
      message: "Agenda berhasil dihapus dari kalender.",
    });
  } catch (err: any) {
    console.error("[DELETE_AGENDA_EXCEPTION]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireApiAuth(STAFF_ROLES);
    if (auth.response) return auth.response;

    const body = await req.json();
    const {
      id,
      judul,
      deskripsi,
      kategori,
      tanggal,
      jam_mulai,
      jam_selesai,
      jam,
      lokasi,
      target_type: rawTargetType,
      target_class_ids,
      target_class_names,
      target_kelas_ids,
      target_kelas_names,
      target_student_ids,
      target_student_names,
    } = body;

    if (!id) {
      return NextResponse.json({ error: "ID agenda wajib diisi." }, { status: 400 });
    }

    const { agendas: existingList } = await import("@/lib/academic-agendas").then((m) => ({
      agendas: m.getStoredAgendas().agendas,
    }));
    const existing = existingList.find((a) => String(a.id).trim() === String(id).trim());

    const targetType = normalizeTargetType(rawTargetType ?? existing?.target_type ?? "all");
    const nextClassIds =
      target_class_ids !== undefined ? target_class_ids : existing?.target_class_ids || [];
    const nextKelasIds =
      target_kelas_ids !== undefined ? target_kelas_ids : existing?.target_kelas_ids || [];
    const nextStudentIds =
      target_student_ids !== undefined ? target_student_ids : existing?.target_student_ids || [];

    if (targetType === "class" && (!Array.isArray(nextClassIds) || nextClassIds.length === 0)) {
      return NextResponse.json(
        { error: "Pilih minimal satu Classes (mata pelajaran) tujuan." },
        { status: 400 }
      );
    }
    if (targetType === "kelas" && (!Array.isArray(nextKelasIds) || nextKelasIds.length === 0)) {
      return NextResponse.json(
        { error: "Pilih minimal satu Jurusan (TKR/TSM/DPIB/RPL/ANIMASI/PBS) tujuan." },
        { status: 400 }
      );
    }
    if (targetType === "student" && (!Array.isArray(nextStudentIds) || nextStudentIds.length === 0)) {
      return NextResponse.json(
        { error: "Pilih minimal satu siswa tujuan." },
        { status: 400 }
      );
    }

    const storedRecord = upsertStoredAgenda({
      id: String(id).trim(),
      judul: judul ?? existing?.judul ?? "Agenda Akademik",
      deskripsi: deskripsi !== undefined ? deskripsi : existing?.deskripsi,
      kategori: kategori ?? existing?.kategori ?? "agenda",
      tanggal: tanggal ?? existing?.tanggal ?? new Date().toISOString().split("T")[0],
      jam_mulai: jam_mulai ?? jam ?? existing?.jam_mulai,
      jam_selesai: jam_selesai !== undefined ? jam_selesai : existing?.jam_selesai,
      jam: jam ?? jam_mulai ?? existing?.jam,
      lokasi: lokasi !== undefined ? lokasi : existing?.lokasi,
      sekolah_id: existing?.sekolah_id,
      target_type: targetType,
      target_class_ids: nextClassIds,
      target_class_names:
        target_class_names !== undefined ? target_class_names : existing?.target_class_names || [],
      target_kelas_ids: nextKelasIds,
      target_kelas_names:
        target_kelas_names !== undefined ? target_kelas_names : existing?.target_kelas_names || [],
      target_student_ids: nextStudentIds,
      target_student_names:
        target_student_names !== undefined
          ? target_student_names
          : existing?.target_student_names || [],
      created_by: existing?.created_by || auth.user.id,
    });

    const supabase = createAdminClient();
    const updatePayload: any = {};
    if (judul !== undefined) updatePayload.judul = judul;
    if (deskripsi !== undefined) updatePayload.deskripsi = deskripsi;
    if (kategori !== undefined) updatePayload.kategori = kategori;
    if (tanggal !== undefined) updatePayload.tanggal = tanggal;
    if (jam_mulai !== undefined) updatePayload.jam_mulai = jam_mulai;
    if (jam_selesai !== undefined) updatePayload.jam_selesai = jam_selesai;
    if (lokasi !== undefined) updatePayload.lokasi = lokasi;

    if (UUID_REGEX.test(String(id).trim())) {
      const { error } = await supabase
        .from("agenda_akademik")
        .update(updatePayload)
        .eq("id", String(id).trim());

      if (error) {
        console.warn("[PATCH_AGENDA_DB_WARNING]", error.message);
      }
    }

    const teacherName = auth.profil?.nama_lengkap || "Guru Pengampu";
    await sendTargetedAgendaNotifications(supabase, storedRecord, false, teacherName);

    return NextResponse.json({
      success: true,
      message: "Jadwal akademik berhasil diperbarui sesuai target!",
      teacherName,
      agenda: storedRecord,
    });
  } catch (err: any) {
    console.error("[PATCH_AGENDA_EXCEPTION]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
