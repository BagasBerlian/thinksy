import fs from "fs";
import path from "path";

export interface SubBabQuizRecord {
  selectedIdx: number | null;
  isCorrect: boolean;
  markedManually: boolean;
  completedAt: string;
}

// Structure: { [studentId]: { [babId]: { [subBabId]: SubBabQuizRecord } } }
type SubBabQuizStoreData = Record<
  string,
  Record<string, Record<string, SubBabQuizRecord>>
>;

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_FILE = path.join(DATA_DIR, "subbab_quiz_progress.json");

function readStore(): SubBabQuizStoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_FILE)) {
      fs.writeFileSync(STORE_FILE, "{}", "utf8");
      return {};
    }
    const raw = fs.readFileSync(STORE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    console.warn("[SUBBAB QUIZ STORE] Gagal membaca store:", err);
    return {};
  }
}

function writeStore(data: SubBabQuizStoreData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), "utf8");
  } catch (err) {
    console.warn("[SUBBAB QUIZ STORE] Gagal menulis store:", err);
  }
}

export function getSubBabQuizMapForStudent(
  studentId: string,
  babId: string
): Record<string, SubBabQuizRecord> {
  if (!studentId || !babId) return {};
  const store = readStore();
  return store[studentId]?.[babId] || {};
}

export function getAllSubBabProgressForStudent(
  studentId: string
): Array<{ babId: string; subBabId: string; record: SubBabQuizRecord }> {
  if (!studentId) return [];
  const store = readStore();
  const studentMap = store[studentId];
  if (!studentMap) return [];

  const result: Array<{
    babId: string;
    subBabId: string;
    record: SubBabQuizRecord;
  }> = [];

  for (const [babId, subMap] of Object.entries(studentMap)) {
    if (!subMap || typeof subMap !== "object") continue;
    for (const [subBabId, record] of Object.entries(subMap)) {
      result.push({ babId, subBabId, record });
    }
  }
  return result;
}

export function saveSubBabQuizRecord(
  studentId: string,
  babId: string,
  subBabId: string,
  record: SubBabQuizRecord
): void {
  if (!studentId || !babId || !subBabId) return;
  const store = readStore();
  if (!store[studentId]) store[studentId] = {};
  if (!store[studentId][babId]) store[studentId][babId] = {};
  store[studentId][babId][subBabId] = record;
  writeStore(store);
}

export function resetSubBabQuizRecord(
  studentId: string,
  babId?: string,
  subBabId?: string
): number {
  if (!studentId) return 0;
  const store = readStore();
  const studentMap = store[studentId];
  if (!studentMap) return 0;

  let removed = 0;
  if (babId && subBabId) {
    if (studentMap[babId]?.[subBabId]) {
      delete studentMap[babId][subBabId];
      removed = 1;
      if (Object.keys(studentMap[babId]).length === 0) {
        delete studentMap[babId];
      }
    }
  } else if (babId) {
    if (studentMap[babId]) {
      removed = Object.keys(studentMap[babId]).length;
      delete studentMap[babId];
    }
  } else {
    for (const bMap of Object.values(studentMap)) {
      removed += Object.keys(bMap || {}).length;
    }
    delete store[studentId];
  }

  if (removed > 0) {
    if (store[studentId] && Object.keys(store[studentId]).length === 0) {
      delete store[studentId];
    }
    writeStore(store);
  }
  return removed;
}

export function purgeBabIdsFromSubBabStore(babIds: string[]): number {
  const targetSet = new Set(babIds.map((id) => String(id).trim()).filter(Boolean));
  if (targetSet.size === 0) return 0;

  const store = readStore();
  let removed = 0;

  for (const [studentId, babMap] of Object.entries(store)) {
    if (!babMap || typeof babMap !== "object") continue;
    for (const babId of Object.keys(babMap)) {
      if (targetSet.has(babId)) {
        removed += Object.keys(babMap[babId] || {}).length || 1;
        delete babMap[babId];
      }
    }
    if (Object.keys(babMap).length === 0) {
      delete store[studentId];
    }
  }

  if (removed > 0) {
    writeStore(store);
  }
  return removed;
}
