import { monthKeyFromDate, todayIso } from "./dates";
import { sortClasses } from "./attendance";
import { createEmptyData } from "./seed";
import { isStatus, statusCode, statusFromCode } from "./status";
import type { AppData, AttendanceBook, AttendanceEntry, AttendanceStatus, SchedulePattern, Student } from "./types";

/** Kunci localStorage yang dipakai versi 0.1.x. Hanya dibaca untuk memindahkan data lama. */
export const LEGACY_STORAGE_KEY = "absen-kelas:v1";
export const CORE_FILE = "data.json";
const BACKUP_VERSION = 2;

/** Tempat file data disimpan: folder aplikasi di desktop, localStorage di browser. */
export interface DataDriver {
  readAll(): Promise<Record<string, string>>;
  write(name: string, contents: string): Promise<void>;
  remove(name: string): Promise<void>;
  /** Menyisihkan file rusak tanpa menghapus isinya. */
  quarantine(name: string): Promise<void>;
  backups?: {
    list(): Promise<string[]>;
    read(name: string): Promise<string>;
    write(name: string, contents: string): Promise<void>;
  };
}

export class DataError extends Error {}

// ---------------------------------------------------------------- bentuk ringkas di disk

type PackedEntry = string | [code: string, note: string, customStatus?: string];
type PackedBook = Record<string, Record<string, Record<string, Record<string, PackedEntry>>>>;

// Entri tanpa catatan dipakai bersama supaya ratusan ribu entri tetap ringan di memori.
const plainEntries = new Map<AttendanceStatus, AttendanceEntry>();

function plainEntry(status: AttendanceStatus) {
  let entry = plainEntries.get(status);
  if (!entry) {
    entry = Object.freeze({ status });
    plainEntries.set(status, entry);
  }
  return entry;
}

function makeEntry(status: AttendanceStatus, note?: unknown, customStatus?: unknown): AttendanceEntry {
  const cleanNote = text(note);
  const cleanCustom = status === "other" ? text(customStatus) : undefined;
  if (!cleanNote && !cleanCustom) return plainEntry(status);
  return { status, ...(cleanNote && { note: cleanNote }), ...(cleanCustom && { customStatus: cleanCustom }) };
}

function packEntry({ status, note, customStatus }: AttendanceEntry): PackedEntry {
  const code = statusCode(status);
  const cleanNote = note?.trim() ?? "";
  const cleanCustom = customStatus?.trim() ?? "";
  if (cleanCustom) return [code, cleanNote, cleanCustom];
  return cleanNote ? [code, cleanNote] : code;
}

function unpackEntry(value: unknown): AttendanceEntry | null {
  const [code, note, customStatus] = Array.isArray(value) ? value : [value];
  const status = typeof code === "string" ? statusFromCode(code) : undefined;
  return status ? makeEntry(status, note, customStatus) : null;
}

function mapValues<Value, Next>(record: Record<string, Value>, change: (value: Value) => Next) {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, change(value)]));
}

function packBook(book: AttendanceBook): PackedBook {
  return mapValues(book, (classes) =>
    mapValues(classes, (sheet) => mapValues(sheet, (entries) => mapValues(entries, packEntry)))
  );
}

// ---------------------------------------------------------------- membaca data yang tidak dipercaya

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function records(value: unknown) {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() || undefined : undefined;
}

function addEntry(book: AttendanceBook, date: string, classId: string, studentId: string, slotId: string, entry: AttendanceEntry) {
  const sheet = ((book[date] ??= {})[classId] ??= {});
  (sheet[studentId] ??= {})[slotId] = entry;
}

/** Menerima bentuk ringkas sekarang maupun daftar datar dari versi 0.1.x. */
function readBook(value: unknown): AttendanceBook {
  const book: AttendanceBook = {};
  if (!isRecord(value)) return book;

  for (const [key, item] of Object.entries(value)) {
    if (!isRecord(item)) continue;
    if (isStatus(item.status)) {
      const [date, classId, studentId, slotId] = [item.date, item.classId, item.studentId, item.slotId].map(text);
      if (date && classId && studentId && slotId) {
        addEntry(book, date, classId, studentId, slotId, makeEntry(item.status, item.note, item.customStatus));
      }
      continue;
    }
    for (const [classId, sheet] of Object.entries(item)) {
      for (const [studentId, entries] of Object.entries(isRecord(sheet) ? sheet : {})) {
        for (const [slotId, packed] of Object.entries(isRecord(entries) ? entries : {})) {
          const entry = unpackEntry(packed);
          if (entry) addEntry(book, key, classId, studentId, slotId, entry);
        }
      }
    }
  }
  return book;
}

function readPattern(value: Record<string, unknown>): SchedulePattern | null {
  const id = text(value.id);
  if (!id || !Array.isArray(value.slots)) return null;
  const name = text(value.name) ?? "Pola tanpa nama";
  const days = Array.isArray(value.days)
    ? value.days.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6)
    : id === "schedule_friday" && name === "Jumat"
      ? [5] // Pola bawaan versi lama belum punya hari.
      : [];
  return {
    id,
    name,
    days,
    slots: records(value.slots).flatMap((slot) => {
      const slotId = text(slot.id);
      return slotId
        ? [{ id: slotId, name: typeof slot.name === "string" ? slot.name : "", isAttendanceTracked: slot.isAttendanceTracked !== false }]
        : [];
    })
  };
}

/** Mengubah JSON dari disk atau file backup menjadi data yang pasti bisa dipakai tampilan. */
export function readAppData(value: unknown): AppData {
  if (!isRecord(value) || !Array.isArray(value.classes) || !Array.isArray(value.students)) {
    throw new DataError("Isi file tidak lengkap: daftar kelas atau siswa tidak ditemukan.");
  }
  const defaults = createEmptyData();
  const classes = records(value.classes).flatMap((item) => {
    const id = text(item.id);
    return id ? [{ id, name: text(item.name) ?? "Kelas tanpa nama" }] : [];
  });
  const students = records(value.students).flatMap((item): Student[] => {
    const [id, name, classId] = [item.id, item.name, item.classId].map(text);
    if (!id || !name || !classId) return [];
    return [{ id, name, classId, nis: text(item.nis), gender: text(item.gender), note: text(item.note) }];
  });
  // Siswa yang kelasnya hilang tetap diselamatkan, bukan dibuang diam-diam.
  const classIds = new Set(classes.map((item) => item.id));
  for (const student of students) {
    if (classIds.has(student.classId)) continue;
    classIds.add(student.classId);
    classes.push({ id: student.classId, name: "Kelas tanpa nama" });
  }
  const patterns = records(value.schedulePatterns).flatMap((item) => readPattern(item) ?? []);
  const schedulePatterns = patterns.length > 0 ? patterns : defaults.schedulePatterns;
  const activeId = text(value.activeSchedulePatternId);

  return {
    institutionName: typeof value.institutionName === "string" ? value.institutionName : "",
    classes: sortClasses(classes),
    students,
    studentOrderByClass: isRecord(value.studentOrderByClass)
      ? mapValues(value.studentOrderByClass, (ids) => (Array.isArray(ids) ? ids.map(String) : []))
      : {},
    studentSortModeByClass: (isRecord(value.studentSortModeByClass)
      ? value.studentSortModeByClass
      : {}) as AppData["studentSortModeByClass"],
    schedulePatterns,
    activeSchedulePatternId:
      schedulePatterns.find((pattern) => pattern.id === activeId)?.id ?? schedulePatterns[0].id,
    attendance: readBook(value.attendance),
    ...(text(value.lastBackupAt) && { lastBackupAt: text(value.lastBackupAt) })
  };
}

// ---------------------------------------------------------------- memuat

export type LoadResult =
  | { kind: "ready"; data: AppData; saved: AppData | null; files: string[] }
  | { kind: "new"; files: string[] }
  | Damage;

/**
 * `data` terisi kalau hanya sebagian bulan yang rusak, `null` kalau data utama tidak terbaca.
 * `attendance` berisi absensi yang masih terbaca. `files` memuat semua file, termasuk yang rusak.
 */
export type Damage = { kind: "damaged"; data: AppData | null; attendance: AttendanceBook; damaged: string[]; files: string[] };

function monthFile(monthKey: string) {
  return `absensi-${monthKey}.json`;
}

export async function loadAppData(driver: DataDriver, legacy: string | null): Promise<LoadResult> {
  const contents = await driver.readAll();
  const files = Object.keys(contents);

  if (files.length === 0) {
    if (!legacy) return { kind: "new", files };
    try {
      // Data lama di localStorage sengaja dibiarkan sebagai cadangan terakhir.
      return { kind: "ready", data: readAppData(JSON.parse(legacy)), saved: null, files };
    } catch {
      return { kind: "damaged", data: null, attendance: {}, damaged: ["data versi 0.1"], files };
    }
  }

  const damaged: string[] = [];
  let data: AppData | null = null;
  const attendance: AttendanceBook = {};
  for (const [name, raw] of Object.entries(contents)) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (name === CORE_FILE) data = readAppData(parsed);
      else Object.assign(attendance, readBook(parsed));
    } catch {
      damaged.push(name);
    }
  }
  if (!data) return { kind: "damaged", data: null, attendance, damaged: damaged.length > 0 ? damaged : [CORE_FILE], files };

  const complete = { ...data, attendance };
  return damaged.length > 0
    ? { kind: "damaged", data: complete, attendance, damaged, files }
    : { kind: "ready", data: complete, saved: complete, files };
}

/** Melengkapi data yang rusak dari cadangan perangkat ini; bagian yang masih terbaca lebih baru, jadi diutamakan. */
export function recoverFromBackup(damage: Damage, backup: AppData): AppData {
  return { ...(damage.data ?? backup), attendance: { ...backup.attendance, ...damage.attendance } };
}

/**
 * Dipanggil setelah operator memilih cara memulihkan, bukan saat memuat: selama belum memilih, layar pemulihan
 * harus muncul lagi di pembukaan berikutnya. Tidak ada file yang dihapus. Hasilnya file yang masih dipakai.
 */
export async function setAsideDamage(driver: DataDriver, damage: Damage, chosen: AppData) {
  const keepReadable = damage.data === chosen;
  if (damage.data && !keepReadable) await writeSafetyBackup(driver, damage.data, "sebelum-pulihkan");
  const kept: string[] = [];
  for (const name of damage.files) {
    const isReadable = !damage.damaged.includes(name);
    if (isReadable && (keepReadable || name === CORE_FILE)) kept.push(name);
    else await driver.quarantine(name);
  }
  return kept;
}

// ---------------------------------------------------------------- menyimpan

export type SaveState =
  | { kind: "saved"; at: Date | null }
  | { kind: "saving" }
  | { kind: "error"; message: string };

/**
 * Menulis hanya bagian yang berubah: data utama, atau file absensi bulan yang disentuh.
 * Penulisan berurutan; perubahan yang datang di tengah proses digabung ke penulisan berikutnya.
 */
export class DataSaver {
  private pending: AppData | null = null;
  private running: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private files: Set<string>;
  state: SaveState = { kind: "saved", at: null };

  constructor(
    private driver: DataDriver,
    private saved: AppData | null,
    files: string[]
  ) {
    this.files = new Set(files);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getState = () => this.state;

  /** Selesai setelah semua perubahan tertulis atau gagal; hasilnya ada di `state`. */
  save(data: AppData) {
    if (data === this.saved && !this.running) return Promise.resolve();
    this.pending = data;
    this.running ??= this.run();
    return this.running;
  }

  private setState(state: SaveState) {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }

  private async run() {
    this.setState({ kind: "saving" });
    while (this.pending) {
      const data: AppData = this.pending;
      this.pending = null;
      try {
        await this.writeChanges(data);
        this.saved = data;
      } catch (error) {
        if (this.pending) continue;
        this.running = null;
        this.setState({ kind: "error", message: errorMessage(error) });
        return;
      }
    }
    this.running = null;
    this.setState({ kind: "saved", at: new Date() });
  }

  private async writeChanges(data: AppData) {
    for (const month of changedMonths(this.saved?.attendance, data.attendance)) {
      const book = Object.fromEntries(Object.entries(data.attendance).filter(([date]) => monthKeyFromDate(date) === month));
      const name = monthFile(month);
      if (Object.keys(book).length > 0) {
        await this.driver.write(name, JSON.stringify(packBook(book)));
        this.files.add(name);
      } else if (this.files.has(name)) {
        await this.driver.remove(name);
        this.files.delete(name);
      }
    }
    const { attendance: _next, ...core } = data;
    const previous = this.saved as Record<string, unknown> | null;
    if (!previous || Object.entries(core).some(([key, value]) => previous[key] !== value)) {
      await this.driver.write(CORE_FILE, JSON.stringify(core));
      this.files.add(CORE_FILE);
    }
  }
}

function changedMonths(previous: AttendanceBook | undefined, next: AttendanceBook) {
  const months = new Set<string>();
  if (previous === next) return months;
  for (const date of new Set([...Object.keys(previous ?? {}), ...Object.keys(next)])) {
    if (previous?.[date] !== next[date]) months.add(monthKeyFromDate(date));
  }
  return months;
}

export function errorMessage(error: unknown) {
  if (typeof error === "string") return error;
  return error instanceof Error && error.message ? error.message : "Terjadi kesalahan yang tidak dikenali.";
}

// ---------------------------------------------------------------- backup

export function backupFileName(date = todayIso()) {
  return `backup-absen-kelas-${date}.json`;
}

export function createBackup(data: AppData) {
  return JSON.stringify({
    app: "absen-kelas",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: { ...data, attendance: packBook(data.attendance) }
  });
}

export function parseBackup(payload: string): { data: AppData; exportedAt?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    throw new DataError("File ini rusak atau bukan file backup Absen Kelas.");
  }
  if (!isRecord(parsed) || parsed.app !== "absen-kelas") {
    throw new DataError("File ini bukan file backup Absen Kelas.");
  }
  if (typeof parsed.version === "number" && parsed.version > BACKUP_VERSION) {
    throw new DataError("Backup ini dibuat oleh versi aplikasi yang lebih baru. Perbarui aplikasi dulu.");
  }
  return { data: readAppData(parsed.data), exportedAt: text(parsed.exportedAt) };
}

function backupStamp(now = new Date()) {
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => String(part).padStart(2, "0")).join("");
  return `${todayIso(now)}_${time}`;
}

/** Cadangan di perangkat ini, sebelum tindakan yang mengganti atau menghapus banyak data. */
export async function writeSafetyBackup(driver: DataDriver, data: AppData, reason: string) {
  if (data.classes.length === 0) return;
  await driver.backups?.write(`${backupStamp()}_${reason}.json`, createBackup(data));
}

export async function writeDailyBackup(driver: DataDriver, data: AppData) {
  if (!driver.backups || data.students.length === 0) return;
  const today = todayIso();
  const names = await driver.backups.list();
  if (!names.some((name) => name.startsWith(today) && name.includes("otomatis"))) {
    await writeSafetyBackup(driver, data, "otomatis");
  }
}

export function describeBackupName(name: string) {
  const match = /^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})\d{2}_(.+)\.json$/.exec(name);
  if (!match) return null;
  const [, date, hour, minute, reason] = match;
  return { date, time: `${hour}.${minute}`, reason: reason === "otomatis" ? "Harian" : reason.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()) };
}
