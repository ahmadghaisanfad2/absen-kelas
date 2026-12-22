import { fillPresent, setEntries } from "./attendance";
import { todayIso } from "./dates";
import type { AppData, SchedulePattern } from "./types";

function defaultPatterns(): SchedulePattern[] {
  return [
    {
      id: "schedule_regular",
      name: "Hari Biasa",
      days: [0, 1, 2, 3, 4, 6],
      slots: [
        { id: "slot_1", name: "Jam 1", isAttendanceTracked: true },
        { id: "slot_2", name: "Jam 2", isAttendanceTracked: true },
        { id: "slot_break", name: "Istirahat", isAttendanceTracked: false },
        { id: "slot_3", name: "Jam 3", isAttendanceTracked: true },
        { id: "slot_4", name: "Jam 4", isAttendanceTracked: true },
        { id: "slot_5", name: "Jam 5", isAttendanceTracked: true },
        { id: "slot_6", name: "Jam 6", isAttendanceTracked: true },
        { id: "slot_7", name: "Jam 7", isAttendanceTracked: true }
      ]
    },
    {
      id: "schedule_friday",
      name: "Jumat",
      days: [5],
      slots: [
        { id: "slot_f1", name: "Jam 1", isAttendanceTracked: true },
        { id: "slot_f2", name: "Jam 2", isAttendanceTracked: true },
        { id: "slot_dhuha", name: "Dhuha", isAttendanceTracked: false },
        { id: "slot_f3", name: "Jam 3", isAttendanceTracked: true },
        { id: "slot_f4", name: "Jam 4", isAttendanceTracked: true }
      ]
    }
  ];
}

/** Titik awal pemasangan baru: belum ada siswa, pola jam umum sudah siap diubah. */
export function createEmptyData(): AppData {
  return {
    institutionName: "",
    classes: [],
    students: [],
    studentOrderByClass: {},
    studentSortModeByClass: {},
    schedulePatterns: defaultPatterns(),
    activeSchedulePatternId: "schedule_regular",
    attendance: {}
  };
}

const DEMO_STUDENTS: Record<string, Array<[string, string]>> = {
  class_1a: [
    ["Ahmad Fauzan", "L"],
    ["Aisyah Rahma", "P"],
    ["Bilal Hannan", "L"],
    ["Fatimah Azzahra", "P"],
    ["Hasan Basri", "L"],
    ["Khadijah Salma", "P"],
    ["Luqman Hakim", "L"],
    ["Maryam Safitri", "P"]
  ],
  class_2a: [
    ["Ibrahim Yusuf", "L"],
    ["Nadia Zahra", "P"],
    ["Rafi Ramadhan", "L"],
    ["Safiyyah Nur", "P"],
    ["Umar Abdillah", "L"],
    ["Zaki Mubarak", "L"]
  ]
};

/** Data contoh untuk mencoba aplikasi. Semua nama fiktif. */
export function createDemoData(date = todayIso()): AppData {
  const base: AppData = {
    ...createEmptyData(),
    institutionName: "Sekolah Contoh",
    classes: [
      { id: "class_1a", name: "Kelas 1A" },
      { id: "class_2a", name: "Kelas 2A" }
    ],
    students: Object.entries(DEMO_STUDENTS).flatMap(([classId, students]) =>
      students.map(([name, gender], index) => ({
        id: `student_${classId}_${index + 1}`,
        name,
        classId,
        nis: `${classId === "class_1a" ? 1 : 2}${String(index + 1).padStart(3, "0")}`,
        gender
      }))
    )
  };
  const schedule = base.schedulePatterns.find((pattern) => pattern.days.includes(new Date(`${date}T00:00:00`).getDay()))!;
  const [first, second] = schedule.slots;
  const withExceptions = setEntries(base, date, "class_1a", [
    { studentId: "student_class_1a_3", slotId: first.id, entry: { status: "duty", note: "Piket gerbang" } },
    { studentId: "student_class_1a_6", slotId: first.id, entry: { status: "sick" } },
    { studentId: "student_class_1a_6", slotId: second.id, entry: { status: "sick" } }
  ]);
  return fillPresent(withExceptions, date, "class_1a", schedule).data;
}
