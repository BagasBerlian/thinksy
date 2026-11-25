export async function autoClaimMisi(
  _adminDb: any,
  _siswaId: string,
  _judulKeyword: string
): Promise<{ claimed: boolean; poinDitambahkan: number; poinTotal: number }> {
  // Sesuai modul MVP Handbook §7: Dilarang gamifikasi (leaderboard, poin, streak, badge).
  return { claimed: false, poinDitambahkan: 0, poinTotal: 0 };
}
