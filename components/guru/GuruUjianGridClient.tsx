"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import ExamStatusToggle from "@/components/guru/ExamStatusToggle";
import DeleteExamButton from "@/components/guru/DeleteExamButton";
import { ScheduleToCalendarButton } from "@/components/guru/classroom/ScheduleToCalendarModal";
import {
  Plus,
  Clock,
  Award,
  Users,
  TrendingUp,
  Edit3,
} from "lucide-react";

export interface GuruExamCardItem {
  id: string;
  judul: string;
  deskripsi?: string | null;
  mapel?: string | null;
  tipe: "ulangan" | "ujian" | string;
  bab_id?: string | null;
  durasi_menit: number;
  passing_grade: number;
  waktu_mulai?: string | null;
  status: string;
  kelas?: { id: string; nama_kelas: string } | null;
  nama_kelas?: string;
  peserta_total: number;
  peserta_selesai: number;
  rata_rata_nilai: number;
}

export default function GuruUjianGridClient({
  initialExams,
}: {
  initialExams: GuruExamCardItem[];
}) {
  const [exams, setExams] = useState<GuruExamCardItem[]>(initialExams);

  useEffect(() => {
    setExams(initialExams);
  }, [initialExams]);

  if (exams.length === 0) {
    return (
      <div className="saas-card rounded-3xl p-12 text-center bg-white border border-slate-200 space-y-4">
        <Clock className="w-12 h-12 text-slate-300 mx-auto" />
        <h3 className="text-base font-bold text-slate-700">
          Belum Ada Ujian Dibuat
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto font-medium">
          Mulai buat asesmen pertama Anda untuk menguji pemahaman konsep siswa di kelas.
        </p>
        <Link
          href="/guru/ujian/create"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Ujian Sekarang</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {exams.map((u) => {
        const isUjian =
          u.tipe === "ujian" ||
          (!/ulangan/i.test(u.judul) && u.tipe !== "ulangan");
        const isPerBab =
          !isUjian && (Boolean(u.bab_id) || /bab\s*\d+/i.test(u.judul));

        return (
          <div
            key={u.id}
            className={`saas-card rounded-3xl p-6 border bg-white flex flex-col justify-between space-y-5 shadow-xs hover:shadow-md transition duration-200 ${
              isUjian
                ? "border-purple-200 hover:border-purple-400"
                : isPerBab
                ? "border-blue-200 hover:border-blue-400"
                : "border-emerald-200 hover:border-emerald-400"
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border ${
                    isUjian
                      ? "bg-purple-50 text-purple-700 border-purple-200"
                      : isPerBab
                      ? "bg-blue-50 text-blue-700 border-blue-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}
                >
                  {isUjian
                    ? "Ujian Resmi"
                    : isPerBab
                    ? "Ulangan Bab"
                    : "Formatif"}
                </span>

                <ExamStatusToggle ujianId={u.id} initialStatus={u.status} />
              </div>

              <h3 className="text-base font-black text-[#0F172A] line-clamp-2 leading-snug">
                {u.judul}
              </h3>

              <p className="text-xs text-slate-500 line-clamp-2 font-medium">
                {u.deskripsi ||
                  "Asesmen kompetensi Matematika Kurikulum Merdeka Fase D."}
              </p>

              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs text-slate-600 font-medium">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>{u.durasi_menit} Menit</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-slate-400" />
                  <span>KKM: {u.passing_grade}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  <span>{u.peserta_selesai} Selesai</span>
                </div>
                <div className="flex items-center gap-1.5 text-blue-700 font-bold">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Rata-rata: {u.rata_rata_nilai}</span>
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-2">
              <Link
                href={`/guru/ujian/${u.id}/edit`}
                className="flex-1 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 transition shadow-xs"
                title="Edit butir soal, kunci, dan pengaturan ujian"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Soal</span>
              </Link>

              <ScheduleToCalendarButton
                defaults={{
                  judul: u.judul,
                  deskripsi:
                    u.deskripsi ||
                    `Pelaksanaan ${
                      u.tipe === "ujian" ? "Ujian Resmi" : "Ulangan"
                    } (${u.durasi_menit} Menit, KKM ${u.passing_grade}).`,
                  kategori: "ujian",
                  tanggal: u.waktu_mulai
                    ? String(u.waktu_mulai).split("T")[0]
                    : undefined,
                  jam: `${u.durasi_menit} Menit`,
                  lokasi: "Ruang Ujian Online",
                  target_type: u.kelas?.id ? "class" : "all",
                  target_class_ids: u.kelas?.id ? [u.kelas.id] : [],
                }}
                className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              />

              <DeleteExamButton
                ujianId={u.id}
                judul={u.judul}
                onDeleted={() =>
                  setExams((prev) => prev.filter((item) => item.id !== u.id))
                }
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
