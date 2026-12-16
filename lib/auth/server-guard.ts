import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const ADMIN_ROLES = ["admin_sekolah", "super_admin"] as const;
export const STAFF_ROLES = ["guru"] as const;
export const STUDENT_ROLES = ["siswa"] as const;

export function isAdminRole(peran?: string | null): boolean {
  if (!peran) return false;
  return (ADMIN_ROLES as readonly string[]).includes(peran);
}

export function isStaffRole(peran?: string | null): boolean {
  if (!peran) return false;
  return (STAFF_ROLES as readonly string[]).includes(peran);
}

export function getDashboardPathForRole(peran?: string | null): string {
  if (isAdminRole(peran)) return "/admin";
  return isStaffRole(peran) ? "/guru" : "/";
}

export function isSafeInternalRedirect(target?: string | null): target is string {
  if (!target || typeof target !== "string") return false;
  const trimmed = target.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return false;
  }
  if (trimmed.startsWith("/masuk") || trimmed.startsWith("/daftar")) {
    return false;
  }
  return true;
}

export function isPathAllowedForRole(pathname: string, peran?: string | null): boolean {
  const isAdminPath = pathname === "/admin" || pathname.startsWith("/admin/");
  const isGuruPath = pathname === "/guru" || pathname.startsWith("/guru/") || pathname === "/buat-soal" || pathname.startsWith("/buat-soal/");
  if (isAdminRole(peran)) {
    return isAdminPath;
  }
  if (isStaffRole(peran)) {
    return isGuruPath;
  }
  return !isGuruPath && !isAdminPath;
}

export interface AuthProfilRecord {
  id: string;
  nama_lengkap: string;
  peran: string;
  sekolah_id: string | null;
  foto_url: string | null;
  nisn: string | null;
  nis: string | null;
  jurusan: string | null;
  tahun_ajaran: string | null;
  jenis_kelamin: string | null;
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  no_wa: string | null;
  poin: number;
  streak: number;
  sekolah?: any;
}

export async function getAuthenticatedProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { user: null, profil: null };
  }

  const adminDb = createAdminClient();
  const { data: profil } = await adminDb
    .from("profil")
    .select(
      `
      id,
      nama_lengkap,
      peran,
      sekolah_id,
      foto_url,
      nisn,
      nis,
      jurusan,
      tahun_ajaran,
      jenis_kelamin,
      tempat_lahir,
      tanggal_lahir,
      no_wa,
      poin,
      streak,
      sekolah:sekolah_id (
        id,
        nama,
        motto,
        deskripsi,
        bg_image_url,
        links,
        alamat,
        npsn,
        jam_masuk,
        jam_terlambat,
        jam_tutup
      )
    `
    )
    .eq("id", user.id)
    .maybeSingle();

  return {
    user,
    profil: (profil as AuthProfilRecord | null) || null,
  };
}

export async function requireAuthPage(options?: {
  allowedRoles?: readonly string[];
  currentPath?: string;
}) {
  const { user, profil } = await getAuthenticatedProfile();

  if (!user) {
    const loginUrl =
      options?.currentPath && isSafeInternalRedirect(options.currentPath)
        ? `/masuk?redirect=${encodeURIComponent(options.currentPath)}`
        : "/masuk";
    redirect(loginUrl);
  }

  if (!profil) {
    redirect("/masuk?error=belum_terdaftar");
  }

  if (options?.allowedRoles && !options.allowedRoles.includes(profil.peran)) {
    redirect(getDashboardPathForRole(profil.peran));
  }

  return { user, profil };
}

export async function requireApiAuth(allowedRoles?: readonly string[]) {
  const { user, profil } = await getAuthenticatedProfile();

  if (!user) {
    return {
      user: null,
      profil: null,
      response: NextResponse.json(
        { error: "Unauthorized. Silakan login terlebih dahulu." },
        { status: 401 }
      ),
    };
  }

  if (!profil) {
    return {
      user: null,
      profil: null,
      response: NextResponse.json(
        { error: "Akun belum terdaftar lengkap di profil resmi." },
        { status: 403 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(profil.peran)) {
    return {
      user: null,
      profil: null,
      response: NextResponse.json(
        { error: "Forbidden. Anda tidak memiliki hak akses untuk endpoint ini." },
        { status: 403 }
      ),
    };
  }

  return { user, profil, response: null };
}
