"use client";

import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Calendar,
  Users,
  ChevronDown,
  ChevronUp,
  Plus,
  UserCheck,
  Layers,
  FileSpreadsheet,
} from "lucide-react";

export type GuruClassroomViewMode =
  | "home"
  | "calendar"
  | "kelola_siswa"
  | "presensi"
  | "ujian"
  | "rekapan"
  | "matematika"
  | string;

export interface SidebarClassItem {
  id: string;
  name: string;
  themeColor?: string;
  subjectCode?: string;
}

interface GuruClassroomSidebarProps {
  isOpen?: boolean;
  isDesktopOpen?: boolean;
  isMobileOpen?: boolean;
  activeView?: GuruClassroomViewMode;
  onSelectView?: (view: GuruClassroomViewMode) => void;
  onNavigateRoute?: (view: GuruClassroomViewMode, targetHref: string) => void;
  classes?: SidebarClassItem[];
  archivedCount?: number;
  onCreateClassClick?: () => void;
  className?: string;
  onCloseMobile?: () => void;
}

export default function GuruClassroomSidebar({
  isOpen = true,
  isDesktopOpen,
  isMobileOpen,
  activeView,
  onSelectView,
  onNavigateRoute,
  classes: classesProp,
  onCreateClassClick,
  onCloseMobile,
}: GuruClassroomSidebarProps) {
  const pathname = usePathname() || "";
  const router = useRouter();
  const [isTeachingOpen, setIsTeachingOpen] = useState(true);

  // Muat daftar mapel milik guru yang login dari server (tanpa fallback hardcoded milik guru lain)
  const [internalClasses, setInternalClasses] = useState<SidebarClassItem[]>(() =>
    classesProp !== undefined ? classesProp : []
  );

  useEffect(() => {
    if (classesProp !== undefined) {
      setInternalClasses(classesProp);
      return;
    }

    let cancelled = false;
    const loadFromServer = async () => {
      try {
        const res = await fetch("/api/classroom/classes");
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.classes)) {
          setInternalClasses(data.classes);
        }
      } catch {}
    };

    loadFromServer();
    window.addEventListener("thinksy_guru_classes_updated", loadFromServer);
    window.addEventListener("thinksy_class_created", loadFromServer);

    return () => {
      cancelled = true;
      window.removeEventListener("thinksy_guru_classes_updated", loadFromServer);
      window.removeEventListener("thinksy_class_created", loadFromServer);
    };
  }, [classesProp]);

  const displayClasses = classesProp !== undefined ? classesProp : internalClasses;
  const usesResponsiveShell =
    isDesktopOpen !== undefined || isMobileOpen !== undefined;

  if (!usesResponsiveShell && !isOpen) return null;

  const responsiveVisibilityClass = usesResponsiveShell
    ? `${isMobileOpen ? "flex" : "hidden"} ${
        isDesktopOpen !== false ? "lg:flex" : "lg:hidden"
      }`
    : "flex";

  // Penentuan menu aktif secara MUTUALLY EXCLUSIVE (Hanya tepat 1 item yang boleh aktif / biru)
  const currentActive = (() => {
    // 1. Jika prop activeView eksplisit dikirim oleh Persistent App Shell (termasuk optimistic pendingView saat transisi)
    if (activeView) {
      if (activeView === "matematika") return "mat-8";
      return activeView;
    }

    // 2. Rute halaman mandiri terpisah
    if (pathname.startsWith("/guru/siswa")) return "kelola_siswa";
    if (pathname.startsWith("/guru/rekapan")) return "rekapan";
    if (pathname.startsWith("/guru/ujian")) return "ujian";

    // 3. Fallback jika activeView tidak di-pass (misal akses URL /guru secara langsung)
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const v = sp.get("view") || sp.get("tab") || sp.get("class");
      if (v) {
        if (v === "manajemen_siswa") return "presensi";
        if (v === "matematika") return "mat-8";
        return v;
      }
    }

    return "home";
  })();

  // Status aktif eksklusif - tidak akan pernah menumpuk lebih dari 1
  const isHome = currentActive === "home";
  const isCalendar = currentActive === "calendar";
  const isKelolaSiswa = currentActive === "kelola_siswa";
  const isPresensi = currentActive === "presensi";
  const isUjian = currentActive === "ujian";
  const isRekapan = currentActive === "rekapan";
  const isClassSelected = (clsId: string) => currentActive === clsId;

  const closeMobileOnly = () => {
    if (!onCloseMobile) return;
    if (usesResponsiveShell) {
      onCloseMobile();
    } else if (typeof window !== "undefined" && window.innerWidth < 1024) {
      onCloseMobile();
    }
  };

  const handleNavigate = (view: GuruClassroomViewMode, targetHref: string) => {
    closeMobileOnly();

    if (onNavigateRoute) {
      onNavigateRoute(view, targetHref);
      return;
    }

    // Rute halaman mandiri terpisah (Kelola Siswa, Rekapan, Ujian) - langsung navigasi 1 kali klik!
    const isStandaloneRoute =
      targetHref.startsWith("/guru/siswa") ||
      targetHref.startsWith("/guru/rekapan") ||
      targetHref.startsWith("/guru/ujian");

    if (isStandaloneRoute) {
      router.push(targetHref);
      return;
    }

    // Jika sedang berada di /guru dan ada handler internal onSelectView
    if (pathname === "/guru" && onSelectView) {
      onSelectView(view);
    } else {
      router.push(targetHref);
    }
  };

  return (
    <aside
      className={`fixed top-16 left-0 bottom-0 w-68 sm:w-72 bg-white border-r border-slate-200/80 z-30 ${responsiveVisibilityClass} flex-col py-3 select-none overflow-y-auto shadow-lg lg:shadow-none`}
    >
      <div className="space-y-1">
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => handleNavigate("home", "/guru")}
          className={`w-full flex items-center gap-4 px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
            isHome
              ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
              : "text-[#444746] hover:bg-slate-100/80"
          }`}
        >
          <Home
            className={`w-5 h-5 shrink-0 ${
              isHome ? "text-[#041E49]" : "text-[#444746]"
            }`}
          />
          <span>Home</span>
        </button>

        {/* 2. Calendar */}
        <button
          type="button"
          onClick={() => handleNavigate("calendar", "/guru?view=calendar")}
          className={`w-full flex items-center gap-4 px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
            isCalendar
              ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
              : "text-[#444746] hover:bg-slate-100/80"
          }`}
        >
          <Calendar
            className={`w-5 h-5 shrink-0 ${
              isCalendar ? "text-[#041E49]" : "text-[#444746]"
            }`}
          />
          <span>Calendar</span>
        </button>

        {/* 3. Kelola Siswa (Realtime Badge) */}
        <button
          type="button"
          onClick={() => handleNavigate("kelola_siswa", "/guru/siswa")}
          className={`w-full flex items-center justify-between px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
            isKelolaSiswa
              ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
              : "text-[#444746] hover:bg-slate-100/80"
          }`}
        >
          <div className="flex items-center gap-4 min-w-0">
            <Users
              className={`w-5 h-5 shrink-0 ${
                isKelolaSiswa ? "text-[#041E49]" : "text-[#444746]"
              }`}
            />
            <span className="truncate">Kelola Siswa</span>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#E8F0FE] text-[#1967D2] shrink-0">
            Realtime
          </span>
        </button>

        {/* 4. Atur Presensi Siswa (Harian Badge) */}
        <button
          type="button"
          onClick={() => handleNavigate("presensi", "/guru?view=presensi")}
          className={`w-full flex items-center justify-between px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
            isPresensi
              ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
              : "text-[#444746] hover:bg-slate-100/80"
          }`}
        >
          <div className="flex items-center gap-4 min-w-0">
            <UserCheck
              className={`w-5 h-5 shrink-0 ${
                isPresensi ? "text-[#041E49]" : "text-[#444746]"
              }`}
            />
            <span className="truncate">Atur Presensi Siswa</span>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#E6F4EA] text-[#137333] shrink-0">
            Harian
          </span>
        </button>

        {/* 5. Kelola CBT (Ujian Badge) */}
        <button
          type="button"
          onClick={() => handleNavigate("ujian", "/guru/ujian")}
          className={`w-full flex items-center justify-between px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
            isUjian
              ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
              : "text-[#444746] hover:bg-slate-100/80"
          }`}
        >
          <div className="flex items-center gap-4 min-w-0">
            <Layers
              className={`w-5 h-5 shrink-0 ${
                isUjian ? "text-[#041E49]" : "text-[#444746]"
              }`}
            />
            <span className="truncate">Kelola CBT</span>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#FCE8E6] text-[#C5221F] shrink-0">
            Ujian
          </span>
        </button>

        {/* 6. Teaching Section (Accordion) */}
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setIsTeachingOpen((prev) => !prev)}
            className="w-full flex items-center justify-between px-6 py-3 rounded-r-full mr-3 text-sm font-medium text-[#444746] hover:bg-slate-100/80 transition cursor-pointer text-left"
          >
            <div className="flex items-center gap-4 min-w-0">
              <Users className="w-5 h-5 text-[#444746] shrink-0" />
              <span className="font-medium text-slate-800">Teaching</span>
            </div>
            {isTeachingOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {/* Sub-items when Teaching is expanded */}
          {isTeachingOpen && (
            <div className="space-y-1 pt-0.5">
              {/* Daftar Mapel milik guru dari database */}
              {displayClasses.length === 0 ? (
                <div className="pl-12 pr-6 py-2 text-[11px] text-slate-400 italic">
                  Belum ada mapel yang dibuat
                </div>
              ) : (
                displayClasses.map((cls) => {
                  const isSelected = isClassSelected(cls.id);
                  const initial = cls.name.charAt(0).toUpperCase() || "M";

                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => handleNavigate(cls.id, `/guru?class=${cls.id}`)}
                      className={`w-full flex items-center gap-3.5 pl-12 pr-6 py-2.5 rounded-r-full mr-3 text-sm transition cursor-pointer text-left ${
                        isSelected
                          ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
                          : "text-[#444746] hover:bg-slate-100/80 font-medium"
                      }`}
                    >
                      <div
                        className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 text-white shadow-xs"
                        style={{
                          backgroundColor: cls.themeColor || "#1967D2",
                        }}
                      >
                        {initial}
                      </div>
                      <span className="truncate">{cls.name}</span>
                    </button>
                  );
                })
              )}

              {/* + Buat Kelas Baru */}
              <button
                type="button"
                onClick={() => {
                  closeMobileOnly();
                  if (onCreateClassClick) {
                    onCreateClassClick();
                  } else {
                    router.push("/guru?action=create_class");
                  }
                }}
                className="w-full flex items-center gap-3 pl-12 pr-6 py-2.5 rounded-r-full mr-3 text-xs font-semibold text-[#0B57D0] hover:bg-blue-50/70 transition cursor-pointer text-left"
              >
                <Plus className="w-4 h-4 shrink-0 text-[#0B57D0]" />
                <span>Buat Mapel Baru</span>
              </button>
            </div>
          )}
        </div>

        {/* 7. Rekapan (Buku Raport & Rekap Nilai Tahunan Siswa Terintegrasi Supabase) */}
        <button
          type="button"
          onClick={() => handleNavigate("rekapan", "/guru/rekapan")}
          className={`w-full flex items-center justify-between px-6 py-3 rounded-r-full mr-3 text-sm font-medium transition cursor-pointer text-left ${
            isRekapan
              ? "bg-[#D3E3FD] text-[#041E49] font-semibold"
              : "text-[#444746] hover:bg-slate-100/80"
          }`}
        >
          <div className="flex items-center gap-4 min-w-0">
            <FileSpreadsheet
              className={`w-5 h-5 shrink-0 ${
                isRekapan ? "text-[#041E49]" : "text-[#444746]"
              }`}
            />
            <span className="truncate">Rekapan</span>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
            Nilai & Absen
          </span>
        </button>
      </div>
    </aside>
  );
}
