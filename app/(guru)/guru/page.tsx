import GuruDashboardClient from "./GuruDashboardClient";
import { requireAuthPage, STAFF_ROLES } from "@/lib/auth/server-guard";

export default async function GuruDashboardPage() {
  const { user, profil } = await requireAuthPage({
    allowedRoles: STAFF_ROLES,
    currentPath: "/guru",
  });

  const sekolahObj = Array.isArray(profil.sekolah) ? profil.sekolah[0] : profil.sekolah;

  return (
    <GuruDashboardClient
      teacherProfile={{
        id: profil.id,
        nama_lengkap: profil.nama_lengkap || user.email?.split("@")[0] || "Pendidik Thinksy",
        email: user.email || "",
        foto_url: profil.foto_url || "/images/foto-guru.jpg",
        peran: profil.peran,
        sekolahNama: sekolahObj?.nama || "SMK Muhammadiyah 1",
      }}
    />
  );
}
