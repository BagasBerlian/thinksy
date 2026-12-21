"use client";

import { useState, useEffect } from "react";
import AdminTopBar from "@/components/admin/AdminTopBar";
import AdminSidebar, { AdminNavView } from "@/components/admin/AdminSidebar";
import AdminDashboardHomeView from "@/components/admin/AdminDashboardHomeView";
import AdminDataSiswaView from "@/components/admin/AdminDataSiswaView";
import AdminDataGuruView from "@/components/admin/AdminDataGuruView";
import { Calendar, Layers, Settings } from "lucide-react";

interface AdminProfileProps {
  id: string;
  nama_lengkap: string;
  email: string;
  foto_url?: string | null;
  peran: string;
  sekolahNama?: string;
}

const EMPTY_VIEW_META: Record<
  "calendar" | "management_class" | "pengaturan",
  {
    title: string;
    subtitle: string;
    icon: typeof Calendar;
  }
> = {
  calendar: {
    title: "Calendar",
    subtitle: "Kalender akademik & agenda sekolah (siap didetailkan).",
    icon: Calendar,
  },
  management_class: {
    title: "Management Class",
    subtitle: "Pengelolaan kelas sekolah (siap didetailkan).",
    icon: Layers,
  },
  pengaturan: {
    title: "Pengaturan",
    subtitle: "Pengaturan sistem admin sekolah (siap didetailkan).",
    icon: Settings,
  },
};

export default function AdminDashboardClient({
  adminProfile,
}: {
  adminProfile: AdminProfileProps;
}) {
  const [activeView, setActiveView] = useState<AdminNavView>("dashboard");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
    }
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans">
      <AdminTopBar
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        adminName={adminProfile.nama_lengkap}
        adminEmail={adminProfile.email}
        adminPhoto={adminProfile.foto_url}
        adminRoleLabel="Admin Sekolah"
        schoolName={adminProfile.sekolahNama || "SMK Muhammadiyah 1"}
      />

      <div className="flex pt-16 min-h-screen">
        <AdminSidebar
          isOpen={isSidebarOpen}
          activeView={activeView}
          onSelectView={(v) => setActiveView(v)}
          onCloseMobile={() => setIsSidebarOpen(false)}
        />

        {isSidebarOpen && (
          <div
            className="w-68 sm:w-72 shrink-0 hidden lg:block pointer-events-none"
            aria-hidden="true"
          />
        )}

        {isSidebarOpen && (
          <div
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 top-16 bg-black/40 z-20 lg:hidden backdrop-blur-xs transition-opacity cursor-pointer"
            aria-hidden="true"
          />
        )}

        <main className="flex-1 min-w-0 px-3 sm:px-6 pt-5 pb-20 max-w-7xl mx-auto">
          {activeView === "dashboard" ? (
            <AdminDashboardHomeView
              schoolNameFallback={adminProfile.sekolahNama || "SMK Muhammadiyah 1"}
              onNavigateView={(v) => setActiveView(v)}
            />
          ) : activeView === "data_siswa" ? (
            <AdminDataSiswaView />
          ) : activeView === "data_guru" ? (
            <AdminDataGuruView />
          ) : (
            (() => {
              const currentMeta = EMPTY_VIEW_META[activeView];
              const ActiveIcon = currentMeta.icon;
              return (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-2xs">
                    <h1 className="text-2xl font-black text-[#0F172A] tracking-tight">
                      {currentMeta.title}
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
                      {currentMeta.subtitle}
                    </p>
                  </div>

                  <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-12 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                      <ActiveIcon className="w-6 h-6" />
                    </div>
                    <h2 className="text-sm font-bold text-slate-700">
                      Halaman {currentMeta.title} Masih Kosong
                    </h2>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Kerangka menu {currentMeta.title} sudah siap dan akan diisi sesuai kebutuhan Anda.
                    </p>
                  </div>
                </div>
              );
            })()
          )}
        </main>
      </div>
    </div>
  );
}
