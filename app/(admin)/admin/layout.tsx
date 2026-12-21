import AdminAppShell from "@/components/admin/AdminAppShell";
import { ADMIN_ROLES, requireAuthPage } from "@/lib/auth/server-guard";

export default async function AdminPersistentShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profil } = await requireAuthPage({
    allowedRoles: ADMIN_ROLES,
    currentPath: "/admin",
  });

  const sekolahObj = Array.isArray(profil.sekolah)
    ? profil.sekolah[0]
    : profil.sekolah;

  return (
    <AdminAppShell
      adminProfile={{
        id: profil.id,
        nama_lengkap:
          profil.nama_lengkap || user.email?.split("@")[0] || "Admin Sekolah",
        email: user.email || "admin@smkmuh1.sch.id",
        foto_url: profil.foto_url || null,
        peran: profil.peran,
        sekolahNama: sekolahObj?.nama || "SMK Muhammadiyah 1",
      }}
    >
      {children}
    </AdminAppShell>
  );
}
