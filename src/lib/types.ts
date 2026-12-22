export type AttendanceStatus =
  | "present"
  | "permission"
  | "sick"
  | "absent"
  | "duty"
  | "other";

export type StudentSortMode = "az" | "custom" | "male-first" | "female-first";

export interface ClassGroup {
  id: string;
  name: string;
}

export interface Student {
  id: string;
  name: string;
  classId: string;
  nis?: string;
  gender?: string;
  note?: string;
}

export interface LessonSlot {
  id: string;
  name: string;
  isAttendanceTracked: boolean;
}

export interface SchedulePattern {
  id: string;
  name: string;
  slots: LessonSlot[];
  /** Hari pola ini dipilih otomatis. 0 = Ahad, 6 = Sabtu. */
  days: number[];
}

export interface AttendanceEntry {
  status: AttendanceStatus;
  customStatus?: string;
  note?: string;
}

/** studentId → slotId → entri. */
export type ClassSheet = Record<string, Record<string, AttendanceEntry>>;

/** tanggal (YYYY-MM-DD) → classId → lembar absensi. Jam yang belum diisi tidak punya entri. */
export type AttendanceBook = Record<string, Record<string, ClassSheet>>;

export interface AppData {
  institutionName: string;
  classes: ClassGroup[];
  students: Student[];
  studentOrderByClass: Record<string, string[]>;
  studentSortModeByClass: Record<string, StudentSortMode>;
  schedulePatterns: SchedulePattern[];
  activeSchedulePatternId: string;
  attendance: AttendanceBook;
  /** Kapan terakhir operator menyimpan backup sendiri (ISO). */
  lastBackupAt?: string;
}

export type StatusCounts = Record<AttendanceStatus, number>;
