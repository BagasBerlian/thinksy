import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDashboardPathForRole, isStaffRole } from "@/lib/auth/server-guard";
import { getDefaultMonthStr, getGuruRekapanData } from "@/lib/rekapan-service";
import RekapanClient from "./RekapanClient";

export default async function GuruRekapanPage() {
  const supabase = await createClient();
  const adminDb = createAdminClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/masuk");
  }

  const { data: profil } = await adminDb
    .from("profil")
    .select("id, peran, sekolah_id")
    .eq("id", user.id)
    .maybeSingle();

  if (!profil) {
    redirect("/masuk?error=belum_terdaftar");
  }

  if (!isStaffRole(profil.peran)) {
    redirect(getDashboardPathForRole(profil.peran));
  }

  const initialData = await getGuruRekapanData({
    sekolahId: profil.sekolah_id || null,
    month: getDefaultMonthStr(),
  });

  return <RekapanClient initialData={initialData} />;
}
