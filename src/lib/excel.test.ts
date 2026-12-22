import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { setEntries, updateSchedulePattern } from "./attendance";
import {
  createReportWorkbook,
  createStudentTemplate,
  parseStudentFile,
  planImport,
  reportFileName,
  uniqueSheetName
} from "./excel";
import { createDemoData } from "./seed";

const DATE = "2026-06-01";

async function fileFrom(build: (sheet: ExcelJS.Worksheet) => void) {
  const workbook = new ExcelJS.Workbook();
  build(workbook.addWorksheet("Data"));
  return workbook.xlsx.writeBuffer() as Promise<ArrayBuffer>;
}

async function open(bytes: Uint8Array) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes.buffer as ArrayBuffer);
  return workbook;
}

describe("import siswa", () => {
  it("membaca template sendiri", async () => {
    const rows = await parseStudentFile((await createStudentTemplate()).buffer as ArrayBuffer);
    expect(rows.map((row) => row.name)).toEqual(["Ahmad Fauzan", "Aisyah Rahma"]);
  });

  it("menemukan judul kolom di bawah kop, dengan kolom kosong dan sel berformat", async () => {
    const rows = await parseStudentFile(
      await fileFrom((sheet) => {
        sheet.addRow(["DATA SISWA SDN 1"]);
        sheet.addRow([]);
        sheet.addRow([null, "No", "Nama Lengkap", "L/P", "Rombel", "NISN"]);
        sheet.addRow([null, 1, { richText: [{ text: "Budi " }, { text: "Santoso" }] }, "Laki-laki", "Kelas 3", 12345]);
        sheet.addRow([null, 2, { text: "Citra", hyperlink: "https://contoh.id" }, "p", { formula: '"Kelas "&3', result: "Kelas 3" }, null]);
        sheet.addRow([]);
      })
    );
    expect(rows).toEqual([
      { line: 4, name: "Budi Santoso", className: "Kelas 3", nis: "12345", gender: "Laki-laki", note: "" },
      { line: 5, name: "Citra", className: "Kelas 3", nis: "", gender: "p", note: "" }
    ]);
  });

  it("menjelaskan file yang tidak cocok", async () => {
    await expect(parseStudentFile(new TextEncoder().encode("bukan excel").buffer as ArrayBuffer)).rejects.toThrow(".xlsx");
    await expect(parseStudentFile(await fileFrom((sheet) => sheet.addRow(["a", "b"])))).rejects.toThrow("nama_siswa");
  });

  it("merencanakan siswa baru, kelas baru, dan alasan baris dilewati", () => {
    const row = (line: number, name: string, className: string, nis = "", gender = "") => ({ line, name, className, nis, gender, note: "" });
    const plan = planImport(createDemoData(DATE), [
      row(2, "Budi", "Kelas 3", "77", "Laki-laki"),
      row(3, "budi", "kelas 3"),
      row(4, "Ahmad Fauzan", "Kelas 1A", "1001"),
      row(5, "", "Kelas 1A"),
      row(6, "Dewi", ""),
      row(7, "Eka", "Kelas 1A")
    ]);
    expect(plan.added.map((student) => [student.name, student.gender])).toEqual([["Budi", "L"], ["Eka", undefined]]);
    expect(plan.newClasses.map((item) => item.name)).toEqual(["Kelas 3"]);
    expect(plan.skipped.map((item) => item.line)).toEqual([3, 4, 5, 6]);
    expect(plan.data.students).toHaveLength(16);
  });
});

describe("export rekap", () => {
  it("menjaga semua kolom walau nama slot kembar atau berupa angka", async () => {
    const base = createDemoData(DATE);
    const pattern = {
      ...base.schedulePatterns[0],
      slots: ["2", "1", "Jam", "Jam", "nis"].map((name, index) => ({ id: `s${index}`, name, isAttendanceTracked: true }))
    };
    const data = setEntries(updateSchedulePattern({ ...base, attendance: {} }, pattern), DATE, "class_1a", [
      { studentId: "student_class_1a_1", slotId: "s3", entry: { status: "sick", note: "Demam" } }
    ]);
    const sheet = (await open(await createReportWorkbook(data, { kind: "daily", date: DATE }, ["class_1a"]))).worksheets[0];
    expect(sheet.getCell("A1").value).toBe("Sekolah Contoh");
    expect((sheet.getRow(5).values as unknown[]).slice(1)).toEqual(["No", "Nama Siswa", "NIS", "2", "1", "Jam", "Jam", "nis"]);
    expect(sheet.getRow(6).getCell(6).value).toBe("Belum diisi");
    expect(sheet.getRow(6).getCell(7).value).toBe("Sakit (Demam)");
  });

  it("membuat satu sheet per kelas walau namanya mirip", async () => {
    const long = "Kelas Persiapan Tahfizh Putra Angkatan";
    const data = {
      ...createDemoData(DATE),
      classes: [{ id: "class_1a", name: `${long} A` }, { id: "class_2a", name: `${long} B` }]
    };
    const workbook = await open(await createReportWorkbook(data, { kind: "monthly", month: "2026-06" }, ["class_1a", "class_2a"]));
    expect(workbook.worksheets).toHaveLength(2);
    const row = workbook.worksheets[0].getRow(6);
    expect((row.values as unknown[]).slice(2, 5)).toEqual(["Ahmad Fauzan", "1001", 7]);
    expect(row.getCell(11).value).toBe(1);
  });

  it("memberi nama sheet dan file yang aman", () => {
    expect(uniqueSheetName("7/A: [Putra]", [])).toBe("7 A   Putra");
    expect(uniqueSheetName("kelas 1", ["Kelas 1"])).toBe("kelas 1 (2)");
    expect(uniqueSheetName("???", [])).toBe("Kelas");
    const data = { ...createDemoData(DATE), classes: [{ id: "a", name: "7/A Putra" }, { id: "b", name: "B" }] };
    expect(reportFileName(data, { kind: "daily", date: DATE }, ["a"])).toBe("rekap-harian-7-a-putra-2026-06-01.xlsx");
    expect(reportFileName(data, { kind: "monthly", month: "2026-06" }, ["a", "b"])).toBe("rekap-bulanan-semua-kelas-2026-06.xlsx");
  });
});
