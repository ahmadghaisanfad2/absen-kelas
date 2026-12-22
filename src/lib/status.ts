import type { AttendanceEntry, AttendanceStatus, StatusCounts } from "./types";

/** Kode satu huruf dipakai di lembar absensi, sebagai tombol pintas, dan di file data. */
export const STATUSES: Array<{ key: AttendanceStatus; label: string; code: string }> = [
  { key: "present", label: "Hadir", code: "H" },
  { key: "permission", label: "Izin", code: "I" },
  { key: "sick", label: "Sakit", code: "S" },
  { key: "absent", label: "Alpa", code: "A" },
  { key: "duty", label: "Tugas/Piket", code: "T" },
  { key: "other", label: "Lainnya", code: "L" }
];

const byKey = Object.fromEntries(STATUSES.map((status) => [status.key, status]));
const byCode = Object.fromEntries(STATUSES.map((status) => [status.code, status.key]));

export function statusCode(status: AttendanceStatus) {
  return byKey[status].code;
}

export function statusFromCode(code: string): AttendanceStatus | undefined {
  return byCode[code.toUpperCase()];
}

export function isStatus(value: unknown): value is AttendanceStatus {
  return STATUSES.some((status) => status.key === value);
}

export function statusLabel(status: AttendanceStatus) {
  return byKey[status].label;
}

/** Teks lengkap untuk rekap: status, atau keterangan "Lainnya", diikuti catatan. */
export function entryText(entry: AttendanceEntry | undefined) {
  if (!entry) return "Belum diisi";
  const custom = entry.status === "other" ? entry.customStatus?.trim() : "";
  const note = entry.note?.trim();
  return `${custom || statusLabel(entry.status)}${note ? ` (${note})` : ""}`;
}

export function emptyCounts(): StatusCounts {
  return { present: 0, permission: 0, sick: 0, absent: 0, duty: 0, other: 0 };
}
