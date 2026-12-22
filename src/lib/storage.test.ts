import { describe, expect, it } from "vitest";
import { fillPresent, setEntries } from "./attendance";
import { createDemoData, createEmptyData } from "./seed";
import {
  CORE_FILE,
  createBackup,
  DataSaver,
  describeBackupName,
  loadAppData,
  parseBackup,
  readAppData,
  recoverFromBackup,
  setAsideDamage,
  writeDailyBackup,
  type DataDriver
} from "./storage";

const DATE = "2026-06-01";

function memoryDriver(files: Record<string, string> = {}) {
  const log: string[] = [];
  const quarantined: string[] = [];
  const backups: Record<string, string> = {};
  const driver: DataDriver & { fail: boolean } = {
    fail: false,
    readAll: async () => ({ ...files }),
    async write(name, contents) {
      await Promise.resolve();
      if (driver.fail) throw new Error("Disk penuh");
      log.push(name);
      files[name] = contents;
    },
    async remove(name) {
      log.push(`hapus ${name}`);
      delete files[name];
    },
    async quarantine(name) {
      quarantined.push(name);
      delete files[name];
    },
    backups: {
      list: async () => Object.keys(backups),
      read: async (name) => backups[name],
      write: async (name, contents) => void (backups[name] = contents)
    }
  };
  return { driver, files, log, quarantined, backups };
}

/** Bentuk yang benar-benar ditulis versi 0.1.x ke localStorage. */
function legacyData() {
  const record = (studentId: string, slotId: string, extra: object) => ({
    id: `${DATE}:class_1a:${studentId}:${slotId}`, date: DATE, classId: "class_1a", studentId, slotId,
    updatedAt: "2026-06-01T01:00:00Z", ...extra
  });
  const attendance = Object.fromEntries(
    [
      record("student_ahmad", "slot_1", { status: "present" }),
      record("student_ahmad", "slot_2", { status: "duty", note: "Piket gerbang" }),
      record("student_ahmad", "slot_3", { status: "other", customStatus: "Lomba", note: "Tingkat kota" })
    ].map((item) => [item.id, item])
  );
  const { schedulePatterns } = createEmptyData();
  return {
    institutionName: "SDN 1",
    classes: [{ id: "class_1a", name: "Kelas 1A", description: "Contoh kelas awal" }],
    students: [{ id: "student_ahmad", name: "Ahmad Fauzan", classId: "class_1a", nis: "1001", gender: "L" }],
    studentOrderByClass: { class_1a: ["student_ahmad"] },
    studentSortModeByClass: { class_1a: "custom" },
    schedulePatterns: schedulePatterns.map(({ days: _days, ...pattern }) => pattern),
    attendance,
    activeSchedulePatternId: "schedule_regular",
    updatedAt: "2026-06-01T01:00:00Z"
  };
}

const EXPECTED_SHEET = {
  student_ahmad: {
    slot_1: { status: "present" },
    slot_2: { status: "duty", note: "Piket gerbang" },
    slot_3: { status: "other", customStatus: "Lomba", note: "Tingkat kota" }
  }
};

describe("pindah dari versi 0.1", () => {
  it("membawa semua data localStorage lama ke file baru", async () => {
    const { driver, files } = memoryDriver();
    const loaded = await loadAppData(driver, JSON.stringify(legacyData()));
    if (loaded.kind !== "ready") throw new Error(loaded.kind);
    expect(loaded.data.attendance[DATE].class_1a).toEqual(EXPECTED_SHEET);
    expect(loaded.data.schedulePatterns[1].days).toEqual([5]);

    await new DataSaver(driver, loaded.saved, loaded.files).save(loaded.data);
    expect(Object.keys(files).sort()).toEqual(["absensi-2026-06.json", CORE_FILE]);
    const reloaded = await loadAppData(driver, "diabaikan karena file sudah ada");
    expect(reloaded).toMatchObject({ kind: "ready", data: loaded.data });
  });

  it("menerima file backup versi 1", () => {
    const { data } = parseBackup(JSON.stringify({ app: "absen-kelas", version: 1, data: legacyData() }));
    expect(data.attendance[DATE].class_1a).toEqual(EXPECTED_SHEET);
    expect(data.institutionName).toBe("SDN 1");
  });
});

describe("backup", () => {
  it("bolak-balik tanpa kehilangan data", () => {
    const data = createDemoData(DATE);
    expect(parseBackup(createBackup(data)).data).toEqual(data);
  });

  it("menolak file lain dengan pesan yang jelas", () => {
    expect(() => parseBackup("bukan json")).toThrow("rusak");
    expect(() => parseBackup("{}")).toThrow("bukan file backup");
    expect(() => parseBackup('{"app":"absen-kelas","data":{"classes":5}}')).toThrow("tidak lengkap");
    expect(() => parseBackup('{"app":"absen-kelas","version":99,"data":{}}')).toThrow("lebih baru");
  });

  it("dibuat otomatis sekali sehari", async () => {
    const { driver, backups } = memoryDriver();
    await writeDailyBackup(driver, createEmptyData());
    expect(Object.keys(backups)).toHaveLength(0);
    await writeDailyBackup(driver, createDemoData());
    await writeDailyBackup(driver, createDemoData());
    expect(Object.keys(backups)).toHaveLength(1);
    expect(describeBackupName(Object.keys(backups)[0])?.reason).toBe("Harian");
    expect(describeBackupName("2026-12-22_073605_sebelum-restore.json")).toEqual({
      date: "2026-12-22", time: "07.36", reason: "Sebelum restore"
    });
  });
});

describe("data rusak", () => {
  it("menyelamatkan siswa yang kelasnya hilang dan membuang entri tidak dikenal", () => {
    const data = readAppData({
      classes: [], students: [{ id: "s", name: "Budi", classId: "x" }, { id: "t" }, null],
      schedulePatterns: "?", attendance: { [DATE]: { x: { s: { j1: "H", j2: "Z", j3: 5 } } } }
    });
    expect(data.classes).toEqual([{ id: "x", name: "Kelas tanpa nama" }]);
    expect(data.students).toHaveLength(1);
    expect(data.schedulePatterns.length).toBeGreaterThan(0);
    expect(data.attendance[DATE].x.s).toEqual({ j1: { status: "present" } });
  });

  async function damagedMonth() {
    const memory = memoryDriver();
    await new DataSaver(memory.driver, null, []).save(createDemoData(DATE));
    memory.files["absensi-2026-05.json"] = '{"2026-05-04":{"class';
    const damage = await loadAppData(memory.driver, null);
    if (damage.kind !== "damaged") throw new Error("seharusnya rusak");
    return { ...memory, damage };
  }

  it("memuat sisa data saat satu bulan rusak dan baru menyisihkannya setelah operator memilih", async () => {
    const { driver, files, quarantined, damage } = await damagedMonth();
    expect(damage.damaged).toEqual(["absensi-2026-05.json"]);
    expect(damage.data?.attendance[DATE]).toBeDefined();
    expect(quarantined).toEqual([]);

    const kept = await setAsideDamage(driver, damage, damage.data!);
    expect(quarantined).toEqual(["absensi-2026-05.json"]);
    expect(kept.sort()).toEqual(["absensi-2026-06.json", CORE_FILE]);
    expect(files[CORE_FILE]).toBeDefined();
    expect((await loadAppData(driver, null)).kind).toBe("ready");
  });

  it("melengkapi bulan yang rusak dari cadangan tanpa menimpa yang masih terbaca", async () => {
    const { driver, files, damage, backups } = await damagedMonth();
    const backup = setEntries({ ...createDemoData("2026-05-04"), institutionName: "Lama" }, DATE, "class_1a", [
      { studentId: "student_class_1a_1", slotId: "slot_1", entry: { status: "absent" } }
    ]);
    const recovered = recoverFromBackup(damage, backup);
    expect(recovered.institutionName).toBe(damage.data!.institutionName);
    expect(recovered.attendance["2026-05-04"]).toEqual(backup.attendance["2026-05-04"]);
    expect(recovered.attendance[DATE]).toEqual(damage.attendance[DATE]);

    await new DataSaver(driver, null, await setAsideDamage(driver, damage, recovered)).save(recovered);
    expect(Object.keys(files).sort()).toEqual(["absensi-2026-05.json", "absensi-2026-06.json", CORE_FILE]);
    expect(Object.keys(backups)).toHaveLength(1);
  });

  it("tidak menghapus absensi yang masih utuh saat mulai dari kosong", async () => {
    const { driver, quarantined } = memoryDriver({ [CORE_FILE]: "{", "absensi-2026-05.json": "{}" });
    const damage = await loadAppData(driver, null);
    if (damage.kind !== "damaged") throw new Error("seharusnya rusak");
    expect(await setAsideDamage(driver, damage, createEmptyData())).toEqual([]);
    expect(quarantined.sort()).toEqual(["absensi-2026-05.json", CORE_FILE]);
  });

  it("tidak pernah menganggap data utama yang rusak sebagai pemasangan baru", async () => {
    const { driver } = memoryDriver({ [CORE_FILE]: "{" });
    const legacy = JSON.stringify(legacyData());
    expect(await loadAppData(driver, legacy)).toMatchObject({ kind: "damaged", data: null });
    expect(await loadAppData(driver, legacy)).toMatchObject({ kind: "damaged", data: null });
    expect(await loadAppData(memoryDriver().driver, "{rusak")).toMatchObject({ kind: "damaged", data: null });
  });
});

describe("DataSaver", () => {
  const start = createDemoData(DATE);
  const mark = (date: string, status: "present" | "sick", data = start) =>
    setEntries(data, date, "class_1a", [{ studentId: "student_class_1a_1", slotId: "slot_1", entry: { status } }]);

  it("hanya menulis bulan yang berubah", async () => {
    const { driver, log } = memoryDriver();
    const saver = new DataSaver(driver, start, [CORE_FILE, "absensi-2026-06.json"]);
    await saver.save(mark("2026-07-01", "sick"));
    expect(log).toEqual(["absensi-2026-07.json"]);
    await saver.save({ ...mark("2026-07-01", "sick"), institutionName: "Baru", attendance: start.attendance });
    expect(log.slice(1)).toEqual(["hapus absensi-2026-07.json", CORE_FILE]);
  });

  it("menggabung perubahan cepat dan selalu menulis yang terakhir", async () => {
    const { driver, files, log } = memoryDriver();
    const saver = new DataSaver(driver, start, [CORE_FILE]);
    void saver.save(mark(DATE, "sick"));
    void saver.save(mark(DATE, "present"));
    await saver.save(mark(DATE, "sick"));
    expect(log).toHaveLength(2);
    expect(JSON.parse(files["absensi-2026-06.json"])[DATE].class_1a.student_class_1a_1.slot_1).toBe("S");
    await saver.save(mark(DATE, "present"));
    expect(log).toHaveLength(3);
  });

  it("melaporkan kegagalan lalu menulis ulang saat dicoba lagi", async () => {
    const { driver, log } = memoryDriver();
    const saver = new DataSaver(driver, start, [CORE_FILE]);
    const changed = mark("2026-07-01", "sick");
    driver.fail = true;
    await saver.save(changed);
    expect(saver.state).toEqual({ kind: "error", message: "Disk penuh" });
    driver.fail = false;
    await saver.save(changed);
    expect(saver.state.kind).toBe("saved");
    expect(log).toEqual(["absensi-2026-07.json"]);
  });

  it("tetap ringan untuk satu tahun data 10 kelas", async () => {
    const base = createEmptyData();
    const classes = Array.from({ length: 10 }, (_, index) => ({ id: `class_${index}`, name: `Kelas ${index}` }));
    const students = classes.flatMap((item) =>
      Array.from({ length: 30 }, (_, index) => ({ id: `student_mb2k3x9a_${item.id}_${index}`, name: `S${index}`, classId: item.id }))
    );
    let data = { ...base, classes, students };
    for (let month = 1; month <= 12; month += 1) {
      for (let day = 1; day <= 21; day += 1) {
        const date = `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        for (const item of classes) data = fillPresent(data, date, item.id, base.schedulePatterns[0]).data;
      }
    }
    const { driver, files } = memoryDriver();
    const saver = new DataSaver(driver, null, []);
    await saver.save(data);
    const started = performance.now();
    await saver.save(setEntries(data, "2026-12-21", "class_1", [{ studentId: students[31].id, slotId: "slot_1", entry: { status: "sick" } }]));
    expect(performance.now() - started).toBeLessThan(500);
    expect(files["absensi-2026-12.json"].length).toBeLessThan(1_500_000);
  });
});
