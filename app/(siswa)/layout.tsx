import { requireAuthPage, STUDENT_ROLES } from "@/lib/auth/server-guard";

export default async function SiswaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAuthPage({ allowedRoles: STUDENT_ROLES });
  return <>{children}</>;
}
