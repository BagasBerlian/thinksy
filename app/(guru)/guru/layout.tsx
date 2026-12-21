import GuruAppShell from "@/components/guru/GuruAppShell";
import { requireAuthPage, STAFF_ROLES } from "@/lib/auth/server-guard";
import { getMapelsByTeacherFromDb } from "@/lib/guru-mapel-db";

export default async function GuruPersistentShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profil } = await requireAuthPage({
    allowedRoles: STAFF_ROLES,
    currentPath: "/guru",
  });

  const sekolahObj = Array.isArray(profil.sekolah)
    ? profil.sekolah[0]
    : profil.sekolah;

  let initialClasses: any[] = [];
  let initialArchivedIds: string[] = [];
  try {
    const dbResult = await getMapelsByTeacherFromDb(profil.id);
    initialClasses = dbResult.allClasses;
    initialArchivedIds = dbResult.archivedClassIds;
  } catch (err) {
    console.warn("[GURU SHELL SSR MAPEL ERROR]", err);
  }

  return (
    <GuruAppShell
      teacherProfile={{
        id: profil.id,
        nama_lengkap:
          profil.nama_lengkap ||
          user.email?.split("@")[0] ||
          "Pendidik Thinksy",
        email: user.email || "",
        foto_url: profil.foto_url || "/images/foto-guru.jpg",
        peran: profil.peran,
        sekolahNama: sekolahObj?.nama || "SMK Muhammadiyah 1",
      }}
      initialClasses={initialClasses}
      initialArchivedIds={initialArchivedIds}
    >
      {children}
    </GuruAppShell>
  );
}
