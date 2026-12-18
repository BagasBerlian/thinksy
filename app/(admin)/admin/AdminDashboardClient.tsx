"use client";

import { useState, useEffect, useCallback } from "react";
import AdminTopBar from "@/components/admin/AdminTopBar";
import AdminSidebar, { AdminNavView } from "@/components/admin/AdminSidebar";
import {
  Users,
  Layers,
  GraduationCap,
  Clock,
  RefreshCw,
  Search,
  UserCheck,
  CreditCard,
  Settings,
  Check,
  ArrowRight,
  Phone,
  Calendar,
  Award,
  Loader2,
  MapPin,
  Plus,
  Trash2,
} from "lucide-react";

interface AdminProfileProps {
  id: string;
  nama_lengkap: string;
  email: string;
  foto_url?: string | null;
  peran: string;
  sekolahNama?: string;
}

interface OverviewData {
  tanggal: string;
  stats: {
    totalGuru: number;
    totalKelas: number;
    totalSiswa: number;
    totalUjian: number;
    activeUjianCount: number;
    presensiHariIni: {
      hadir: number;
      izin: number;
      sakit: number;
      alpha: number;
      belumAbsen: number;
    };
  };
  kelasSummary: Array<{
    id: string;
    nama_kelas: string;
    totalSiswa: number;
    hadirHariIni: number;
  }>;
}

interface GuruItem {
  id: string;
  nama_lengkap: string;
  nip_nisn: string;
  no_wa: string;
  jenis_kelamin: string;
  foto_url: string | null;
  sekolah_nama: string;
  assigned_kelas: string[];
}

interface KelasOption {
  id: string;
  nama_kelas: string;
  total_siswa?: number;
}

interface KelasDetailData {
  tanggal: string;
  kelas: {
    id: string;
    nama_kelas: string;
    total_siswa: number;
  };
  presensi: Array<{
    siswa_id: string;
    nama_lengkap: string;
    nisn: string;
    foto_url: string | null;
    status: "hadir" | "izin" | "sakit" | "alpha" | "belum_absen";
    raw_status: string;
    waktu_masuk: string | null;
    is_terlambat?: boolean;
  }>;
  biodata: Array<{
    id: string;
    nama_lengkap: string;
    nisn: string;
    nis: string;
    jenis_kelamin: string;
    tempat_lahir: string;
    tanggal_lahir: string;
    no_wa: string;
    jurusan: string;
    tahun_ajaran: string;
    foto_url: string | null;
    poin: number;
    streak: number;
  }>;
  cbt: {
    total_sesi: number;
    exams: Array<{
      id: string;
      judul: string;
      mapel: string;
      tipe: string;
      durasi_menit: number;
      kkm: number;
      status: string;
      total_peserta_kelas: number;
      total_selesai: number;
      sessions: Array<{
        id: string;
        siswa_id: string;
        nama_siswa: string;
        nisn: string;
        status: string;
        nilai_akhir: number | null;
        dikumpulkan_pada: string | null;
      }>;
    }>;
  };
}

type KelasSubTab = "presensi" | "biodata" | "cbt" | "jadwal";

interface JadwalKelasItem {
  id: string;
  kelas_id: string;
  guru_id: string | null;
  mapel_id: string | null;
  mata_pelajaran: string;
  nama_guru: string;
  hari: string;
  jam_mulai: string;
  jam_selesai: string;
  ruangan: string;
}

export default function AdminDashboardClient({
  adminProfile,
}: {
  adminProfile: AdminProfileProps;
}) {
  const [activeView, setActiveView] = useState<AdminNavView>("home");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Overview state
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  // Kelola Guru state
  const [teachers, setTeachers] = useState<GuruItem[]>([]);
  const [availableKelasForGuru, setAvailableKelasForGuru] = useState<KelasOption[]>([]);
  const [loadingTeachers, setLoadingTeachers] = useState(false);
  const [savingTeacherId, setSavingTeacherId] = useState<string | null>(null);
  const [guruSearch, setGuruSearch] = useState("");

  // Kelola Kelas state
  const [kelasList, setKelasList] = useState<KelasOption[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState<string>("");
  const [kelasSubTab, setKelasSubTab] = useState<KelasSubTab>("presensi");
  const [kelasDetail, setKelasDetail] = useState<KelasDetailData | null>(null);
  const [loadingKelasDetail, setLoadingKelasDetail] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");

  // Jadwal Mapel & Wali Kelas state
  const [jadwalList, setJadwalList] = useState<JadwalKelasItem[]>([]);
  const [waliKelasId, setWaliKelasId] = useState<string>("");
  const [loadingJadwal, setLoadingJadwal] = useState(false);
  const [savingWaliKelas, setSavingWaliKelas] = useState(false);
  const [addingJadwal, setAddingJadwal] = useState(false);
  const [jadwalMapelSuggestions, setJadwalMapelSuggestions] = useState<
    Array<{ id: string; nama_mapel: string; guru_id: string | null }>
  >([]);
  const [newJadwalHari, setNewJadwalHari] = useState<string>("Senin");
  const [newJadwalGuruId, setNewJadwalGuruId] = useState<string>("");
  const [newJadwalMapel, setNewJadwalMapel] = useState<string>("");
  const [newJadwalJamMulai, setNewJadwalJamMulai] = useState<string>("07:30");
  const [newJadwalJamSelesai, setNewJadwalJamSelesai] = useState<string>("09:00");
  const [newJadwalRuangan, setNewJadwalRuangan] = useState<string>("Ruang Kelas");

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
    }
  }, []);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setOverview(data);
      }
    } catch (err) {
      console.warn("[ADMIN] Gagal memuat overview:", err);
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const fetchTeachers = useCallback(async () => {
    setLoadingTeachers(true);
    try {
      const res = await fetch("/api/admin/guru", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setTeachers(Array.isArray(data.teachers) ? data.teachers : []);
        setAvailableKelasForGuru(
          Array.isArray(data.availableKelas) ? data.availableKelas : []
        );
      }
    } catch (err) {
      console.warn("[ADMIN] Gagal memuat daftar guru:", err);
    } finally {
      setLoadingTeachers(false);
    }
  }, []);

  const fetchKelasList = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/kelas", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const list: KelasOption[] = Array.isArray(data.classes) ? data.classes : [];
        setKelasList(list);
        setSelectedKelasId((prev) => prev || list[0]?.id || "");
      }
    } catch (err) {
      console.warn("[ADMIN] Gagal memuat daftar kelas:", err);
    }
  }, []);

  const fetchKelasDetail = useCallback(async (kelasId: string) => {
    if (!kelasId) return;
    setLoadingKelasDetail(true);
    try {
      const res = await fetch(`/api/admin/kelas/${encodeURIComponent(kelasId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setKelasDetail(data);
      }
    } catch (err) {
      console.warn("[ADMIN] Gagal memuat detail kelas:", err);
    } finally {
      setLoadingKelasDetail(false);
    }
  }, []);

  const fetchKelasJadwal = useCallback(async (kelasId: string) => {
    if (!kelasId) return;
    setLoadingJadwal(true);
    try {
      const res = await fetch(`/api/admin/jadwal?kelasId=${encodeURIComponent(kelasId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setJadwalList(Array.isArray(data.schedules) ? data.schedules : []);
        setWaliKelasId(data.waliKelasId || "");
        if (Array.isArray(data.mapels)) {
          setJadwalMapelSuggestions(data.mapels);
        }
      }
    } catch (err) {
      console.warn("[ADMIN] Gagal memuat jadwal kelas:", err);
    } finally {
      setLoadingJadwal(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
    fetchTeachers();
    fetchKelasList();
  }, [fetchOverview, fetchTeachers, fetchKelasList]);

  useEffect(() => {
    if (selectedKelasId) {
      fetchKelasDetail(selectedKelasId);
      fetchKelasJadwal(selectedKelasId);
    }
  }, [selectedKelasId, fetchKelasDetail, fetchKelasJadwal]);

  const handleSaveWaliKelas = async (nextWaliId: string) => {
    if (!selectedKelasId || savingWaliKelas) return;
    setWaliKelasId(nextWaliId);
    setSavingWaliKelas(true);
    try {
      const res = await fetch("/api/admin/jadwal", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kelasId: selectedKelasId,
          waliKelasId: nextWaliId || null,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || "Wali Kelas berhasil diperbarui.");
      } else {
        showToast(data.error || "Gagal menyimpan Wali Kelas.");
      }
    } catch {
      showToast("Terjadi kesalahan jaringan saat menyimpan Wali Kelas.");
    } finally {
      setSavingWaliKelas(false);
    }
  };

  const handleAddJadwal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKelasId || addingJadwal) return;
    if (!newJadwalGuruId || !newJadwalMapel.trim()) {
      showToast("Pilih guru pengajar dan isi nama mata pelajaran.");
      return;
    }
    setAddingJadwal(true);
    try {
      const matchedMapel = jadwalMapelSuggestions.find(
        (m) => m.nama_mapel.toLowerCase() === newJadwalMapel.trim().toLowerCase()
      );
      const res = await fetch("/api/admin/jadwal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kelasId: selectedKelasId,
          guruId: newJadwalGuruId,
          mapelId: matchedMapel?.id || null,
          mataPelajaran: newJadwalMapel.trim(),
          hari: newJadwalHari,
          jamMulai: newJadwalJamMulai,
          jamSelesai: newJadwalJamSelesai,
          ruangan: newJadwalRuangan.trim() || `Ruang ${kelasDetail?.kelas?.nama_kelas || ""}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menambah jadwal.");
        return;
      }
      setNewJadwalMapel("");
      showToast(data.message || "Jadwal berhasil ditambahkan.");
      await fetchKelasJadwal(selectedKelasId);
    } catch {
      showToast("Terjadi kesalahan jaringan.");
    } finally {
      setAddingJadwal(false);
    }
  };

  const handleDeleteJadwal = async (id: string) => {
    if (!selectedKelasId) return;
    try {
      const res = await fetch(`/api/admin/jadwal?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setJadwalList((prev) => prev.filter((item) => item.id !== id));
        showToast("Jadwal mapel berhasil dihapus.");
      }
    } catch {
      showToast("Gagal menghapus jadwal.");
    }
  };

  const handleToggleGuruKelas = async (teacher: GuruItem, kelasName: string) => {
    if (savingTeacherId) return;
    const current = teacher.assigned_kelas || [];
    const nextKelas = current.includes(kelasName)
      ? current.filter((k) => k !== kelasName)
      : [...current, kelasName];

    setSavingTeacherId(teacher.id);
    setTeachers((prev) =>
      prev.map((t) =>
        t.id === teacher.id ? { ...t, assigned_kelas: nextKelas } : t
      )
    );

    try {
      const res = await fetch("/api/admin/guru", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: teacher.id,
          kelasNames: nextKelas,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memperbarui kelas pengampuan.");
      }
      setTeachers((prev) =>
        prev.map((t) =>
          t.id === teacher.id
            ? { ...t, assigned_kelas: data.assigned_kelas || nextKelas }
            : t
        )
      );
      showToast(data.message || "Kelas pengampuan guru diperbarui.");
    } catch (err: any) {
      setTeachers((prev) =>
        prev.map((t) =>
          t.id === teacher.id ? { ...t, assigned_kelas: current } : t
        )
      );
      showToast(err?.message || "Gagal menyimpan kelas guru.");
    } finally {
      setSavingTeacherId(null);
    }
  };

  const openKelasFromHome = (kelasId: string) => {
    setSelectedKelasId(kelasId);
    setKelasSubTab("presensi");
    setActiveView("kelola_kelas");
  };

  const todayFormatted = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  const filteredTeachers = teachers.filter((t) => {
    const q = guruSearch.toLowerCase().trim();
    if (!q) return true;
    return (
      t.nama_lengkap.toLowerCase().includes(q) ||
      t.nip_nisn.toLowerCase().includes(q) ||
      t.assigned_kelas.some((k) => k.toLowerCase().includes(q))
    );
  });

  const filteredPresensi = (kelasDetail?.presensi || []).filter((p) => {
    const q = studentSearch.toLowerCase().trim();
    if (!q) return true;
    return (
      p.nama_lengkap.toLowerCase().includes(q) ||
      p.nisn.toLowerCase().includes(q)
    );
  });

  const filteredBiodata = (kelasDetail?.biodata || []).filter((b) => {
    const q = studentSearch.toLowerCase().trim();
    if (!q) return true;
    return (
      b.nama_lengkap.toLowerCase().includes(q) ||
      b.nisn.toLowerCase().includes(q) ||
      b.nis.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#F8FAFD] text-slate-900 font-sans transition-colors duration-200">
      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#041E49] text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-blue-400/30 animate-in slide-in-from-bottom duration-200">
          <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          </div>
          <span className="text-xs sm:text-sm font-semibold">{toastMsg}</span>
        </div>
      )}

      {/* TopBar */}
      <AdminTopBar
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        adminName={adminProfile.nama_lengkap}
        adminEmail={adminProfile.email}
        adminPhoto={adminProfile.foto_url}
        adminRoleLabel="Administrator Sekolah"
        schoolName={adminProfile.sekolahNama || "SMK Muhammadiyah 1"}
      />

      {/* Body with Sidebar */}
      <div className="flex pt-16 min-h-screen">
        <AdminSidebar
          isOpen={isSidebarOpen}
          activeView={activeView}
          onSelectView={(v) => {
            setActiveView(v);
            if (typeof window !== "undefined" && window.innerWidth < 1024) {
              setIsSidebarOpen(false);
            }
          }}
          onCloseMobile={() => setIsSidebarOpen(false)}
          guruCount={overview?.stats.totalGuru ?? teachers.length}
          kelasCount={overview?.stats.totalKelas ?? kelasList.length}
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

        {/* Main Content */}
        <main className="flex-1 min-w-0 px-3 sm:px-6 pt-5 pb-20 max-w-7xl mx-auto space-y-6">
          {/* ================================================================= */}
          {/* 1. HOME VIEW                                                      */}
          {/* ================================================================= */}
          {activeView === "home" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <span className="text-[10px] font-black uppercase px-3 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-200 inline-block">
                    Dashboard Admin Sekolah • {todayFormatted}
                  </span>
                  <h1 className="text-2xl sm:text-3xl font-black text-[#0F172A] tracking-tight">
                    Selamat Datang, {adminProfile.nama_lengkap}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 font-medium">
                    Pantau data guru, rombel kelas, presensi harian, biodata siswa, dan pelaksanaan CBT{" "}
                    {adminProfile.sekolahNama || "SMK Muhammadiyah 1"} secara terpadu dari Supabase.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    fetchOverview();
                    fetchTeachers();
                    fetchKelasList();
                  }}
                  disabled={loadingOverview}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-2 transition shadow-2xs cursor-pointer disabled:opacity-50 self-start md:self-auto shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingOverview ? "animate-spin text-blue-600" : ""}`} />
                  <span>Muat Ulang Data</span>
                </button>
              </div>

              {/* 4 Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => setActiveView("kelola_guru")}
                  className="bg-white rounded-2xl p-5 border border-slate-200/90 hover:border-blue-300 shadow-2xs space-y-1 text-left transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Total Guru</span>
                    <Users className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900">
                    {overview?.stats.totalGuru ?? teachers.length}{" "}
                    <span className="text-xs font-normal text-slate-400">guru</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">Terdaftar di Supabase</p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveView("kelola_kelas")}
                  className="bg-white rounded-2xl p-5 border border-slate-200/90 hover:border-emerald-300 shadow-2xs space-y-1 text-left transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Total Rombel Kelas</span>
                    <Layers className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900">
                    {overview?.stats.totalKelas ?? kelasList.length}{" "}
                    <span className="text-xs font-normal text-slate-400">kelas</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">Kelas aktif sekolah</p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveView("kelola_kelas")}
                  className="bg-white rounded-2xl p-5 border border-slate-200/90 hover:border-indigo-300 shadow-2xs space-y-1 text-left transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Total Siswa</span>
                    <GraduationCap className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900">
                    {overview?.stats.totalSiswa ?? 0}{" "}
                    <span className="text-xs font-normal text-slate-400">siswa</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">Akun siswa terverifikasi</p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setKelasSubTab("cbt");
                    setActiveView("kelola_kelas");
                  }}
                  className="bg-white rounded-2xl p-5 border border-slate-200/90 hover:border-purple-300 shadow-2xs space-y-1 text-left transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-bold">Ujian CBT</span>
                    <Award className="w-4 h-4 text-purple-600" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-slate-900">
                    {overview?.stats.totalUjian ?? 0}{" "}
                    <span className="text-xs font-normal text-slate-400">paket</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {overview?.stats.activeUjianCount ?? 0} sedang aktif
                  </p>
                </button>
              </div>

              {/* Ringkasan Presensi Sekolah Hari Ini */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-700 mr-1">
                    Presensi Sekolah Hari Ini:
                  </span>
                  <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs">
                    Hadir: {overview?.stats.presensiHariIni.hadir ?? 0}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-blue-100 text-blue-800 font-bold text-xs">
                    Izin: {overview?.stats.presensiHariIni.izin ?? 0}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-xs">
                    Sakit: {overview?.stats.presensiHariIni.sakit ?? 0}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-rose-100 text-rose-800 font-bold text-xs">
                    Alpha: {overview?.stats.presensiHariIni.alpha ?? 0}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-600 font-bold text-xs border border-slate-200">
                    Belum Absen: {overview?.stats.presensiHariIni.belumAbsen ?? 0}
                  </span>
                </div>
              </div>

              {/* Akses Cepat Daftar Kelas */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-black text-slate-900">
                    Daftar Rombel Kelas Aktif
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView("kelola_kelas")}
                    className="text-xs font-bold text-[#0B57D0] hover:underline cursor-pointer"
                  >
                    Buka Kelola Kelas →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(overview?.kelasSummary || []).map((kls) => (
                    <div
                      key={kls.id}
                      className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-5 flex flex-col justify-between space-y-4 hover:shadow-md hover:border-blue-300 transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                            Rombel Sekolah
                          </span>
                          <h3 className="text-lg font-black text-slate-900 mt-2">
                            Kelas {kls.nama_kelas}
                          </h3>
                        </div>
                        <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                          {kls.nama_kelas}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Jumlah Siswa</span>
                          <span className="font-extrabold text-slate-800">{kls.totalSiswa} siswa</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Hadir Hari Ini</span>
                          <span className="font-extrabold text-emerald-700">{kls.hadirHariIni} hadir</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openKelasFromHome(kls.id)}
                        className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <span>Kelola Kelas {kls.nama_kelas}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* 2. KELOLA GURU VIEW (SESUAI DATA SUPABASE)                        */}
          {/* ================================================================= */}
          {activeView === "kelola_guru" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-black uppercase px-3 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-200 inline-block">
                    Data Guru Supabase (`profil`)
                  </span>
                  <h1 className="text-2xl font-black text-[#0F172A] tracking-tight">
                    Kelola Guru
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 font-medium">
                    Daftar akun guru terdaftar di Supabase beserta pengaturan kelas pengampuan yang sinkron ke menu Atur Presensi Siswa Guru.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={fetchTeachers}
                    disabled={loadingTeachers}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-2 transition shadow-2xs cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingTeachers ? "animate-spin text-blue-600" : ""}`} />
                    <span>Muat Ulang</span>
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-700">
                  Menampilkan {filteredTeachers.length} dari {teachers.length} akun guru
                </span>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={guruSearch}
                    onChange={(e) => setGuruSearch(e.target.value)}
                    placeholder="Cari nama guru, NIP, atau kelas..."
                    className="w-full pl-9 pr-4 py-2 text-xs font-medium rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              </div>

              {loadingTeachers && teachers.length === 0 ? (
                <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 space-y-2">
                  <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
                  <p className="text-xs font-bold text-slate-600">Memuat data guru dari Supabase...</p>
                </div>
              ) : filteredTeachers.length === 0 ? (
                <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 space-y-2">
                  <Users className="w-10 h-10 text-slate-300 mx-auto" />
                  <h3 className="text-sm font-bold text-slate-700">Tidak Ada Data Guru</h3>
                  <p className="text-xs text-slate-500">Belum ada akun guru yang cocok dengan pencarian.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredTeachers.map((guru) => {
                    const isSaving = savingTeacherId === guru.id;
                    return (
                      <div
                        key={guru.id}
                        className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white font-black text-sm flex items-center justify-center overflow-hidden shrink-0">
                              {guru.foto_url ? (
                                <img
                                  src={guru.foto_url}
                                  alt={guru.nama_lengkap}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                guru.nama_lengkap.substring(0, 2).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-sm font-black text-slate-900 truncate">
                                {guru.nama_lengkap}
                              </h3>
                              <p className="text-[11px] text-slate-500 font-medium truncate">
                                {guru.sekolah_nama}
                              </p>
                            </div>
                          </div>

                          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-1 text-[11px] text-slate-600">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-400">NIP / ID:</span>
                              <span className="font-bold text-slate-800">{guru.nip_nisn}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-400">Jenis Kelamin:</span>
                              <span className="font-semibold">{guru.jenis_kelamin}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-400">No. WA:</span>
                              <span className="font-semibold">{guru.no_wa}</span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-700">
                              Kelas Pengampuan:
                            </span>
                            {isSaving && (
                              <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {availableKelasForGuru.map((kls) => {
                              const active = guru.assigned_kelas.includes(kls.nama_kelas);
                              return (
                                <button
                                  key={kls.id}
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => handleToggleGuruKelas(guru, kls.nama_kelas)}
                                  className={`px-3 py-1 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-50 ${
                                    active
                                      ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                                      : "bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200"
                                  }`}
                                >
                                  {kls.nama_kelas}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* 3. KELOLA KELAS VIEW (PRESENSI, BIODATA, CBT SISWA)               */}
          {/* ================================================================= */}
          {activeView === "kelola_kelas" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Hero & Pemilih Kelas */}
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 inline-block">
                      Manajemen Rombel Kelas
                    </span>
                    <h1 className="text-2xl font-black text-[#0F172A] tracking-tight">
                      Kelola Kelas{kelasDetail?.kelas ? ` • Kelas ${kelasDetail.kelas.nama_kelas}` : ""}
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-600 font-medium">
                      Pilih kelas lalu tinjau Presensi Siswa, Biodata Siswa, dan CBT Siswa dari database Supabase.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => fetchKelasDetail(selectedKelasId)}
                    disabled={loadingKelasDetail || !selectedKelasId}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-2 transition shadow-2xs cursor-pointer disabled:opacity-50 self-start sm:self-auto"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingKelasDetail ? "animate-spin text-blue-600" : ""}`} />
                    <span>Muat Ulang</span>
                  </button>
                </div>

                {/* Daftar Pill Kelas (8A, 8B, 8C) */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-600 mr-1">Pilih Kelas:</span>
                  {kelasList.map((kls) => {
                    const isSelected = selectedKelasId === kls.id;
                    return (
                      <button
                        key={kls.id}
                        type="button"
                        onClick={() => setSelectedKelasId(kls.id)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-2 ${
                          isSelected
                            ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                            : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        <span>Kelas {kls.nama_kelas}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {kls.total_siswa ?? 0}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4 Tombol Utama: Presensi Siswa, Biodata Siswa, CBT Siswa, Jadwal Mapel */}
              <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs overflow-hidden">
                <div className="p-4 sm:px-6 bg-slate-100/80 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setKelasSubTab("presensi")}
                    className={`px-4 py-3 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                      kelasSubTab === "presensi"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "bg-white text-slate-700 hover:bg-slate-50 border border-slate-200"
                    }`}
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Presensi Siswa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setKelasSubTab("biodata")}
                    className={`px-4 py-3 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                      kelasSubTab === "biodata"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "bg-white text-slate-700 hover:bg-slate-50 border border-slate-200"
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Biodata Siswa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setKelasSubTab("cbt")}
                    className={`px-4 py-3 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                      kelasSubTab === "cbt"
                        ? "bg-purple-600 text-white shadow-xs"
                        : "bg-white text-slate-700 hover:bg-slate-50 border border-slate-200"
                    }`}
                  >
                    <Layers className="w-4 h-4" />
                    <span>CBT Siswa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setKelasSubTab("jadwal")}
                    className={`px-4 py-3 rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                      kelasSubTab === "jadwal"
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-white text-slate-700 hover:bg-slate-50 border border-slate-200"
                    }`}
                  >
                    <Calendar className="w-4 h-4" />
                    <span>Jadwal Mapel</span>
                  </button>
                </div>

                {/* Search bar untuk Presensi & Biodata */}
                {(kelasSubTab === "presensi" || kelasSubTab === "biodata") && (
                  <div className="px-4 sm:px-6 py-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <span className="text-xs font-bold text-slate-600">
                      {kelasSubTab === "presensi"
                        ? `Rekaman Presensi Hari Ini (${todayFormatted})`
                        : `Data Profil Lengkap Siswa (${kelasDetail?.biodata.length || 0} siswa)`}
                    </span>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="Cari nama siswa atau NISN..."
                        className="w-full pl-9 pr-4 py-2 text-xs font-medium rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                      />
                    </div>
                  </div>
                )}

                <div className="p-4 sm:p-6">
                  {loadingKelasDetail ? (
                    <div className="py-12 text-center space-y-2">
                      <Loader2 className="w-7 h-7 text-blue-600 animate-spin mx-auto" />
                      <p className="text-xs font-bold text-slate-600">
                        Memuat data kelas dari Supabase...
                      </p>
                    </div>
                  ) : kelasSubTab === "presensi" ? (
                    /* TAB A: PRESENSI SISWA */
                    filteredPresensi.length === 0 ? (
                      <div className="py-10 text-center space-y-2">
                        <UserCheck className="w-10 h-10 text-slate-300 mx-auto" />
                        <p className="text-xs font-bold text-slate-600">
                          Belum ada data siswa pada kelas ini.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              <th className="py-3 px-3 w-12">No</th>
                              <th className="py-3 px-3">Siswa</th>
                              <th className="py-3 px-3">Waktu Masuk</th>
                              <th className="py-3 px-3 text-right">Status Hari Ini</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredPresensi.map((st, idx) => (
                              <tr key={st.siswa_id} className="hover:bg-slate-50/70">
                                <td className="py-3 px-3 text-xs font-mono font-bold text-slate-400">
                                  {idx + 1}
                                </td>
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center overflow-hidden shrink-0">
                                      {st.foto_url ? (
                                        <img
                                          src={st.foto_url}
                                          alt={st.nama_lengkap}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        st.nama_lengkap.substring(0, 2).toUpperCase()
                                      )}
                                    </div>
                                    <div>
                                      <div className="text-xs sm:text-sm font-bold text-slate-900">
                                        {st.nama_lengkap}
                                      </div>
                                      <div className="text-[11px] text-slate-500">
                                        NISN: {st.nisn}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-xs text-slate-600 font-medium">
                                  {st.waktu_masuk ? (
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                                      {st.waktu_masuk}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </td>
                                <td className="py-3 px-3 text-right">
                                  {st.status === "belum_absen" ? (
                                    <span className="inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                      Belum Absen
                                    </span>
                                  ) : st.status === "hadir" ? (
                                    <span className="inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                      Hadir{st.is_terlambat ? " (Terlambat)" : ""}
                                    </span>
                                  ) : st.status === "izin" ? (
                                    <span className="inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                                      Izin
                                    </span>
                                  ) : st.status === "sakit" ? (
                                    <span className="inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                      Sakit
                                    </span>
                                  ) : (
                                    <span className="inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                      Alpha
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  ) : kelasSubTab === "biodata" ? (
                    /* TAB B: BIODATA SISWA */
                    filteredBiodata.length === 0 ? (
                      <div className="py-10 text-center space-y-2">
                        <Users className="w-10 h-10 text-slate-300 mx-auto" />
                        <p className="text-xs font-bold text-slate-600">
                          Belum ada biodata siswa terdaftar di kelas ini.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {filteredBiodata.map((st) => (
                          <div
                            key={st.id}
                            className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white font-black text-sm flex items-center justify-center overflow-hidden shrink-0">
                                {st.foto_url ? (
                                  <img
                                    src={st.foto_url}
                                    alt={st.nama_lengkap}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  st.nama_lengkap.substring(0, 2).toUpperCase()
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <h4 className="text-sm font-black text-slate-900 truncate">
                                  {st.nama_lengkap}
                                </h4>
                                <p className="text-[11px] text-slate-500 font-medium">
                                  NISN: {st.nisn} • NIS: {st.nis}
                                </p>
                              </div>
                              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 shrink-0">
                                {st.jenis_kelamin}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-[11px] bg-white p-3 rounded-xl border border-slate-200/80">
                              <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">{st.tempat_lahir}</span>
                              </div>
                              <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">{st.tanggal_lahir}</span>
                              </div>
                              <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">{st.no_wa}</span>
                              </div>
                              <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span className="font-bold text-slate-800">{st.poin} XP</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  ) : kelasSubTab === "jadwal" ? (
                    /* TAB D: JADWAL MAPEL HARIAN & WALI KELAS */
                    <div className="space-y-6">
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            Wali Kelas {kelasDetail?.kelas?.nama_kelas || ""}
                          </h3>
                          <p className="text-xs text-slate-500">
                            Wali Kelas selalu memiliki akses penuh untuk mengubah presensi kelas ini setiap hari.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={waliKelasId}
                            onChange={(e) => handleSaveWaliKelas(e.target.value)}
                            disabled={savingWaliKelas}
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
                          >
                            <option value="">-- Pilih Wali Kelas --</option>
                            {teachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.nama_lengkap}
                              </option>
                            ))}
                          </select>
                          {savingWaliKelas && (
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                          )}
                        </div>
                      </div>

                      <form
                        onSubmit={handleAddJadwal}
                        className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                            Tambah Jadwal Mapel Harian (Kelas {kelasDetail?.kelas?.nama_kelas || ""})
                          </h4>
                          <span className="text-[11px] text-slate-500">
                            Guru pada jadwal hari ini otomatis berhak mengatur presensi kelas ini
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                          <select
                            value={newJadwalHari}
                            onChange={(e) => setNewJadwalHari(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600"
                          >
                            {["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"].map((hari) => (
                              <option key={hari} value={hari}>
                                {hari}
                              </option>
                            ))}
                          </select>

                          <select
                            value={newJadwalGuruId}
                            onChange={(e) => setNewJadwalGuruId(e.target.value)}
                            required
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600"
                          >
                            <option value="">Pilih Guru Pengajar...</option>
                            {teachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.nama_lengkap}
                              </option>
                            ))}
                          </select>

                          <div className="sm:col-span-2 lg:col-span-1">
                            <input
                              type="text"
                              list="admin-jadwal-mapel-list"
                              value={newJadwalMapel}
                              onChange={(e) => setNewJadwalMapel(e.target.value)}
                              placeholder="Nama Mapel..."
                              required
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600"
                            />
                            <datalist id="admin-jadwal-mapel-list">
                              {jadwalMapelSuggestions.map((m) => (
                                <option key={m.id} value={m.nama_mapel} />
                              ))}
                            </datalist>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="time"
                              value={newJadwalJamMulai}
                              onChange={(e) => setNewJadwalJamMulai(e.target.value)}
                              className="w-full px-2 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800"
                            />
                            <span className="text-xs text-slate-400">-</span>
                            <input
                              type="time"
                              value={newJadwalJamSelesai}
                              onChange={(e) => setNewJadwalJamSelesai(e.target.value)}
                              className="w-full px-2 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800"
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={newJadwalRuangan}
                              onChange={(e) => setNewJadwalRuangan(e.target.value)}
                              placeholder="Ruangan..."
                              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800"
                            />
                            <button
                              type="submit"
                              disabled={addingJadwal}
                              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              {addingJadwal ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              <span>Tambah</span>
                            </button>
                          </div>
                        </div>
                      </form>

                      {loadingJadwal ? (
                        <div className="py-10 text-center">
                          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
                        </div>
                      ) : jadwalList.length === 0 ? (
                        <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500">
                          Belum ada jadwal mapel untuk Kelas {kelasDetail?.kelas?.nama_kelas || ""}. Tambahkan jadwal di atas agar hak akses presensi guru mengikuti jadwal harian.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]
                            .map((hari) => ({
                              hari,
                              items: jadwalList.filter(
                                (j) => j.hari.toLowerCase() === hari.toLowerCase()
                              ),
                            }))
                            .filter((group) => group.items.length > 0)
                            .map((group) => (
                              <div
                                key={group.hari}
                                className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
                              >
                                <div className="px-4 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between">
                                  <span className="text-xs font-black text-slate-800">
                                    {group.hari}
                                  </span>
                                  <span className="text-[11px] font-semibold text-slate-500">
                                    {group.items.length} mapel
                                  </span>
                                </div>
                                <div className="divide-y divide-slate-100">
                                  {group.items.map((item) => (
                                    <div
                                      key={item.id}
                                      className="p-3.5 flex items-start justify-between gap-2"
                                    >
                                      <div className="min-w-0 space-y-0.5">
                                        <div className="text-xs font-bold text-slate-900 truncate">
                                          {item.mata_pelajaran}
                                        </div>
                                        <div className="text-[11px] font-medium text-slate-600 truncate">
                                          {item.nama_guru}
                                        </div>
                                        <div className="text-[10px] text-slate-400">
                                          {item.jam_mulai} - {item.jam_selesai} WIB • {item.ruangan}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteJadwal(item.id)}
                                        title="Hapus jadwal"
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  ) : /* TAB C: CBT SISWA */
                  (kelasDetail?.cbt.exams || []).length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <Layers className="w-10 h-10 text-slate-300 mx-auto" />
                      <h3 className="text-sm font-bold text-slate-700">
                        Belum Ada Data CBT
                      </h3>
                      <p className="text-xs text-slate-500">
                        Belum ada ujian/ulangan CBT yang dibuat guru di Supabase.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {kelasDetail?.cbt.exams.map((exam) => (
                        <div
                          key={exam.id}
                          className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
                        >
                          <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                                  {exam.tipe}
                                </span>
                                <span className="text-[11px] font-semibold text-slate-500">
                                  {exam.mapel} • {exam.durasi_menit} Menit • KKM {exam.kkm}
                                </span>
                              </div>
                              <h4 className="text-sm font-black text-slate-900 mt-1">
                                {exam.judul}
                              </h4>
                            </div>

                            <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 self-start sm:self-auto">
                              {exam.total_selesai}/{exam.total_peserta_kelas} Selesai
                            </span>
                          </div>

                          {exam.sessions.length === 0 ? (
                            <div className="p-4 text-xs text-slate-500 italic">
                              Belum ada siswa di kelas ini yang mengerjakan ujian ini.
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {exam.sessions.map((ses) => (
                                <div
                                  key={ses.id}
                                  className="px-4 py-3 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div>
                                    <span className="font-bold text-slate-900">
                                      {ses.nama_siswa}
                                    </span>
                                    <span className="text-slate-400 ml-2">
                                      NISN: {ses.nisn}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                                        ses.status === "selesai"
                                          ? "bg-emerald-100 text-emerald-800"
                                          : "bg-amber-100 text-amber-800"
                                      }`}
                                    >
                                      {ses.status}
                                    </span>
                                    {ses.nilai_akhir !== null && (
                                      <span className="font-black text-slate-900">
                                        {ses.nilai_akhir}/100
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* 4. PENGATURAN VIEW (KOSONG TERLEBIH DAHULU)                       */}
          {/* ================================================================= */}
          {activeView === "pengaturan" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xs">
                <h1 className="text-2xl font-black text-[#0F172A] tracking-tight">
                  Pengaturan
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
                  Pengaturan sistem admin sekolah.
                </p>
              </div>

              <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-12 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <Settings className="w-6 h-6" />
                </div>
                <h2 className="text-sm font-bold text-slate-700">
                  Halaman Pengaturan Masih Kosong
                </h2>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Menu pengaturan disiapkan terlebih dahulu dan dapat diisi sesuai kebutuhan operasional sekolah berikutnya.
                </p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
