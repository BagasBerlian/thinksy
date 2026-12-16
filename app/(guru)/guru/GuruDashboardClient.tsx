"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import GuruClassroomTopBar from "@/components/guru/classroom/GuruClassroomTopBar";
import GuruClassroomSidebar, {
  GuruClassroomViewMode,
} from "@/components/guru/classroom/GuruClassroomSidebar";
import ManagementKelasTabScreen from "@/components/guru/ManagementKelasTabScreen";
import GuruClassroomHomeView from "@/components/guru/classroom/GuruClassroomHomeView";
import GuruClassroomCalendarView from "@/components/guru/classroom/GuruClassroomCalendarView";
import GuruClassroomArchivedView from "@/components/guru/classroom/GuruClassroomArchivedView";
import GuruClassroomPresensiView from "@/components/guru/classroom/GuruClassroomPresensiView";
import CreateClassModal, {
  NewClassData,
} from "@/components/guru/classroom/CreateClassModal";
import { notifyClassUpdated } from "@/lib/classroom-sync";
import {
  Settings,
  Check,
} from "lucide-react";

export interface TeacherProfileProps {
  id: string;
  nama_lengkap: string;
  email: string;
  foto_url?: string | null;
  peran?: string;
  sekolahNama?: string;
}

export default function GuruDashboardClient({
  teacherProfile,
  initialClasses,
  initialArchivedIds,
}: {
  teacherProfile?: TeacherProfileProps;
  initialClasses?: any[];
  initialArchivedIds?: string[];
}) {
  const teacherId = teacherProfile?.id || "";
  const teacherName = teacherProfile?.nama_lengkap || "Pendidik Thinksy";
  const teacherEmail = teacherProfile?.email || "guru@sekolah.sch.id";
  const teacherPhoto = teacherProfile?.foto_url || "/images/foto-guru.jpg";
  const schoolName = teacherProfile?.sekolahNama || "SMK Muhammadiyah 1";
  const teacherRole = "Wali Kelas & Guru Pengampu";

  const guruClassesStorageKey = teacherId ? `thinksy_guru_classes_${teacherId}` : null;
  const archivedClassesStorageKey = teacherId ? `thinksy_archived_classes_${teacherId}` : null;

  // State Mapel yang dibuat & diampu oleh Guru ini (bersumber dari Supabase)
  const [classes, setClasses] = useState<any[]>(() => {
    if (Array.isArray(initialClasses)) return initialClasses;
    return [];
  });

  // State Mapel yang diarsipkan milik guru ini
  const [archivedClassIds, setArchivedClassIds] = useState<string[]>(() => {
    if (Array.isArray(initialArchivedIds)) return initialArchivedIds;
    return [];
  });

  // Sinkronkan data mapel milik guru ini dari server Supabase saat dimuat
  useEffect(() => {
    try {
      // Hapus cache global lama agar tidak bocor antar akun guru
      localStorage.removeItem("thinksy_guru_classes");
      localStorage.removeItem("thinksy_archived_classes");
      if (guruClassesStorageKey) {
        localStorage.setItem(guruClassesStorageKey, JSON.stringify(initialClasses || []));
      }
      if (archivedClassesStorageKey) {
        localStorage.setItem(archivedClassesStorageKey, JSON.stringify(initialArchivedIds || []));
      }
    } catch {}

    async function syncClassesFromServer() {
      try {
        const res = await fetch("/api/classroom/classes");
        if (res.ok) {
          const data = await res.json();
          const serverAll = [
            ...(Array.isArray(data.classes) ? data.classes : []),
            ...(Array.isArray(data.archivedClasses) ? data.archivedClasses : []),
          ];
          const serverArchived: string[] = Array.isArray(data.archivedClassIds)
            ? data.archivedClassIds
            : [];

          setArchivedClassIds(serverArchived);
          setClasses(serverAll);

          try {
            if (guruClassesStorageKey) {
              localStorage.setItem(guruClassesStorageKey, JSON.stringify(serverAll));
            }
            if (archivedClassesStorageKey) {
              localStorage.setItem(archivedClassesStorageKey, JSON.stringify(serverArchived));
            }
          } catch {}
          notifyClassUpdated();
        }
      } catch (err) {
        console.warn("[GURU SYNC CLASSES ERROR]", err);
      }
    }
    syncClassesFromServer();
  }, [guruClassesStorageKey, archivedClassesStorageKey, initialClasses, initialArchivedIds]);

  const [activeClassId, setActiveClassId] = useState<string>(
    () => (initialClasses || []).find((c) => !(initialArchivedIds || []).includes(c.id))?.id || ""
  );
  const [isCreateClassModalOpen, setIsCreateClassModalOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const handleArchiveClass = async (classId: string) => {
    const cleanId = (classId || "").toLowerCase();

    // 1. Pindahkan ke state arsip guru (masuk ke menu Arsip Mapel)
    setArchivedClassIds((prev) => {
      const updated = Array.from(new Set([...prev, classId]));
      try {
        if (archivedClassesStorageKey) {
          localStorage.setItem(archivedClassesStorageKey, JSON.stringify(updated));
        }
      } catch {}
      return updated;
    });

    // 2. Kirim update ke server API agar dicatat ke database (`kelas_aktif_mapel.is_archived = true`)
    try {
      await fetch("/api/classroom/classes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "archive", classId }),
      });
      notifyClassUpdated();
    } catch (err) {
      console.warn("[GURU ARCHIVE CLASS ERROR]", err);
    }

    // 3. DI DASHBOARD SISWA: Cabut kelas ini seketika dari display siswa
    try {
      const joinedStr = localStorage.getItem("thinksy_joined_classes");
      if (joinedStr) {
        const joined = JSON.parse(joinedStr);
        if (Array.isArray(joined)) {
          const filtered = joined.filter(
            (c: any) =>
              c.id?.toLowerCase() !== cleanId &&
              c.kode_kelas?.toLowerCase() !== cleanId &&
              c.subjectCode?.toLowerCase() !== cleanId &&
              !c.nama_kelas?.toLowerCase().includes(cleanId)
          );
          localStorage.setItem("thinksy_joined_classes", JSON.stringify(filtered));
          localStorage.setItem("thinksy_permanent_classes", JSON.stringify(filtered));
        }
      }
      // Broadcast storage event untuk tab siswa lain di browser yang sama
      localStorage.setItem(
        "thinksy_class_archived_event",
        JSON.stringify({ classId, timestamp: Date.now() })
      );
    } catch {}

    // 4. Dispatch custom window event
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("thinksy_class_archived", { detail: { classId } })
      );
      window.dispatchEvent(
        new CustomEvent("thinksy_class_left", { detail: { classId } })
      );
    }

    setSuccessToast("Mapel di-unenroll ke Arsip Mapel. Nilai kuis, ulangan, dan ujian mapel disembunyikan sementara (presensi sekolah tetap terjaga).");
    setTimeout(() => setSuccessToast(null), 4000);
  };

  const handleRestoreClass = async (classId: string) => {
    setArchivedClassIds((prev) => {
      const updated = prev.filter((id) => id !== classId);
      try {
        if (archivedClassesStorageKey) {
          localStorage.setItem(archivedClassesStorageKey, JSON.stringify(updated));
        }
      } catch {}
      return updated;
    });

    try {
      await fetch("/api/classroom/classes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", classId }),
      });
      notifyClassUpdated();
    } catch (err) {
      console.warn("[GURU RESTORE CLASS ERROR]", err);
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("thinksy_class_restored", { detail: { classId } })
      );
      try {
        localStorage.setItem(
          "thinksy_class_restored_event",
          JSON.stringify({ classId, timestamp: Date.now() })
        );
      } catch {}
    }

    setSuccessToast("Mapel berhasil dipulihkan ke daftar Teaching aktif.");
    setTimeout(() => setSuccessToast(null), 4000);
  };

  const handleDeleteClass = async (classId: string) => {
    const cleanId = (classId || "").toLowerCase();
    const updatedClasses = classes.filter(
      (c) =>
        c.id?.toLowerCase() !== cleanId &&
        c.kode_kelas?.toLowerCase() !== cleanId &&
        c.subjectCode?.toLowerCase() !== cleanId
    );
    setClasses(updatedClasses);
    try {
      if (guruClassesStorageKey) {
        localStorage.setItem(guruClassesStorageKey, JSON.stringify(updatedClasses));
      }
    } catch {}

    setArchivedClassIds((prev) => {
      const updated = prev.filter(
        (id) =>
          id?.toLowerCase() !== cleanId &&
          !cleanId.includes(id?.toLowerCase())
      );
      try {
        if (archivedClassesStorageKey) {
          localStorage.setItem(archivedClassesStorageKey, JSON.stringify(updated));
        }
      } catch {}
      return updated;
    });

    // 2. Kirim request DELETE ke server API agar dihapus dari classes_registry.json & dicatat di deleted_classes.json
    try {
      await fetch(`/api/classroom/classes?id=${encodeURIComponent(classId)}`, {
        method: "DELETE",
      });
    } catch (err) {
      console.warn("[GURU DELETE CLASS ERROR]", err);
    }

    // 3. Bersihkan cache siswa jika di browser yang sama
    try {
      const joinedStr = localStorage.getItem("thinksy_joined_classes");
      if (joinedStr) {
        const joined = JSON.parse(joinedStr);
        if (Array.isArray(joined)) {
          const filtered = joined.filter(
            (c: any) =>
              c.id?.toLowerCase() !== cleanId &&
              c.kode_kelas?.toLowerCase() !== cleanId &&
              c.subjectCode?.toLowerCase() !== cleanId &&
              !c.nama_kelas?.toLowerCase().includes(cleanId)
          );
          localStorage.setItem("thinksy_joined_classes", JSON.stringify(filtered));
          localStorage.setItem("thinksy_permanent_classes", JSON.stringify(filtered));
        }
      }
      // Broadcast storage event untuk tab siswa lain di browser yang sama
      localStorage.setItem(
        "thinksy_class_deleted_event",
        JSON.stringify({ classId, timestamp: Date.now() })
      );
    } catch {}

    // 4. Dispatch custom window event setelah DELETE server selesai
    notifyClassUpdated();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("thinksy_class_deleted", { detail: { classId } })
      );
    }

    setSuccessToast("Mapel dan seluruh data asesmen terkait berhasil dihapus permanen (presensi sekolah tetap terjaga).");
    setTimeout(() => setSuccessToast(null), 4000);
  };

  const handleUpdateClass = async (updatedClass: any) => {
    setClasses((prev) => {
      const next = prev.map((c) => (c.id === updatedClass.id ? { ...c, ...updatedClass } : c));
      try {
        if (guruClassesStorageKey) {
          localStorage.setItem(guruClassesStorageKey, JSON.stringify(next));
        }
      } catch {}
      return next;
    });
    try {
      await fetch("/api/classroom/classes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          classId: updatedClass.id,
          updates: updatedClass,
        }),
      });
    } catch (err) {
      console.warn("[GURU UPDATE CLASS ERROR]", err);
    }
    notifyClassUpdated();
    setSuccessToast(`Banner mapel "${updatedClass.name}" berhasil diperbarui.`);
    setTimeout(() => setSuccessToast(null), 3500);
  };

  const router = useRouter();

  const [activeView, setActiveView] = useState<GuruClassroomViewMode>(() => {
    if (typeof window !== "undefined") {
      try {
        const params = new URLSearchParams(window.location.search);
        const rawTab = params.get("tab") || params.get("view");
        const classParam = params.get("class");
        if (classParam) return classParam;
        if (rawTab) {
          const tab =
            rawTab === "manajemen_siswa"
              ? "presensi"
              : rawTab === "manajemen_kelas"
              ? "home"
              : rawTab === "pengaturan"
              ? "settings"
              : rawTab;
          if (
            [
              "home",
              "calendar",
              "presensi",
              "matematika",
              "archived",
              "settings",
            ].includes(tab)
          ) {
            return tab as GuruClassroomViewMode;
          }
        }
      } catch {}
    }
    return "home";
  });

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Set initial sidebar state based on viewport width (open on desktop >= 1024px, closed on mobile/tablet)
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
    }
  }, []);

  // Sync tab from URL query if present (e.g. ?tab=home or ?view=presensi or ?class=...)
  useEffect(() => {
    const syncTabFromUrl = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const rawTab = params.get("tab") || params.get("view");
        const classParam = params.get("class");
        const actionParam = params.get("action");

        if (actionParam === "create_class") {
          setIsCreateClassModalOpen(true);
        }

        if (classParam) {
          setActiveClassId(classParam === "matematika" ? "mat-8" : classParam);
          setActiveView(classParam);
          return;
        }

        if (rawTab) {
          // Direct navigation if standalone routes are hit via query params
          if (rawTab === "kelola_siswa") {
            router.push("/guru/siswa");
            return;
          }
          if (rawTab === "rekapan") {
            router.push("/guru/rekapan");
            return;
          }
          if (rawTab === "ujian") {
            router.push("/guru/ujian");
            return;
          }

          const tab = (rawTab === "manajemen_siswa"
            ? "presensi"
            : rawTab === "manajemen_kelas" || rawTab === "to_review"
            ? "home"
            : rawTab === "pengaturan"
            ? "settings"
            : rawTab) as GuruClassroomViewMode;
          setActiveView(tab);
          if (
            tab !== "home" &&
            tab !== "calendar" &&
            tab !== "presensi" &&
            tab !== "archived" &&
            tab !== "settings"
          ) {
            setActiveClassId(tab === "matematika" ? "mat-8" : tab);
          }
        } else {
          setActiveView("home");
        }
      } catch {}
    };

    syncTabFromUrl();

    const handleHomeNavigate = () => {
      setActiveView("home");
      try {
        window.history.pushState(null, "", "/guru");
      } catch {}
    };

    window.addEventListener("popstate", syncTabFromUrl);
    window.addEventListener("guru-navigate-home", handleHomeNavigate);

    return () => {
      window.removeEventListener("popstate", syncTabFromUrl);
      window.removeEventListener("guru-navigate-home", handleHomeNavigate);
    };
  }, [router]);

  // Simpan mapel baru ke database Supabase (`kelas_aktif_mapel`) dan sinkronkan UI
  const handleCreateClass = async (newClass: NewClassData) => {
    let savedClass: any = newClass;

    try {
      const res = await fetch("/api/classroom/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newClass,
          teacherName,
          nama_guru: teacherName,
        }),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSuccessToast(resData?.error || "Gagal menyimpan mapel baru ke database.");
        setTimeout(() => setSuccessToast(null), 5000);
        return;
      }

      if (resData?.class) {
        savedClass = resData.class;
      }
    } catch (err) {
      console.warn("[CREATE CLASS DB ERROR]", err);
      setSuccessToast("Terjadi kesalahan jaringan saat menyimpan mapel ke database.");
      setTimeout(() => setSuccessToast(null), 5000);
      return;
    }

    const updated = [savedClass, ...classes.filter((c) => c.id !== savedClass.id)];
    setClasses(updated);
    setActiveClassId(savedClass.id);

    try {
      if (guruClassesStorageKey) {
        localStorage.setItem(guruClassesStorageKey, JSON.stringify(updated));
      }
      // Pastikan mapel baru yang dibuat memiliki daftar bab kosong terlebih dahulu (0 bab)
      localStorage.setItem(`thinksy_class_babs_${savedClass.id}`, JSON.stringify([]));

      notifyClassUpdated();
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("thinksy_class_created", { detail: { classItem: savedClass } })
        );
      }

      // Registrasikan token ke shared storage lokal agar siswa langsung bisa bergabung
      const existingTokens = JSON.parse(
        localStorage.getItem("thinksy_registered_class_codes") || "{}"
      );
      const tokenKey = String(savedClass.subjectCode || newClass.subjectCode).toLowerCase();
      existingTokens[tokenKey] = {
        id: savedClass.id,
        nama_kelas: savedClass.name,
        nama_guru: teacherName,
        mata_pelajaran: savedClass.mapel,
        ruang: savedClass.room,
        kode_kelas: tokenKey,
        banner_color: savedClass.themeColor,
        banner_pattern: savedClass.bannerIllustration || "science",
        bannerPhotoUrl: savedClass.bannerPhotoUrl || "",
        bgGradient: savedClass.bgGradient,
      };
      localStorage.setItem(
        "thinksy_registered_class_codes",
        JSON.stringify(existingTokens)
      );
    } catch {}

    // Notifikasi sukses
    const tokenDisplay = String(savedClass.subjectCode || newClass.subjectCode).toUpperCase();
    setSuccessToast(
      `Mapel "${savedClass.name}" berhasil disimpan ke database dengan Token: ${tokenDisplay}!`
    );
    setTimeout(() => setSuccessToast(null), 5000);

    // Langsung arahkan guru ke mapel baru tersebut
    handleSelectView(savedClass.id);
  };

  const handleSelectView = (view: GuruClassroomViewMode) => {
    // Rute mandiri terpisah harus selalu diarahkan via router.push langsung!
    if (view === "kelola_siswa") {
      router.push("/guru/siswa");
      return;
    }
    if (view === "rekapan") {
      router.push("/guru/rekapan");
      return;
    }
    if (view === "ujian") {
      router.push("/guru/ujian");
      return;
    }

    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setIsSidebarOpen(false);
    }

    setActiveView(view);
    if (
      view !== "home" &&
      view !== "calendar" &&
      view !== "presensi" &&
      view !== "archived" &&
      view !== "settings"
    ) {
      setActiveClassId(view === "matematika" ? "mat-8" : view);
    }
    try {
      const url = new URL(window.location.href);
      if (view === "home") {
        url.search = "";
      } else if (classes.some((c) => c.id === view)) {
        url.search = `?class=${view}`;
      } else {
        url.search = `?view=${view}`;
      }
      window.history.pushState(null, "", url.toString());
    } catch {}
  };

  return (
    <div className="min-h-screen bg-[#F8FAFD] text-slate-900 font-sans transition-colors duration-200">
      {/* Toast Notifikasi Berhasil */}
      {successToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#041E49] text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-blue-400/30 animate-in slide-in-from-bottom duration-200">
          <div className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
            <Check className="w-4 h-4 stroke-[3]" />
          </div>
          <span className="text-xs sm:text-sm font-semibold">{successToast}</span>
        </div>
      )}

      {/* 1. GOOGLE CLASSROOM TOP BAR (Identik dengan Dashboard Siswa) */}
      <GuruClassroomTopBar
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        teacherName={teacherName}
        teacherEmail={teacherEmail}
        teacherPhoto={teacherPhoto}
        teacherRole={teacherRole}
        schoolName={schoolName}
        onOpenCreateClass={() => setIsCreateClassModalOpen(true)}
        onOpenCreateTask={() => {
          if (activeClassId) {
            handleSelectView(activeClassId);
          } else {
            setIsCreateClassModalOpen(true);
          }
        }}
        onOpenHelp={() => handleSelectView("settings")}
      />

      {/* 2. BODY WITH GOOGLE CLASSROOM SIDEBAR & MAIN CANVAS */}
      <div className="flex pt-16 min-h-screen">
        {/* Left Sidebar (Menampilkan semua kelas yang diampu secara dinamis) */}
        <GuruClassroomSidebar
          isOpen={isSidebarOpen}
          activeView={activeView}
          onSelectView={handleSelectView}
          classes={classes.filter((c) => !archivedClassIds.includes(c.id))}
          onCreateClassClick={() => setIsCreateClassModalOpen(true)}
          onCloseMobile={() => setIsSidebarOpen(false)}
        />

        {/* Desktop Spacer for Fixed Sidebar (Laptop & Desktop >= 1024px) */}
        {isSidebarOpen && (
          <div
            className="w-68 sm:w-72 shrink-0 hidden lg:block pointer-events-none"
            aria-hidden="true"
          />
        )}

        {/* Mobile & Tablet Backdrop Overlay (< 1024px: HP & iPad portrait) */}
        {isSidebarOpen && (
          <div
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 top-16 bg-black/40 z-20 lg:hidden backdrop-blur-xs transition-opacity cursor-pointer"
            aria-hidden="true"
          />
        )}

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 px-3 sm:px-6 pt-3.5 pb-20 max-w-7xl mx-auto">
          {activeView === "home" ? (
            <GuruClassroomHomeView
              classes={classes}
              archivedClassIds={archivedClassIds}
              onArchiveClass={handleArchiveClass}
              onDeleteClass={handleDeleteClass}
              onViewArchived={() => handleSelectView("archived")}
              onOpenClass={(classId) => {
                setActiveClassId(classId);
                handleSelectView(classId);
              }}
              onOpenGrades={(classId) => {
                if (classId) setActiveClassId(classId);
                handleSelectView(classId || activeClassId);
              }}
              onCreateClassClick={() => setIsCreateClassModalOpen(true)}
              onUpdateClass={handleUpdateClass}
            />
          ) : activeView === "presensi" ? (
            /* Kelola Presensi (Normal Screen Mandiri Terpisah dari Teaching) */
            <GuruClassroomPresensiView
              onBackToTeaching={() => handleSelectView("home")}
            />
          ) : activeView === "calendar" ? (
            <GuruClassroomCalendarView
              classes={classes}
              onBackToClass={() => handleSelectView(activeClassId || "home")}
            />
          ) : activeView === "archived" ? (
            /* Archived Classes View */
            <GuruClassroomArchivedView
              archivedClasses={classes.filter((c) => archivedClassIds.includes(c.id))}
              onRestoreClass={handleRestoreClass}
              onDeleteClass={handleDeleteClass}
              onBackToTeaching={() => handleSelectView("home")}
            />
          ) : activeView === "settings" ? (
            /* Settings / Teacher Profile View */
            <div className="space-y-6 animate-in fade-in duration-150 max-w-2xl">
              <div className="flex items-center gap-3 pb-2 border-b border-slate-200/80">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-200 text-[#0B57D0] flex items-center justify-center font-bold">
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-2xl font-normal text-slate-800 font-sans tracking-tight">
                    Settings
                  </h1>
                  <p className="text-xs text-slate-500 font-medium">
                    Pengaturan akun dan notifikasi pendidik
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs space-y-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-blue-50 border-2 border-slate-200 shrink-0">
                    <img
                      src={teacherPhoto}
                      alt={teacherName}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {teacherName}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {teacherRole} • {schoolName}
                    </p>
                    <p className="text-xs text-blue-600 font-medium mt-0.5">
                      {teacherEmail}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 space-y-3 text-xs text-slate-700">
                  <div className="flex items-center justify-between">
                    <span>Notifikasi Email saat siswa mengumpulkan tugas</span>
                    <span className="font-bold text-emerald-600">Aktif</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Komentar publik di stream kelas</span>
                    <span className="font-bold text-emerald-600">Diizinkan</span>
                  </div>
                </div>
              </div>
            </div>
          ) : activeView === "kelola_siswa" || activeView === "rekapan" || activeView === "ujian" ? (
            /* Loading redirect guard - never show ManagementKelasTabScreen as false overlay */
            <div className="py-24 flex flex-col items-center justify-center text-slate-500 gap-3">
              <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
              <span className="text-sm font-medium">Mengarahkan ke halaman...</span>
            </div>
          ) : (
            /* Main Classroom View with Stream, Classwork, People, Grades */
            <ManagementKelasTabScreen
              selectedClassId={activeClassId}
              customClasses={classes}
              onNavigateView={(view) => {
                if (view === "pengaturan") handleSelectView("settings");
              }}
              onUpdateClass={handleUpdateClass}
            />
          )}
        </main>
      </div>

      {/* 3. MODAL PEMBUATAN KELAS BARU & TOKEN */}
      <CreateClassModal
        isOpen={isCreateClassModalOpen}
        onClose={() => setIsCreateClassModalOpen(false)}
        onCreateClass={handleCreateClass}
      />
    </div>
  );
}
