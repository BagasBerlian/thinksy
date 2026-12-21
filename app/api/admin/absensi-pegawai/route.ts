import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { ADMIN_ROLES, requireApiAuth } from "@/lib/auth/server-guard";
import { getWIBDateString } from "@/lib/streak";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = ["Hadir", "Terlambat", "Izin", "Sakit", "Dinas Luar", "Alpha"];

function formatWibTime(isoOrDate?: string | null): string | null {
  if (!isoOrDate) return null;
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return null;
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${formatted.replace(".", ":")} WIB`;
}

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const url = new URL(req.url);
    const tanggal = url.searchParams.get("tanggal") || getWIBDateString();
    const pool = getDbPool();

    const [{ rows: staffRows }, { rows: attendanceRows }] = await Promise.all([
      pool.query(
        `SELECT p.id, p.nama_lengkap, p.peran, p.nis, p.nisn, p.foto_url, u.email
         FROM public.profil p
         LEFT JOIN auth.users u ON u.id = p.id
         WHERE p.peran IN ('guru', 'admin_sekolah')
         ORDER BY p.peran ASC, p.nama_lengkap ASC`
      ),
      pool.query(
        `SELECT id, pegawai_id, tanggal::text AS tanggal, waktu_masuk, waktu_pulang, status, catatan
         FROM public.presensi_pegawai
         WHERE tanggal = $1::date`,
        [tanggal]
      ),
    ]);

    const attByPegawai = new Map<string, any>();
    attendanceRows.forEach((row: any) => {
      attByPegawai.set(String(row.pegawai_id), row);
    });

    const records = staffRows.map((st: any) => {
      const att = attByPegawai.get(String(st.id));
      return {
        pegawai_id: String(st.id),
        nama_lengkap: String(st.nama_lengkap || "Pegawai"),
        email: st.email ? String(st.email) : "",
        jabatan: st.peran === "admin_sekolah" ? "Admin / Staf Sekolah" : "Guru",
        peran: String(st.peran),
        nip: String(st.nis || st.nisn || "-"),
        foto_url: st.foto_url ? String(st.foto_url) : null,
        status: att?.status ? String(att.status) : "Belum Absen",
        waktu_masuk: att?.waktu_masuk ? formatWibTime(att.waktu_masuk) : null,
        catatan: att?.catatan ? String(att.catatan) : "",
      };
    });

    return NextResponse.json({
      success: true,
      tanggal,
      records,
    });
  } catch (err: any) {
    console.error("[ADMIN ABSENSI PEGAWAI GET ERROR]", err);
    return NextResponse.json({ error: err.message || "Gagal memuat absensi pegawai." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth(ADMIN_ROLES);
    if (auth.response) return auth.response;

    const body = await req.json().catch(() => ({}));
    const { pegawaiId, tanggal, status, catatan = "" } = body;

    if (!pegawaiId || !status) {
      return NextResponse.json({ error: "pegawaiId dan status wajib diisi." }, { status: 400 });
    }

    const validStatus = ALLOWED_STATUSES.find(
      (s) => s.toLowerCase() === String(status).trim().toLowerCase()
    );
    if (!validStatus) {
      return NextResponse.json(
        { error: `Status tidak valid. Gunakan: ${ALLOWED_STATUSES.join(", ")}.` },
        { status: 400 }
      );
    }

    const targetDate = tanggal && /^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))
      ? String(tanggal)
      : getWIBDateString();

    const pool = getDbPool();
    const { rows: sekRows } = await pool.query(
      `SELECT id FROM public.sekolah ORDER BY dibuat_pada ASC LIMIT 1`
    );
    const sekolahId = sekRows[0]?.id || null;

    const { rows } = await pool.query(
      `INSERT INTO public.presensi_pegawai (
         pegawai_id, sekolah_id, tanggal, waktu_masuk, status, catatan
       ) VALUES (
         $1::uuid, $2::uuid, $3::date, now(), $4, $5
       )
       ON CONFLICT (pegawai_id, tanggal) DO UPDATE
       SET
         status = EXCLUDED.status,
         catatan = EXCLUDED.catatan,
         waktu_masuk = COALESCE(public.presensi_pegawai.waktu_masuk, EXCLUDED.waktu_masuk),
         diperbarui_pada = now()
       RETURNING id, pegawai_id, tanggal::text AS tanggal, waktu_masuk, status, catatan`,
      [pegawaiId, sekolahId, targetDate, validStatus, String(catatan || "").trim() || null]
    );

    const saved = rows[0];
    return NextResponse.json({
      success: true,
      record: {
        id: String(saved.id),
        pegawai_id: String(saved.pegawai_id),
        tanggal: saved.tanggal,
        status: saved.status,
        waktu_masuk: formatWibTime(saved.waktu_masuk),
        catatan: saved.catatan || "",
      },
      message: `Status absensi pegawai diperbarui menjadi ${validStatus}.`,
    });
  } catch (err: any) {
    console.error("[ADMIN ABSENSI PEGAWAI POST ERROR]", err);
    return NextResponse.json({ error: err.message || "Gagal menyimpan absensi pegawai." }, { status: 500 });
  }
}
