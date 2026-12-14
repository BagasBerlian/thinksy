import { requireAuthPage, STAFF_ROLES } from "@/lib/auth/server-guard";

export default async function GuruProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAuthPage({ allowedRoles: STAFF_ROLES });
  return <>{children}</>;
}
