import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { ADMIN_ROLES, requireApiAuth } from "@/lib/auth/server-guard";

const VALID_DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function normalizeDay(raw?: string | null): string {
  const clean = String(raw || "").trim().toLowerCase();
  const matched = VALID_DAYS.find((d) => d.toLowerCase() === clean);
  return matched || "Senin";
}

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const url = new URL(req.url);
    const kelasId = url.searchParams.get("kelasId");
    const pool = getDbPool();

    const [{ rows: teachers }, { rows: mapels }] = await Promise.all([
      pool.query(
        `SELECT id, nama_lengkap
         FROM public.profil
         WHERE peran = 'guru'
         ORDER BY nama_lengkap ASC`
      ),
      pool.query(
        `SELECT id, nama_mapel, nama_tampilan, guru_id, guru_pengampu
         FROM public.kelas_aktif_mapel
         WHERE COALESCE(is_active, true) = true AND COALESCE(is_archived, false) = false
         ORDER BY urutan ASC NULLS LAST, nama_mapel ASC`
      ),
    ]);

    let schedules: any[] = [];
    let waliKelasId: string | null = null;

    if (kelasId) {
      const [{ rows: kelasRows }, { rows: jadwalRows }] = await Promise.all([
        pool.query(
          `SELECT id, nama_kelas, wali_kelas_id FROM public.kelas WHERE id = $1::uuid LIMIT 1`,
          [kelasId]
        ),
        pool.query(
          `SELECT
             jk.id,
             jk.kelas_id,
             jk.guru_id,
             jk.mapel_id,
             jk.mata_pelajaran,
             COALESCE(NULLIF(TRIM(p.nama_lengkap), ''), jk.nama_guru) AS nama_guru,
             jk.hari,
             to_char(jk.jam_mulai, 'HH24:MI') AS jam_mulai,
             to_char(jk.jam_selesai, 'HH24:MI') AS jam_selesai,
             jk.ruangan
           FROM public.jadwal_kelas jk
           LEFT JOIN public.profil p ON p.id = jk.guru_id
           WHERE jk.kelas_id = $1::uuid
           ORDER BY
             array_position(ARRAY['senin','selasa','rabu','kamis','jumat','sabtu','minggu'], LOWER(TRIM(jk.hari))),
             jk.jam_mulai ASC`,
          [kelasId]
        ),
      ]);
      waliKelasId = kelasRows[0]?.wali_kelas_id ? String(kelasRows[0].wali_kelas_id) : null;
      schedules = jadwalRows.map((r: any) => ({
        id: String(r.id),
        kelas_id: String(r.kelas_id),
        guru_id: r.guru_id ? String(r.guru_id) : null,
        mapel_id: r.mapel_id ? String(r.mapel_id) : null,
        mata_pelajaran: String(r.mata_pelajaran),
        nama_guru: String(r.nama_guru || "Guru"),
        hari: String(r.hari),
        jam_mulai: String(r.jam_mulai || "07:30"),
        jam_selesai: String(r.jam_selesai || "09:00"),
        ruangan: String(r.ruangan || "Ruang Kelas"),
      }));
    }

    return NextResponse.json({
      success: true,
      waliKelasId,
      schedules,
      teachers: teachers.map((t: any) => ({
        id: String(t.id),
        nama_lengkap: String(t.nama_lengkap || "Guru"),
      })),
      mapels: mapels.map((m: any) => ({
        id: String(m.id),
        nama_mapel: String(m.nama_tampilan || m.nama_mapel),
        guru_id: m.guru_id ? String(m.guru_id) : null,
      })),
    });
  } catch (err: any) {
    console.error("[ADMIN JADWAL GET ERROR]", err);
    return NextResponse.json({ error: err.message || "Server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const body = await req.json().catch(() => ({}));
    const {
      kelasId,
      guruId,
      mapelId,
      mataPelajaran,
      hari,
      jamMulai = "07:30",
      jamSelesai = "09:00",
      ruangan = "Ruang Kelas",
    } = body;

    if (!kelasId || !guruId || !mataPelajaran || !String(mataPelajaran).trim()) {
      return NextResponse.json(
        { error: "Kelas, Guru Pengajar, dan Mata Pelajaran wajib diisi." },
        { status: 400 }
      );
    }

    const pool = getDbPool();
    const [{ rows: kelasRows }, { rows: guruRows }] = await Promise.all([
      pool.query(`SELECT id, sekolah_id, nama_kelas FROM public.kelas WHERE id = $1::uuid LIMIT 1`, [
        kelasId,
      ]),
      pool.query(
        `SELECT id, nama_lengkap FROM public.profil WHERE id = $1::uuid AND peran = 'guru' LIMIT 1`,
        [guruId]
      ),
    ]);

    if (!kelasRows[0]) {
      return NextResponse.json({ error: "Kelas tidak ditemukan." }, { status: 404 });
    }
    if (!guruRows[0]) {
      return NextResponse.json({ error: "Akun guru tidak ditemukan." }, { status: 404 });
    }

    const validHari = normalizeDay(hari);
    const cleanMapel = String(mataPelajaran).trim();
    const cleanGuru = String(guruRows[0].nama_lengkap || "Guru");
    const cleanRuang = String(ruangan || `Ruang ${kelasRows[0].nama_kelas}`).trim();

    const { rows: inserted } = await pool.query(
      `INSERT INTO public.jadwal_kelas (
         sekolah_id, kelas_id, guru_id, mapel_id, mata_pelajaran, nama_guru, hari, jam_mulai, jam_selesai, ruangan
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8::time, $9::time, $10
       )
       RETURNING
         id, kelas_id, guru_id, mapel_id, mata_pelajaran, nama_guru, hari,
         to_char(jam_mulai, 'HH24:MI') AS jam_mulai,
         to_char(jam_selesai, 'HH24:MI') AS jam_selesai,
         ruangan`,
      [
        kelasRows[0].sekolah_id || null,
        kelasId,
        guruId,
        mapelId || null,
        cleanMapel,
        cleanGuru,
        validHari,
        `${String(jamMulai).slice(0, 5)}:00`,
        `${String(jamSelesai).slice(0, 5)}:00`,
        cleanRuang,
      ]
    );

    return NextResponse.json({
      success: true,
      schedule: inserted[0],
      message: `Jadwal ${cleanMapel} (${validHari}) berhasil ditambahkan ke Kelas ${kelasRows[0].nama_kelas}.`,
    });
  } catch (err: any) {
    console.error("[ADMIN JADWAL POST ERROR]", err);
    return NextResponse.json({ error: err.message || "Gagal menambah jadwal." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const body = await req.json().catch(() => ({}));
    const { kelasId, waliKelasId } = body;

    if (!kelasId) {
      return NextResponse.json({ error: "kelasId wajib disertakan." }, { status: 400 });
    }

    const pool = getDbPool();
    const { rows } = await pool.query(
      `UPDATE public.kelas
       SET wali_kelas_id = $2::uuid
       WHERE id = $1::uuid
       RETURNING id, nama_kelas, wali_kelas_id`,
      [kelasId, waliKelasId || null]
    );

    if (!rows[0]) {
      return NextResponse.json({ error: "Kelas tidak ditemukan." }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      kelas: rows[0],
      message: `Wali Kelas untuk Kelas ${rows[0].nama_kelas} berhasil diperbarui.`,
    });
  } catch (err: any) {
    console.error("[ADMIN WALI KELAS PATCH ERROR]", err);
    return NextResponse.json({ error: err.message || "Gagal memperbarui Wali Kelas." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "ID jadwal wajib disertakan." }, { status: 400 });
    }

    const pool = getDbPool();
    await pool.query(`DELETE FROM public.jadwal_kelas WHERE id = $1::uuid`, [id]);

    return NextResponse.json({
      success: true,
      message: "Jadwal mapel berhasil dihapus.",
    });
  } catch (err: any) {
    console.error("[ADMIN JADWAL DELETE ERROR]", err);
    return NextResponse.json({ error: err.message || "Gagal menghapus jadwal." }, { status: 500 });
  }
}
