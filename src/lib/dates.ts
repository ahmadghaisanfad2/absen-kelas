export const DAY_LABELS = ["Ahad", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const DAY_SHORT = ["Ahd", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function toIso(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${month}-${day}`;
}

function parseIso(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** Tanggal hari ini menurut jam komputer, bukan UTC. */
export function todayIso(now = new Date()) {
  return toIso(now);
}

/** Benar hanya untuk tanggal yang memang ada di kalender dan tahunnya masuk akal. */
export function isValidDate(value: string) {
  return /^2\d{3}-\d{2}-\d{2}$/.test(value) && toIso(parseIso(value)) === value;
}

export function addDays(date: string, amount: number) {
  const next = parseIso(date);
  next.setDate(next.getDate() + amount);
  return toIso(next);
}

export function weekday(date: string) {
  return parseIso(date).getDay();
}

export function monthKeyFromDate(date: string) {
  return date.slice(0, 7);
}

export function monthRange(monthKey: string): DateRange {
  const [year, month] = monthKey.split("-").map(Number);
  return { from: `${monthKey}-01`, to: toIso(new Date(year, month, 0)) };
}

export interface DateRange {
  from: string;
  to: string;
}

/** Semester ganjil Juli–Desember, genap Januari–Juni. */
export function semesterRange(date: string): DateRange {
  const year = date.slice(0, 4);
  return Number(date.slice(5, 7)) >= 7
    ? { from: `${year}-07-01`, to: `${year}-12-31` }
    : { from: `${year}-01-01`, to: `${year}-06-30` };
}

export function formatLongDate(date: string) {
  const text = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(parseIso(date));
  return `${DAY_LABELS[weekday(date)]}, ${text}`;
}

export function formatShortDate(date: string) {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(parseIso(date));
}

export function formatMonth(monthKey: string) {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(parseIso(`${monthKey}-01`));
}

export function daysBetween(from: string, to: string) {
  return Math.round((parseIso(to).getTime() - parseIso(from).getTime()) / 86_400_000);
}
