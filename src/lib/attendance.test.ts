import { describe, expect, it } from "vitest";
import {
  addClass,
  buildDailyRows,
  buildSummaryRows,
  deleteClass,
  deleteSchedulePattern,
  deleteStudents,
  fillPresent,
  getSheet,
  moveStudentInOrder,
  moveStudents,
  nextSlotName,
  otherPatternEntries,
  renameClass,
  scheduleForSheet,
  setEntries,
  setSortMode,
  sheetProgress,
  sortClasses,
  studentsForClass,
  updateSchedulePattern,
  updateStudent,
  validateStudent
} from "./attendance";
import { createDemoData, createEmptyData } from "./seed";
import type { AppData } from "./types";

const DATE = "2026-06-01"; // Senin
const CLASS = "class_1a";
const AHMAD = "student_class_1a_1";
const JUNE = { from: "2026-06-01", to: "2026-06-30" };

function demo(): AppData {
  return { ...createDemoData(DATE), attendance: {} };
}

const [regular, friday] = createEmptyData().schedulePatterns;

describe("lembar absensi", () => {
  it("mengisi semua jam wajib absen dengan Hadir", () => {
    const result = fillPresent(demo(), DATE, CLASS, regular);
    expect(result).toMatchObject({ filled: 56, kept: 0 });
    expect(sheetProgress(result.data, DATE, CLASS, regular)).toMatchObject({ filled: 56, expected: 56 });
    expect(getSheet(result.data, DATE, CLASS)[AHMAD].slot_break).toBeUndefined();
  });

  it("tidak menimpa status yang sudah dicatat saat Hadir Semua", () => {
    const data = setEntries(demo(), DATE, CLASS, [
      { studentId: AHMAD, slotId: "slot_1", entry: { status: "sick", note: "Demam" } }
    ]);
    const result = fillPresent(data, DATE, CLASS, regular);
    expect(result).toMatchObject({ filled: 55, kept: 1 });
    expect(getSheet(result.data, DATE, CLASS)[AHMAD].slot_1).toEqual({ status: "sick", note: "Demam" });
  });

  it("menyimpan Alpa sebagai entri, berbeda dari jam yang belum diisi", () => {
    const data = setEntries(demo(), DATE, CLASS, [{ studentId: AHMAD, slotId: "slot_1", entry: { status: "absent" } }]);
    const row = buildDailyRows(data, DATE, CLASS, regular)[0];
    expect(row.cells.slice(0, 3)).toEqual(["Alpa", "Belum diisi", null]);
    expect(buildSummaryRows(data, JUNE, CLASS)[0]).toMatchObject({ total: 1, counts: { absent: 1 } });
  });

  it("tidak menyisakan data kosong setelah entri dihapus", () => {
    const filled = setEntries(demo(), DATE, CLASS, [{ studentId: AHMAD, slotId: "slot_1", entry: { status: "present" } }]);
    const cleared = setEntries(filled, DATE, CLASS, [{ studentId: AHMAD, slotId: "slot_1", entry: null }]);
    expect(cleared.attendance).toEqual({});
    expect(filled.attendance).not.toEqual({});
  });
});

describe("pola jam", () => {
  it("dipilih menurut hari, kecuali lembarnya sudah terisi pola lain", () => {
    const data = demo();
    expect(scheduleForSheet(data, "2026-06-05", CLASS).name).toBe("Jumat");
    expect(scheduleForSheet(data, DATE, CLASS).name).toBe("Hari Biasa");
    const filled = fillPresent(data, "2026-06-05", CLASS, regular).data;
    expect(scheduleForSheet(filled, "2026-06-05", CLASS).name).toBe("Hari Biasa");
  });

  it("mendeteksi entri dari pola lain yang akan terhitung dobel", () => {
    const data = fillPresent(demo(), DATE, CLASS, friday).data;
    expect(otherPatternEntries(data, DATE, CLASS, regular)).toMatchObject([{ total: 32, pattern: { name: "Jumat" } }]);
    expect(otherPatternEntries(data, DATE, CLASS, friday)).toEqual([]);
  });

  it("memindahkan hari ke pola terakhir yang memakainya", () => {
    const data = updateSchedulePattern(demo(), { ...friday, days: [5, 6] });
    expect(data.schedulePatterns[0].days).toEqual([0, 1, 2, 3, 4]);
  });

  it("selalu menyisakan satu pola", () => {
    const one = deleteSchedulePattern(demo(), regular.id);
    expect(one.activeSchedulePatternId).toBe(friday.id);
    expect(deleteSchedulePattern(one, friday.id)).toBe(one);
  });

  it("memberi nama slot baru yang belum dipakai", () => {
    expect(nextSlotName(regular.slots)).toBe("Jam 8");
    expect(nextSlotName([regular.slots[1]])).toBe("Jam 3");
  });
});

describe("kelas", () => {
  it("diurutkan alami dan menolak nama kembar", () => {
    const names = ["Kelas 2A", "Kelas 1A", "Kelas 10A", "Kelas 1B"].map((name) => ({ id: name, name }));
    expect(sortClasses(names).map((item) => item.name)).toEqual(["Kelas 1A", "Kelas 1B", "Kelas 2A", "Kelas 10A"]);
    const data = demo();
    expect(addClass(data, " kelas 1a ")).toBe(data);
    expect(renameClass(data, "class_2a", "Kelas 1A")).toBe(data);
    expect(renameClass(data, CLASS, "kelas 1A").classes[0].name).toBe("kelas 1A");
  });

  it("dihapus bersama siswa, absensi, dan urutannya", () => {
    const filled = setSortMode(fillPresent(demo(), DATE, CLASS, regular).data, CLASS, "custom");
    const data = deleteClass(filled, CLASS);
    expect(data.students.every((student) => student.classId === "class_2a")).toBe(true);
    expect(data.attendance).toEqual({});
    expect(data.studentOrderByClass[CLASS]).toBeUndefined();
    expect(data.studentSortModeByClass[CLASS]).toBeUndefined();
  });
});

describe("siswa", () => {
  it("memakai urutan sendiri di lembar dan rekap", () => {
    const data = moveStudentInOrder(setSortMode(demo(), CLASS, "custom"), CLASS, AHMAD, 1);
    const names = ["Aisyah Rahma", "Ahmad Fauzan"];
    expect(studentsForClass(data, CLASS).slice(0, 2).map((student) => student.name)).toEqual(names);
    expect(buildDailyRows(data, DATE, CLASS, regular).slice(0, 2).map((row) => row.student.name)).toEqual(names);
    expect(buildSummaryRows(data, JUNE, CLASS).slice(0, 2).map((row) => row.student.name)).toEqual(names);
  });

  it("tetap ada di rekap kelas lama setelah pindah kelas", () => {
    const filled = fillPresent(demo(), DATE, CLASS, regular).data;
    const data = moveStudents(filled, [AHMAD], "class_2a");
    expect(buildSummaryRows(data, JUNE, CLASS).find((row) => row.student.id === AHMAD)?.total).toBe(7);
    expect(buildSummaryRows(data, JUNE, "class_2a").find((row) => row.student.id === AHMAD)?.total).toBe(0);
    expect(buildSummaryRows(data, { from: "2026-07-01", to: "2026-07-31" }, CLASS)).toHaveLength(7);
    expect(sheetProgress(data, DATE, CLASS, regular)).toMatchObject({ filled: 49, expected: 49 });
  });

  it("dihapus bersama absensinya", () => {
    const data = deleteStudents(fillPresent(demo(), DATE, CLASS, regular).data, [AHMAD]);
    expect(getSheet(data, DATE, CLASS)[AHMAD]).toBeUndefined();
    expect(Object.keys(getSheet(data, DATE, CLASS))).toHaveLength(7);
  });

  it("menolak NIS dan nama kembar", () => {
    const data = demo();
    const input = { name: "Baru", classId: CLASS, nis: "1001" };
    expect(validateStudent(data, input)).toContain("Ahmad Fauzan");
    expect(validateStudent(data, input, AHMAD)).toBeNull();
    expect(validateStudent(data, { name: "ahmad fauzan", classId: CLASS })).toContain("sudah ada");
    expect(validateStudent(data, { name: "ahmad fauzan", classId: CLASS, nis: "9" })).toBeNull();
    expect(validateStudent(data, { name: " ", classId: CLASS })).toContain("wajib");
  });

  it("dirapikan saat disimpan", () => {
    const data = updateStudent(demo(), AHMAD, { name: " Ahmad F. ", classId: CLASS, nis: " ", gender: "L" });
    expect(data.students.find((student) => student.id === AHMAD)).toEqual({
      id: AHMAD, name: "Ahmad F.", classId: CLASS, nis: undefined, gender: "L", note: undefined
    });
  });
});

describe("rekap", () => {
  it("hanya menghitung tanggal dalam periode", () => {
    let data = demo();
    for (const date of ["2026-05-31", "2026-06-01", "2026-06-30", "2026-07-01"]) {
      data = setEntries(data, date, CLASS, [{ studentId: AHMAD, slotId: "slot_1", entry: { status: "present" } }]);
    }
    data = setEntries(data, DATE, CLASS, [{ studentId: AHMAD, slotId: "slot_2", entry: { status: "sick" } }]);
    const row = buildSummaryRows(data, JUNE, CLASS)[0];
    expect(row.total).toBe(3);
    expect(row.presentRate).toBeCloseTo(2 / 3);
  });
});
