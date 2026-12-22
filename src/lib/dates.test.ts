import { afterEach, describe, expect, it } from "vitest";
import { addDays, formatLongDate, isValidDate, monthRange, semesterRange, todayIso } from "./dates";

const originalZone = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalZone;
});

describe("tanggal", () => {
  it.each([
    ["Asia/Jakarta", "2026-12-21T23:30:00Z"],
    ["Asia/Makassar", "2026-12-21T23:00:00Z"],
    ["Asia/Jayapura", "2026-12-21T22:00:00Z"]
  ])("hari ini mengikuti jam setempat di %s", (zone, instant) => {
    process.env.TZ = zone;
    expect(todayIso(new Date(instant))).toBe("2026-12-22");
  });

  it("menolak tanggal kosong atau tidak masuk akal", () => {
    expect(isValidDate("")).toBe(false);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("0002-12-22")).toBe(false);
    expect(isValidDate("2028-02-29")).toBe(true);
  });

  it("menghitung rentang dan memakai nama hari Ahad", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(semesterRange("2026-12-22")).toEqual({ from: "2026-07-01", to: "2026-12-31" });
    expect(formatLongDate("2026-12-20")).toBe("Ahad, 20 Desember 2026");
  });
});
