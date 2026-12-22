import { weekday, type DateRange } from "./dates";
import { genderCode } from "./gender";
import { makeId } from "./ids";
import { emptyCounts, entryText } from "./status";
import type {
  AppData,
  AttendanceBook,
  AttendanceEntry,
  ClassGroup,
  ClassSheet,
  LessonSlot,
  SchedulePattern,
  StatusCounts,
  Student,
  StudentSortMode
} from "./types";

export const compareNames = new Intl.Collator("id-ID", { numeric: true, sensitivity: "base" }).compare;

function sameText(first: string, second: string) {
  return first.trim().toLowerCase() === second.trim().toLowerCase();
}

// ---------------------------------------------------------------- kelas

export function sortClasses(classes: ClassGroup[]) {
  return [...classes].sort((first, second) => compareNames(first.name, second.name));
}

export function findClassByName(classes: ClassGroup[], name: string) {
  return classes.find((item) => sameText(item.name, name));
}

export function classNameById(classes: ClassGroup[], classId: string) {
  return classes.find((item) => item.id === classId)?.name ?? "Kelas";
}

export function addClass(data: AppData, name: string): AppData {
  const cleanName = name.trim();
  if (!cleanName || findClassByName(data.classes, cleanName)) return data;
  return { ...data, classes: sortClasses([...data.classes, { id: makeId("class"), name: cleanName }]) };
}

export function renameClass(data: AppData, classId: string, name: string): AppData {
  const cleanName = name.trim();
  const duplicate = findClassByName(data.classes, cleanName);
  if (!cleanName || (duplicate && duplicate.id !== classId)) return data;
  return {
    ...data,
    classes: sortClasses(data.classes.map((item) => (item.id === classId ? { ...item, name: cleanName } : item)))
  };
}

export function deleteClass(data: AppData, classId: string): AppData {
  const studentIds = data.students.filter((student) => student.classId === classId).map((student) => student.id);
  const next = deleteStudents(data, studentIds);
  const { [classId]: _order, ...studentOrderByClass } = next.studentOrderByClass;
  const { [classId]: _mode, ...studentSortModeByClass } = next.studentSortModeByClass;
  return {
    ...next,
    classes: next.classes.filter((item) => item.id !== classId),
    studentOrderByClass,
    studentSortModeByClass,
    attendance: mapSheets(next.attendance, (sheet, sheetClassId) => (sheetClassId === classId ? {} : sheet))
  };
}

// ---------------------------------------------------------------- siswa

export function sortStudents(students: Student[], mode: StudentSortMode, customOrder: string[] = []) {
  const byName = (first: Student, second: Student) => compareNames(first.name, second.name);

  if (mode === "custom") {
    const rank = new Map(customOrder.map((id, index) => [id, index]));
    const rankOf = (student: Student) => rank.get(student.id) ?? Number.MAX_SAFE_INTEGER;
    return [...students].sort((first, second) => rankOf(first) - rankOf(second) || byName(first, second));
  }
  if (mode === "male-first" || mode === "female-first") {
    const order = mode === "male-first" ? ["L", "P", ""] : ["P", "L", ""];
    const rankOf = (student: Student) => order.indexOf(genderCode(student.gender));
    return [...students].sort((first, second) => rankOf(first) - rankOf(second) || byName(first, second));
  }
  return [...students].sort(byName);
}

export function sortModeForClass(data: AppData, classId: string): StudentSortMode {
  return data.studentSortModeByClass[classId] ?? "az";
}

function sortForClass(data: AppData, classId: string, students: Student[]) {
  return sortStudents(students, sortModeForClass(data, classId), data.studentOrderByClass[classId]);
}

/** Siswa yang sekarang ada di kelas ini, dalam urutan pilihan operator. */
export function studentsForClass(data: AppData, classId: string) {
  return sortForClass(data, classId, data.students.filter((student) => student.classId === classId));
}

/**
 * Siswa yang tampil di lembar atau rekap: anggota kelas sekarang ditambah siswa yang sudah pindah
 * tapi punya absensi di kelas ini, supaya riwayat lama tidak hilang waktu siswa pindah atau naik kelas.
 */
export function rosterForSheets(data: AppData, classId: string, sheets: ClassSheet[]) {
  const recorded = new Set(sheets.flatMap((sheet) => Object.keys(sheet)));
  return sortForClass(
    data,
    classId,
    data.students.filter((student) => student.classId === classId || recorded.has(student.id))
  );
}

export type StudentInput = Pick<Student, "name" | "classId" | "nis" | "gender" | "note">;

function cleanStudentInput(input: StudentInput): StudentInput {
  return {
    name: input.name.trim(),
    classId: input.classId,
    nis: input.nis?.trim() || undefined,
    gender: input.gender?.trim() || undefined,
    note: input.note?.trim() || undefined
  };
}

/** Pesan kesalahan untuk form siswa, atau `null` kalau datanya bisa disimpan. */
export function validateStudent(data: AppData, input: StudentInput, studentId?: string) {
  const clean = cleanStudentInput(input);
  if (!clean.name) return "Nama siswa wajib diisi.";
  if (!data.classes.some((item) => item.id === clean.classId)) return "Pilih kelas dulu.";
  const others = data.students.filter((student) => student.id !== studentId);
  const sameNis = clean.nis && others.find((student) => student.nis === clean.nis);
  if (sameNis) return `NIS ${clean.nis} sudah dipakai ${sameNis.name} (${classNameById(data.classes, sameNis.classId)}).`;
  const sameName = others.find(
    (student) =>
      student.classId === clean.classId && sameText(student.name, clean.name) && (!clean.nis || !student.nis)
  );
  if (sameName) return `${clean.name} sudah ada di kelas ini. Isi NIS keduanya kalau memang dua orang berbeda.`;
  return null;
}

export function addStudent(data: AppData, input: StudentInput): AppData {
  const clean = cleanStudentInput(input);
  if (!clean.name || !clean.classId) return data;
  return { ...data, students: [...data.students, { id: makeId("student"), ...clean }] };
}

export function updateStudent(data: AppData, studentId: string, input: StudentInput): AppData {
  const clean = cleanStudentInput(input);
  if (!clean.name || !clean.classId) return data;
  return {
    ...data,
    students: data.students.map((student) => (student.id === studentId ? { id: studentId, ...clean } : student))
  };
}

export function moveStudents(data: AppData, studentIds: string[], classId: string): AppData {
  const ids = new Set(studentIds);
  return {
    ...data,
    students: data.students.map((student) => (ids.has(student.id) ? { ...student, classId } : student))
  };
}

export function deleteStudents(data: AppData, studentIds: string[]): AppData {
  const ids = new Set(studentIds);
  if (ids.size === 0) return data;
  return {
    ...data,
    students: data.students.filter((student) => !ids.has(student.id)),
    attendance: mapSheets(data.attendance, (sheet) =>
      Object.keys(sheet).some((id) => ids.has(id))
        ? Object.fromEntries(Object.entries(sheet).filter(([id]) => !ids.has(id)))
        : sheet
    )
  };
}

export function setSortMode(data: AppData, classId: string, mode: StudentSortMode): AppData {
  // Urutan sendiri berangkat dari urutan yang sedang terlihat, bukan kembali ke A-Z.
  const order =
    mode === "custom" && !data.studentOrderByClass[classId]?.length
      ? studentsForClass(data, classId).map((student) => student.id)
      : data.studentOrderByClass[classId];
  return {
    ...data,
    studentSortModeByClass: { ...data.studentSortModeByClass, [classId]: mode },
    studentOrderByClass: order ? { ...data.studentOrderByClass, [classId]: order } : data.studentOrderByClass
  };
}

export function swapItems<Item>(items: Item[], index: number, offset: number) {
  const target = index + offset;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function moveStudentInOrder(data: AppData, classId: string, studentId: string, offset: number): AppData {
  const ids = studentsForClass(data, classId).map((student) => student.id);
  return {
    ...data,
    studentOrderByClass: { ...data.studentOrderByClass, [classId]: swapItems(ids, ids.indexOf(studentId), offset) }
  };
}

// ---------------------------------------------------------------- pola jam

export function trackedSlots(schedule: SchedulePattern) {
  return schedule.slots.filter((slot) => slot.isAttendanceTracked);
}

export function nextSlotName(slots: LessonSlot[]) {
  const names = new Set(slots.map((slot) => slot.name.trim().toLowerCase()));
  let number = slots.filter((slot) => slot.isAttendanceTracked).length + 1;
  while (names.has(`jam ${number}`)) number += 1;
  return `Jam ${number}`;
}

export function addSchedulePattern(data: AppData, name: string, source?: SchedulePattern): AppData {
  const cleanName = name.trim();
  if (!cleanName) return data;
  const slots = source?.slots ?? [
    { name: "Jam 1", isAttendanceTracked: true },
    { name: "Jam 2", isAttendanceTracked: true }
  ];
  const pattern: SchedulePattern = {
    id: makeId("schedule"),
    name: cleanName,
    days: [],
    slots: slots.map((slot) => ({ ...slot, id: makeId("slot") }))
  };
  return { ...data, schedulePatterns: [...data.schedulePatterns, pattern] };
}

export function updateSchedulePattern(data: AppData, pattern: SchedulePattern): AppData {
  return {
    ...data,
    // Satu hari hanya boleh dipegang satu pola, supaya pilihan otomatis tidak ambigu.
    schedulePatterns: data.schedulePatterns.map((item) =>
      item.id === pattern.id ? pattern : { ...item, days: item.days.filter((day) => !pattern.days.includes(day)) }
    )
  };
}

export function deleteSchedulePattern(data: AppData, patternId: string): AppData {
  if (data.schedulePatterns.length < 2) return data;
  const schedulePatterns = data.schedulePatterns.filter((item) => item.id !== patternId);
  return {
    ...data,
    schedulePatterns,
    activeSchedulePatternId:
      data.activeSchedulePatternId === patternId ? schedulePatterns[0].id : data.activeSchedulePatternId
  };
}

export function countSlotEntries(data: AppData, slotIds: string[]) {
  let total = 0;
  for (const classes of Object.values(data.attendance)) {
    for (const sheet of Object.values(classes)) {
      for (const entries of Object.values(sheet)) {
        for (const slotId of slotIds) if (entries[slotId]) total += 1;
      }
    }
  }
  return total;
}

/** Pola yang sudah terisi paling banyak di lembar ini, kalau ada. */
export function recordedSchedule(data: AppData, date: string, classId: string) {
  const used = new Map<string, number>();
  for (const entries of Object.values(getSheet(data, date, classId))) {
    for (const slotId of Object.keys(entries)) used.set(slotId, (used.get(slotId) ?? 0) + 1);
  }
  let best: { pattern: SchedulePattern; total: number } | undefined;
  for (const pattern of used.size > 0 ? data.schedulePatterns : []) {
    const total = pattern.slots.reduce((sum, slot) => sum + (used.get(slot.id) ?? 0), 0);
    if (total > (best?.total ?? 0)) best = { pattern, total };
  }
  return best?.pattern;
}

export function defaultSchedule(data: AppData, date: string) {
  return (
    data.schedulePatterns.find((item) => item.days.includes(weekday(date))) ??
    data.schedulePatterns.find((item) => item.id === data.activeSchedulePatternId) ??
    data.schedulePatterns[0]
  );
}

/** Pola untuk sebuah lembar: ikuti yang sudah terisi, baru jadwal hari itu. */
export function scheduleForSheet(data: AppData, date: string, classId: string) {
  return recordedSchedule(data, date, classId) ?? defaultSchedule(data, date);
}

// ---------------------------------------------------------------- lembar absensi

const EMPTY_SHEET: ClassSheet = Object.freeze({});

export function getSheet(data: AppData, date: string, classId: string): ClassSheet {
  return data.attendance[date]?.[classId] ?? EMPTY_SHEET;
}

function withSheet(book: AttendanceBook, date: string, classId: string, sheet: ClassSheet): AttendanceBook {
  const classes = { ...book[date], [classId]: sheet };
  if (Object.keys(sheet).length === 0) delete classes[classId];
  const next = { ...book, [date]: classes };
  if (Object.keys(classes).length === 0) delete next[date];
  return next;
}

function mapSheets(book: AttendanceBook, change: (sheet: ClassSheet, classId: string) => ClassSheet) {
  let next = book;
  for (const [date, classes] of Object.entries(book)) {
    for (const [classId, sheet] of Object.entries(classes)) {
      const changed = change(sheet, classId);
      if (changed !== sheet) next = withSheet(next, date, classId, changed);
    }
  }
  return next;
}

export interface EntryChange {
  studentId: string;
  slotId: string;
  /** `null` mengosongkan jam tersebut. */
  entry: AttendanceEntry | null;
}

export function setEntries(data: AppData, date: string, classId: string, changes: EntryChange[]): AppData {
  if (changes.length === 0) return data;
  const sheet = { ...getSheet(data, date, classId) };
  for (const { studentId, slotId, entry } of changes) {
    const entries = { ...sheet[studentId] };
    if (entry) entries[slotId] = entry;
    else delete entries[slotId];
    if (Object.keys(entries).length > 0) sheet[studentId] = entries;
    else delete sheet[studentId];
  }
  return { ...data, attendance: withSheet(data.attendance, date, classId, sheet) };
}

/** Mengisi Hadir hanya pada jam yang masih kosong; status yang sudah dicatat tidak disentuh. */
export function fillPresent(data: AppData, date: string, classId: string, schedule: SchedulePattern) {
  const sheet = getSheet(data, date, classId);
  const slots = trackedSlots(schedule);
  const students = data.students.filter((student) => student.classId === classId);
  const changes: EntryChange[] = students.flatMap((student) =>
    slots
      .filter((slot) => !sheet[student.id]?.[slot.id])
      .map((slot) => ({ studentId: student.id, slotId: slot.id, entry: { status: "present" as const } }))
  );
  return {
    data: setEntries(data, date, classId, changes),
    filled: changes.length,
    kept: students.length * slots.length - changes.length
  };
}

export function clearSlots(data: AppData, date: string, classId: string, slotIds: string[]): AppData {
  const changes = Object.keys(getSheet(data, date, classId)).flatMap((studentId) =>
    slotIds.map((slotId) => ({ studentId, slotId, entry: null }))
  );
  return setEntries(data, date, classId, changes);
}

/** Entri di lembar ini yang dicatat memakai pola lain, sehingga tidak terlihat di pola yang dibuka. */
export function otherPatternEntries(data: AppData, date: string, classId: string, schedule: SchedulePattern) {
  const sheet = getSheet(data, date, classId);
  const usedSlotIds = new Set(Object.values(sheet).flatMap((entries) => Object.keys(entries)));
  return data.schedulePatterns
    .filter((pattern) => pattern.id !== schedule.id)
    .map((pattern) => {
      const slotIds = pattern.slots.map((slot) => slot.id).filter((id) => usedSlotIds.has(id));
      const total = Object.values(sheet).reduce(
        (sum, entries) => sum + slotIds.filter((slotId) => entries[slotId]).length,
        0
      );
      return { pattern, slotIds, total };
    })
    .filter((item) => item.total > 0);
}

export interface SheetProgress {
  filled: number;
  expected: number;
  counts: StatusCounts;
}

export function sheetProgress(data: AppData, date: string, classId: string, schedule: SchedulePattern): SheetProgress {
  const sheet = getSheet(data, date, classId);
  const slots = trackedSlots(schedule);
  const counts = emptyCounts();
  let filled = 0;
  let expected = 0;
  for (const student of data.students) {
    if (student.classId !== classId) continue;
    expected += slots.length;
    for (const slot of slots) {
      const entry = sheet[student.id]?.[slot.id];
      if (!entry) continue;
      filled += 1;
      counts[entry.status] += 1;
    }
  }
  return { filled, expected, counts };
}

// ---------------------------------------------------------------- rekap

export interface DailyRow {
  student: Student;
  /** Satu teks per slot, sejajar dengan `slots`. `null` untuk slot pemisah. */
  cells: Array<string | null>;
  entries: Array<AttendanceEntry | undefined>;
}

export function buildDailyRows(data: AppData, date: string, classId: string, schedule: SchedulePattern): DailyRow[] {
  const sheet = getSheet(data, date, classId);
  return rosterForSheets(data, classId, [sheet]).map((student) => {
    const entries = schedule.slots.map((slot) => sheet[student.id]?.[slot.id]);
    return {
      student,
      entries,
      cells: schedule.slots.map((slot, index) => (slot.isAttendanceTracked ? entryText(entries[index]) : null))
    };
  });
}

export interface SummaryRow {
  student: Student;
  counts: StatusCounts;
  total: number;
  /** Bagian jam berstatus Hadir dari semua jam yang terisi, atau `null` kalau belum ada data. */
  presentRate: number | null;
}

export function buildSummaryRows(data: AppData, range: DateRange, classId: string): SummaryRow[] {
  const sheets = Object.entries(data.attendance)
    .filter(([date]) => date >= range.from && date <= range.to)
    .map(([, classes]) => classes[classId])
    .filter((sheet) => sheet !== undefined);

  return rosterForSheets(data, classId, sheets).map((student) => {
    const counts = emptyCounts();
    let total = 0;
    for (const sheet of sheets) {
      for (const entry of Object.values(sheet[student.id] ?? {})) {
        counts[entry.status] += 1;
        total += 1;
      }
    }
    return { student, counts, total, presentRate: total > 0 ? counts.present / total : null };
  });
}
