import { NextResponse } from "next/server";
import { requireApiAuth, STAFF_ROLES } from "@/lib/auth/server-guard";
import { getDefaultMonthStr, getGuruRekapanData } from "@/lib/rekapan-service";

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(STAFF_ROLES);
    if (auth.response) return auth.response;

    const { searchParams } = new URL(req.url);
    const month = searchParams.get("month") || getDefaultMonthStr();

    const data = await getGuruRekapanData({
      sekolahId: auth.profil?.sekolah_id || null,
      month,
    });

    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (err: any) {
    console.error("Error GET /api/guru/rekapan:", err);
    return NextResponse.json(
      { error: err?.message || "Gagal memuat data rekapan." },
      { status: 500 }
    );
  }
}
