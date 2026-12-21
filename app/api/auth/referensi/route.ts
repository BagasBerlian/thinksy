import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_REGISTRATION_CLASSES = ["TKR", "TSM", "DPIB", "RPL", "ANIMASI", "PBS"];

export interface SekolahRefItem {
  id: string;
  nama: string;
  npsn: string | null;
  alamat: string | null;
}

export interface KelasRefItem {
  id: string;
  nama_kelas: string;
  sekolah_id: string;
  sekolah_nama: string | null;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = (searchParams.get("type") || "all").toLowerCase();
    const rawQuery = (searchParams.get("q") || "").trim();
    const rawSekolahId = (searchParams.get("sekolahId") || "").trim();
    const validSekolahId = UUID_REGEX.test(rawSekolahId) ? rawSekolahId : null;
    const likePattern = `%${rawQuery}%`;

    let sekolahList: SekolahRefItem[] = [];
    let kelasList: KelasRefItem[] = [];

    try {
      const pool = getDbPool();

      if (type === "sekolah" || type === "all") {
        const res = await pool.query<SekolahRefItem>(
          `SELECT id, nama, npsn, alamat
           FROM sekolah
           WHERE ($1 = '' OR nama ILIKE $2 OR COALESCE(npsn, '') ILIKE $2)
           ORDER BY nama ASC
           LIMIT 20`,
          [rawQuery, likePattern]
        );
        sekolahList = res.rows || [];
      }

      if (type === "kelas" || type === "all") {
        const res = await pool.query<KelasRefItem>(
          `SELECT k.id, k.nama_kelas, k.sekolah_id, s.nama AS sekolah_nama
           FROM kelas k
           LEFT JOIN sekolah s ON s.id = k.sekolah_id
           WHERE ($1::uuid IS NULL OR k.sekolah_id = $1::uuid)
             AND upper(trim(k.nama_kelas)) = ANY($4::text[])
             AND ($2 = '' OR k.nama_kelas ILIKE $3)
           ORDER BY array_position($4::text[], upper(trim(k.nama_kelas))), k.nama_kelas ASC
           LIMIT 30`,
          [validSekolahId, rawQuery, likePattern, ALLOWED_REGISTRATION_CLASSES]
        );
        kelasList = res.rows || [];
      }

      return NextResponse.json({
        success: true,
        sekolah: sekolahList,
        kelas: kelasList,
      });
    } catch (pgErr) {
      console.warn("[REFERENSI PG FALLBACK]", pgErr);
      const adminDb = createAdminClient();

      if (type === "sekolah" || type === "all") {
        let sQuery = adminDb
          .from("sekolah")
          .select("id, nama, npsn, alamat")
          .order("nama", { ascending: true })
          .limit(20);
        if (rawQuery) {
          sQuery = sQuery.ilike("nama", likePattern);
        }
        const { data } = await sQuery;
        sekolahList = (data as SekolahRefItem[]) || [];
      }

      if (type === "kelas" || type === "all") {
        let kQuery = adminDb
          .from("kelas")
          .select("id, nama_kelas, sekolah_id, sekolah:sekolah_id(nama)")
          .in("nama_kelas", ALLOWED_REGISTRATION_CLASSES)
          .order("nama_kelas", { ascending: true })
          .limit(30);
        if (validSekolahId) {
          kQuery = kQuery.eq("sekolah_id", validSekolahId);
        }
        if (rawQuery) {
          kQuery = kQuery.ilike("nama_kelas", likePattern);
        }
        const { data } = await kQuery;
        kelasList = (data || []).map((k: any) => ({
          id: k.id,
          nama_kelas: k.nama_kelas,
          sekolah_id: k.sekolah_id,
          sekolah_nama: Array.isArray(k.sekolah)
            ? k.sekolah[0]?.nama || null
            : k.sekolah?.nama || null,
        }));
      }

      return NextResponse.json({
        success: true,
        sekolah: sekolahList,
        kelas: kelasList,
      });
    }
  } catch (err: any) {
    console.error("[GET /api/auth/referensi Error]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengambil data referensi." },
      { status: 500 }
    );
  }
}
