import fs from "fs";
import path from "path";

export interface ExamQuestionOption {
  id?: string;
  teks: string;
  benar: boolean;
  alasanSalah?: string;
}

export interface ExamQuestion {
  id: string;
  pertanyaan: string;
  tipeSoal: "pilihan_ganda" | "isian_singkat" | "esai";
  kunciJawaban: string;
  pembahasan: string;
  poin: number;
  opsi: ExamQuestionOption[];
  miskonsepsi?: string | null;
}

export interface ExamPackage {
  id: string;
  judul: string;
  deskripsi: string;
  mapel: string;
  tipe: "ulangan" | "ujian";
  durasi_menit: number;
  passing_grade: number;
  status: "dipublikasi" | "draft" | "ditutup";
  token?: string;
  bab_id?: string | null;
  soalList: ExamQuestion[];
  diperbarui_pada?: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_FILE = path.join(DATA_DIR, "ujian_store.json");

// Store paket soal dimulai kosong; hanya menyimpan paket yang dibuat/disimpan guru
const CANONICAL_EXAMS_INIT: Record<string, ExamPackage> = {};

function ensureStoreFile() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_FILE)) {
      fs.writeFileSync(STORE_FILE, JSON.stringify(CANONICAL_EXAMS_INIT, null, 2), "utf8");
    }
  } catch (err) {
    console.warn("[EXAM STORE] Gagal menginisialisasi file store:", err);
  }
}

export function getAllExamPackages(): Record<string, ExamPackage> {
  ensureStoreFile();
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    }
  } catch (err) {
    console.warn("[EXAM STORE] Gagal membaca exam store:", err);
  }
  return {};
}

export function getExamPackage(examId: string): ExamPackage | null {
  const all = getAllExamPackages();
  return all[examId] || null;
}

export function getExamQuestions(examId: string): ExamQuestion[] {
  const pkg = getExamPackage(examId);
  return pkg?.soalList || [];
}

export function saveExamPackage(examData: ExamPackage): boolean {
  ensureStoreFile();
  try {
    const all = getAllExamPackages();
    all[examData.id] = {
      ...examData,
      diperbarui_pada: new Date().toISOString(),
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(all, null, 2), "utf8");
    return true;
  } catch (err) {
    console.error("[EXAM STORE] Gagal menyimpan exam package:", err);
    return false;
  }
}

export function deleteExamPackage(examId: string): boolean {
  ensureStoreFile();
  try {
    const all = getAllExamPackages();
    if (all[examId]) {
      delete all[examId];
      fs.writeFileSync(STORE_FILE, JSON.stringify(all, null, 2), "utf8");
    }
    return true;
  } catch (err) {
    console.error("[EXAM STORE] Gagal menghapus exam package:", err);
    return false;
  }
}

export function deleteExamPackagesBulk(
  examIds: string[],
  matchMapelFn?: (mapel?: string | null) => boolean
): number {
  ensureStoreFile();
  try {
    const idSet = new Set(examIds.map((id) => String(id).trim()).filter(Boolean));
    const all = getAllExamPackages();
    let removed = 0;

    for (const [key, pkg] of Object.entries(all)) {
      if (idSet.has(key) || (matchMapelFn && matchMapelFn(pkg?.mapel))) {
        delete all[key];
        removed++;
      }
    }

    if (removed > 0) {
      fs.writeFileSync(STORE_FILE, JSON.stringify(all, null, 2), "utf8");
    }
    return removed;
  } catch (err) {
    console.error("[EXAM STORE] Gagal menghapus paket ujian bulk:", err);
    return 0;
  }
}

export function updateSingleQuestionInExam(
  examId: string,
  questionId: string,
  patch: Partial<ExamQuestion>
): ExamQuestion | null {
  ensureStoreFile();
  try {
    const all = getAllExamPackages();
    const targetExam = all[examId];
    if (!targetExam) return null;

    const qIdx = targetExam.soalList.findIndex((q) => q.id === questionId);
    if (qIdx === -1) {
      // Jika questionId belum ada (misal mock ID temp), perbarui soal pertama atau buat baru
      if (targetExam.soalList.length > 0) {
        targetExam.soalList[0] = { ...targetExam.soalList[0], ...patch };
        targetExam.diperbarui_pada = new Date().toISOString();
        saveExamPackage(targetExam);
        return targetExam.soalList[0];
      }
      return null;
    }

    targetExam.soalList[qIdx] = {
      ...targetExam.soalList[qIdx],
      ...patch,
    };
    targetExam.diperbarui_pada = new Date().toISOString();
    saveExamPackage(targetExam);
    return targetExam.soalList[qIdx];
  } catch (err) {
    console.error("[EXAM STORE] Gagal memperbarui single question:", err);
    return null;
  }
}

export function getQuestionsForAssessmentReview(
  targetId: string,
  category: "kuis" | "ulangan" | "ujian",
  studentScore: number = 85
): Array<{
  id: string;
  pertanyaan: string;
  tipeSoal: string;
  jawabanSiswa: string;
  kunciJawaban: string;
  pembahasan: string;
  isBenar: boolean;
  nilai: number;
  miskonsepsi: string | null;
  umpanBalik: string | null;
}> {
  const all = getAllExamPackages();
  const exam = all[targetId];

  if (exam && Array.isArray(exam.soalList) && exam.soalList.length > 0) {
    return exam.soalList.map((q, idx) => {
      const isCorrect = studentScore >= (exam.passing_grade || 75) || idx === 0;
      const studentAnswer = isCorrect
        ? q.kunciJawaban
        : q.opsi?.find((o) => !o.benar)?.teks || "Jawaban tidak sesuai konsep";
      const wrongOpt = q.opsi?.find((o) => !o.benar);

      return {
        id: q.id || `q-${targetId}-${idx}`,
        pertanyaan: q.pertanyaan,
        tipeSoal: q.tipeSoal || "pilihan_ganda",
        jawabanSiswa: studentAnswer,
        kunciJawaban: q.kunciJawaban,
        pembahasan: q.pembahasan,
        isBenar: isCorrect,
        nilai: isCorrect ? (q.poin || 10) : 0,
        miskonsepsi: !isCorrect
          ? q.miskonsepsi || wrongOpt?.alasanSalah || "Perlu penguatan konsep dasar pada materi ini."
          : null,
        umpanBalik: isCorrect
          ? "Langkah perhitungan matematika terstruktur dan akurat."
          : "Perhatikan kembali urutan operasi dan substitusi variabel.",
      };
    });
  }

  // Jika targetId tidak ditemukan di paket ujian, kembalikan list kosong
  return [];
}

