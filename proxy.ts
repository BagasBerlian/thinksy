import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  getDashboardPathForRole,
  isAdminRole,
  isSafeInternalRedirect,
  isStaffRole,
} from "@/lib/auth/server-guard";

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    const pathname = request.nextUrl.pathname;
    if (pathname !== "/masuk" && pathname !== "/daftar" && !pathname.startsWith("/api/")) {
      const url = request.nextUrl.clone();
      url.pathname = "/masuk";
      return NextResponse.redirect(url);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const search = request.nextUrl.search;
  const isAuthPage = pathname === "/masuk" || pathname === "/daftar";
  const isApiRoute = pathname.startsWith("/api/");
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isGuruRoute =
    pathname === "/guru" ||
    pathname.startsWith("/guru/") ||
    pathname === "/buat-soal" ||
    pathname.startsWith("/buat-soal/");

  const redirectWithSupabaseCookies = (targetPathname: string, query?: Record<string, string>) => {
    const url = request.nextUrl.clone();
    url.pathname = targetPathname;
    url.search = "";
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        url.searchParams.set(k, v);
      }
    }
    const res = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach((c) => {
      res.cookies.set(c);
    });
    return res;
  };

  // 1. Perangkat / user yang belum pernah login wajib langsung diarahkan paksa ke /masuk
  if (!user) {
    if (isAuthPage || isApiRoute) {
      return supabaseResponse;
    }

    const fullPath = `${pathname}${search || ""}`;
    const query =
      pathname !== "/" && isSafeInternalRedirect(fullPath)
        ? { redirect: fullPath }
        : undefined;

    const res = redirectWithSupabaseCookies("/masuk", query);
    res.cookies.delete("user_role");
    return res;
  }

  // 2. User memiliki session Supabase: wajib verifikasi apakah sudah terdaftar resmi di tabel `profil`
  if (isApiRoute) {
    return supabaseResponse;
  }

  const { data: profil } = await supabase
    .from("profil")
    .select("id, peran")
    .eq("id", user.id)
    .maybeSingle();

  // Jika user auth belum memiliki profil resmi di database → tolak akses dashboard
  if (!profil) {
    if (pathname === "/daftar") {
      return supabaseResponse;
    }

    await supabase.auth.signOut();
    const res = redirectWithSupabaseCookies("/masuk", { error: "belum_terdaftar" });
    res.cookies.delete("user_role");
    return res;
  }

  // 3. Sinkronkan cookie peran terikat user.id dari database (single source of truth)
  const peran = profil.peran || "siswa";
  const expectedCookie = `${user.id}:${peran}`;
  const currentCookie = request.cookies.get("user_role")?.value;

  if (currentCookie !== expectedCookie) {
    supabaseResponse.cookies.set("user_role", expectedCookie, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24,
      path: "/",
    });
  }

  const targetDashboard = getDashboardPathForRole(peran);

  // 4. User sudah login & terdaftar tapi mengakses /masuk atau /daftar → arahkan ke dashboard perannya
  // (kecuali saat /masuk sedang membawa ?code= OAuth untuk PKCE exchange)
  if (isAuthPage && !(pathname === "/masuk" && request.nextUrl.searchParams.has("code"))) {
    return redirectWithSupabaseCookies(targetDashboard);
  }

  // 5. Isolasi ketat peran Admin vs Guru vs Siswa
  if (isAdminRoute && !isAdminRole(peran)) {
    return redirectWithSupabaseCookies(targetDashboard);
  }

  if (!isAdminRoute && isAdminRole(peran)) {
    return redirectWithSupabaseCookies("/admin");
  }

  if (isGuruRoute && !isStaffRole(peran)) {
    return redirectWithSupabaseCookies(targetDashboard);
  }

  if (!isGuruRoute && isStaffRole(peran)) {
    return redirectWithSupabaseCookies("/guru");
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
