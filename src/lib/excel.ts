import type { CellValue, Workbook, Worksheet } from "exceljs";
import { addClass, buildDailyRows, buildSummaryRows, classNameById, findClassByName, scheduleForSheet } from "./attendance";
import { formatLongDate, formatMonth, formatShortDate, monthRange, type DateRange } from "./dates";
import { genderCode } from "./gender";
import { makeId } from "./ids";
import { STATUSES } from "./status";
import type { AppData, AttendanceStatus, ClassGroup, Student } from "./types";

// ExcelJS besar, jadi baru dimuat saat dibutuhkan.
async function createWorkbook(): Promise<Workbook> {
  const { default: ExcelJS } = await import("exceljs");
  return new ExcelJS.Workbook();
}

async function toBytes(workbook: Workbook) {
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

// ---------------------------------------------------------------- import siswa

const HEADER_ALIASES = {
  name: ["nama_siswa", "nama", "nama_lengkap", "nama_santri", "nama_peserta_didik", "name"],
  className: ["kelas", "rombel", "nama_kelas", "class"],
  nis: ["nis", "nisn", "no_induk", "nomor_induk"],
  gender: ["jenis_kelamin", "jk", "l/p", "lp", "gender"],
  note: ["catatan", "keterangan", "note"]
} satisfies Record<string, string[]>;

type ImportField = keyof typeof HEADER_ALIASES;
export type ImportRow = Record<ImportField, string> & { line: number };

/** Sel Excel bisa berisi rumus, tautan, atau teks berformat; ambil teks yang terlihat saja. */
export function cellText(value: CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value !== "object") return String(value).replace(/\s+/g, " ").trim();
  if ("richText" in value) return value.richText.map((part) => part.text).join("").trim();
  if ("text" in value) return cellText(value.text as CellValue);
  if ("result" in value) return cellText(value.result as CellValue);
  return "";
}

function findHeader(sheet: Worksheet) {
  for (let line = 1; line <= Math.min(sheet.rowCount, 15); line += 1) {
    const columns: Partial<Record<ImportField, number>> = {};
    sheet.getRow(line).eachCell((cell, column) => {
      const header = cellText(cell.value).toLowerCase().replace(/[\s*:]+/g, " ").trim().replace(/ /g, "_");
      for (const field of Object.keys(HEADER_ALIASES) as ImportField[]) {
        if (HEADER_ALIASES[field].includes(header)) columns[field] ??= column;
      }
    });
    if (columns.name && columns.className) return { line, columns };
  }
  return null;
}

export async function parseStudentFile(contents: ArrayBuffer): Promise<ImportRow[]> {
  const workbook = await createWorkbook();
  try {
    await workbook.xlsx.load(contents);
  } catch {
    throw new Error("File tidak bisa dibaca. Pastikan formatnya .xlsx (di Excel: Simpan Sebagai → Excel Workbook).");
  }

  for (const sheet of workbook.worksheets) {
    const header = findHeader(sheet);
    if (!header) continue;
    const rows: ImportRow[] = [];
    sheet.eachRow((row, line) => {
      if (line <= header.line) return;
      const read = (field: ImportField) => {
        const column = header.columns[field];
        return column ? cellText(row.getCell(column).value) : "";
      };
      const item = {
        line,
        name: read("name"),
        className: read("className"),
        nis: read("nis"),
        gender: read("gender"),
        note: read("note")
      };
      if (item.name || item.className || item.nis) rows.push(item);
    });
    if (rows.length === 0) throw new Error("File terbaca, tapi belum ada baris siswa di bawah judul kolom.");
    return rows;
  }
  throw new Error("Kolom nama_siswa dan kelas tidak ditemukan. Pakai template supaya judul kolomnya cocok.");
}

export interface ImportPlan {
  data: AppData;
  added: Student[];
  newClasses: ClassGroup[];
  skipped: Array<{ line: number; name: string; reason: string }>;
}

export function planImport(data: AppData, rows: ImportRow[]): ImportPlan {
  let next = data;
  const added: Student[] = [];
  const newClasses: ClassGroup[] = [];
  const skipped: ImportPlan["skipped"] = [];
  const byNis = new Map(data.students.flatMap((student) => (student.nis ? [[student.nis, student] as const] : [])));
  const nameKey = (classId: string, name: string) => `${classId}\n${name.toLowerCase()}`;
  const byName = new Map<string, Student>();
  for (const student of data.students) byName.set(nameKey(student.classId, student.name), student);

  for (const row of rows) {
    const skip = (reason: string) => skipped.push({ line: row.line, name: row.name || "(tanpa nama)", reason });
    if (!row.name) {
      skip("Nama siswa kosong");
      continue;
    }
    if (!row.className) {
      skip("Kelas kosong");
      continue;
    }
    const sameNis = row.nis ? byNis.get(row.nis) : undefined;
    if (sameNis) {
      skip(`NIS ${row.nis} sudah dipakai ${sameNis.name} (${classNameById(next.classes, sameNis.classId)})`);
      continue;
    }
    let target = findClassByName(next.classes, row.className);
    const sameName = target && byName.get(nameKey(target.id, row.name));
    if (sameName && (!row.nis || !sameName.nis)) {
      skip("Sudah ada di kelas ini");
      continue;
    }
    if (!target) {
      next = addClass(next, row.className);
      target = findClassByName(next.classes, row.className)!;
      newClasses.push(target);
    }
    const student: Student = {
      id: makeId("student"),
      name: row.name,
      classId: target.id,
      nis: row.nis || undefined,
      gender: genderCode(row.gender) || undefined,
      note: row.note || undefined
    };
    added.push(student);
    if (student.nis) byNis.set(student.nis, student);
    byName.set(nameKey(target.id, row.name), student);
  }

  return { data: { ...next, students: [...data.students, ...added] }, added, newClasses, skipped };
}

export async function createStudentTemplate() {
  const workbook = await createWorkbook();
  const sheet = workbook.addWorksheet("Template Siswa");
  sheet.columns = [
    { header: "nama_siswa", width: 30 },
    { header: "kelas", width: 16 },
    { header: "nis", width: 14, style: { numFmt: "@" } },
    { header: "jenis_kelamin", width: 16 },
    { header: "catatan", width: 28 }
  ];
  sheet.addRows([
    ["Ahmad Fauzan", "Kelas 1A", "1001", "L", "Contoh, hapus baris ini"],
    ["Aisyah Rahma", "Kelas 1A", "1002", "P", "Contoh, hapus baris ini"]
  ]);
  sheet.getRow(1).font = { name: "Calibri", size: 11, bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  return toBytes(workbook);
}

// ---------------------------------------------------------------- export rekap

export type Report = { kind: "daily"; date: string } | { kind: "monthly"; month: string } | { kind: "range"; range: DateRange };

export const SUMMARY_HEADERS = [...STATUSES.map((status) => status.label), "Total Jam", "% Hadir"];

export function reportTitle(report: Report) {
  if (report.kind === "daily") return "Rekap Absensi Harian";
  return report.kind === "monthly" ? "Rekap Absensi Bulanan" : "Rekap Absensi Per Periode";
}

export function reportPeriod(report: Report) {
  if (report.kind === "daily") return formatLongDate(report.date);
  if (report.kind === "monthly") return formatMonth(report.month);
  return `${formatShortDate(report.range.from)} – ${formatShortDate(report.range.to)}`;
}

export function reportRange(report: Exclude<Report, { kind: "daily" }>) {
  return report.kind === "monthly" ? monthRange(report.month) : report.range;
}

const STATUS_FILL: Partial<Record<AttendanceStatus, string>> = {
  permission: "FFDCEBFA",
  sick: "FFFDF0C8",
  absent: "FFFBD9D5",
  duty: "FFEAE2FB",
  other: "FFE9EDF0"
};

/** Nama sheet Excel: maksimal 31 huruf, tanpa karakter khusus, dan tidak boleh kembar. */
export function uniqueSheetName(name: string, used: string[]) {
  const base = name.replace(/[\\/?*[\]:]/g, " ").replace(/^'+|'+$/g, "").trim() || "Kelas";
  const taken = new Set(["history", ...used.map((item) => item.toLowerCase())]);
  let candidate = base.slice(0, 31).trim();
  for (let number = 2; taken.has(candidate.toLowerCase()); number += 1) {
    const suffix = ` (${number})`;
    candidate = base.slice(0, 31 - suffix.length).trim() + suffix;
  }
  return candidate;
}

export async function createReportWorkbook(data: AppData, report: Report, classIds: string[]) {
  const workbook = await createWorkbook();
  const border = { style: "thin" as const, color: { argb: "FFC4D1CC" } };

  for (const classId of classIds) {
    const className = classNameById(data.classes, classId);
    const sheet = workbook.addWorksheet(uniqueSheetName(className, workbook.worksheets.map((item) => item.name)), {
      pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
    });
    const { headers, rows, fills } = reportTable(data, report, classId);

    const info = [data.institutionName.trim(), reportTitle(report), `${className} · ${reportPeriod(report)}`].filter(Boolean);
    info.forEach((line, index) => {
      sheet.addRow([line]);
      sheet.mergeCells(index + 1, 1, index + 1, headers.length);
      sheet.getRow(index + 1).font = { name: "Calibri", bold: index < info.length - 1, size: index === 0 ? 14 : 11 };
    });
    sheet.addRow([]);

    const headerRow = sheet.addRow(headers);
    headerRow.font = { name: "Calibri", size: 11, bold: true };
    headerRow.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE3F0EA" } };
    });
    sheet.addRows(rows);

    for (let line = headerRow.number; line <= headerRow.number + rows.length; line += 1) {
      headers.forEach((_, index) => {
        const cell = sheet.getCell(line, index + 1);
        cell.border = { top: border, left: border, bottom: border, right: border };
        cell.alignment = { vertical: "middle", horizontal: index === 1 ? "left" : "center", wrapText: true };
        const fill = line > headerRow.number ? fills?.[line - headerRow.number - 1]?.[index] : undefined;
        if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
        if (headers[index] === "% Hadir") cell.numFmt = "0%";
      });
    }
    headers.forEach((header, index) => {
      sheet.getColumn(index + 1).width = [5, 30, 14][index] ?? Math.max(12, Math.min(22, header.length + 4));
    });
    sheet.views = [{ state: "frozen", xSplit: 2, ySplit: headerRow.number }];
    sheet.pageSetup.printTitlesRow = `${headerRow.number}:${headerRow.number}`;
  }
  return toBytes(workbook);
}

function reportTable(data: AppData, report: Report, classId: string) {
  if (report.kind === "daily") {
    const schedule = scheduleForSheet(data, report.date, classId);
    const rows = buildDailyRows(data, report.date, classId, schedule);
    return {
      headers: ["No", "Nama Siswa", "NIS", ...schedule.slots.map((slot, index) => slot.name.trim() || `Slot ${index + 1}`)],
      rows: rows.map((row, index) => [index + 1, row.student.name, row.student.nis ?? "", ...row.cells.map((cell) => cell ?? "–")]),
      fills: rows.map((row) => [undefined, undefined, undefined, ...row.entries.map((entry) => entry && STATUS_FILL[entry.status])])
    };
  }
  return {
    headers: ["No", "Nama Siswa", "NIS", ...SUMMARY_HEADERS],
    rows: buildSummaryRows(data, reportRange(report), classId).map((row, index) => [
      index + 1,
      row.student.name,
      row.student.nis ?? "",
      ...STATUSES.map((status) => row.counts[status.key]),
      row.total,
      row.presentRate ?? ""
    ])
  };
}

export function reportFileName(data: AppData, report: Report, classIds: string[]) {
  const slug =
    classIds.length === 1
      ? classNameById(data.classes, classIds[0]).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "kelas"
      : classIds.length === data.classes.length
        ? "semua-kelas"
        : `${classIds.length}-kelas`;
  if (report.kind === "daily") return `rekap-harian-${slug}-${report.date}.xlsx`;
  if (report.kind === "monthly") return `rekap-bulanan-${slug}-${report.month}.xlsx`;
  return `rekap-periode-${slug}-${report.range.from}-sampai-${report.range.to}.xlsx`;
}
