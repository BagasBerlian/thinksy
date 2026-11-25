import { NextResponse } from "next/server";
import { autoClaimMisi } from "@/lib/misi";

export { autoClaimMisi };

// ─── GET: Ambil misi harian siswa (Kosong sesuai batasan MVP) ───────────────
export async function GET() {
  return NextResponse.json({
    success: true,
    missions: [],
    message: "Gamifikasi & misi harian dinonaktifkan sesuai modul kerja MVP Thinksy.",
  });
}

// ─── POST: Klaim reward misi harian (Dinonaktifkan) ───────────────────────────
export async function POST() {
  return NextResponse.json({
    success: false,
    error: "Fitur klaim misi dan poin telah dinonaktifkan sesuai spesifikasi modul kerja MVP.",
  });
}
