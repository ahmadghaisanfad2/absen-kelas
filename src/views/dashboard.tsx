import { CheckCircle2, ChevronRight, Circle, DatabaseBackup, FlaskConical, GraduationCap } from "lucide-react";
import { useMemo } from "react";
import { useApp } from "@/app-context";
import { EmptyState, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { buildSummaryRows, classNameById, getSheet, scheduleForSheet, sheetProgress } from "@/lib/attendance";
import { daysBetween, formatLongDate, formatMonth, monthKeyFromDate, monthRange } from "@/lib/dates";
import { createEmptyData } from "@/lib/seed";
import { statusLabel, STATUSES } from "@/lib/status";
import { writeSafetyBackup } from "@/lib/storage";
import type { AttendanceStatus } from "@/lib/types";

const ABSENT_STATUSES: AttendanceStatus[] = ["absent", "sick", "permission"];

export function DashboardView() {
  const { data, driver, commit, confirm, goTo, today, setDate, setClassId } = useApp();

  const classes = useMemo(
    () =>
      data.classes.map((classGroup) => ({
        classGroup,
        progress: sheetProgress(data, today, classGroup.id, scheduleForSheet(data, today, classGroup.id))
      })),
    [data, today]
  );
  const absentToday = useMemo(
    () =>
      data.classes.flatMap((classGroup) =>
        Object.entries(getSheet(data, today, classGroup.id)).flatMap(([studentId, entries]) => {
          const student = data.students.find((item) => item.id === studentId);
          const status = ABSENT_STATUSES.find((item) => Object.values(entries).some((entry) => entry.status === item));
          if (!student || !status) return [];
          const hours = Object.values(entries).filter((entry) => entry.status === status).length;
          return [{ student, className: classGroup.name, status, hours }];
        }).sort((first, second) => first.student.name.localeCompare(second.student.name, "id"))
      ),
    [data, today]
  );
  const mostAbsent = useMemo(() => {
    const range = monthRange(monthKeyFromDate(today));
    return data.classes
      .flatMap((classGroup) => buildSummaryRows(data, range, classGroup.id))
      .filter((row) => row.counts.absent > 0)
      .sort((first, second) => second.counts.absent - first.counts.absent)
      .slice(0, 5);
  }, [data, today]);

  const isDemo = data.students.some((student) => student.id === "student_class_1a_1");
  const steps = [
    { done: data.institutionName.trim() !== "", label: "Isi nama sekolah atau lembaga", view: "settings" as const },
    { done: data.students.length > 0, label: "Masukkan data siswa (import Excel atau ketik)", view: "students" as const },
    { done: Object.keys(data.attendance).length > 0, label: "Isi absensi pertama", view: "attendance" as const }
  ];
  const needsSetup = steps.some((step) => !step.done);
  const backupAge = data.lastBackupAt ? daysBetween(data.lastBackupAt.slice(0, 10), today) : null;
  const needsBackup = !isDemo && Object.keys(data.attendance).length >= 3 && (backupAge === null || backupAge > 7);

  function openClass(classId: string) {
    setDate(today);
    setClassId(classId);
    goTo("attendance");
  }

  async function leaveDemo() {
    const accepted = await confirm({
      title: "Hapus data contoh?",
      description: "Semua kelas, siswa, dan absensi yang ada sekarang dihapus, lalu aplikasi mulai dari kosong.",
      action: "Hapus dan mulai",
      danger: true
    });
    if (!accepted) return;
    await writeSafetyBackup(driver, data, "sebelum-hapus-contoh").catch(() => undefined);
    commit(createEmptyData, "Data contoh dihapus. Sekarang masukkan data sekolahmu.", true);
  }

  return (
    <section className="view">
      <PageHeader title="Dashboard" description={formatLongDate(today)} />

      {isDemo && (
        <div className="notice info">
          <FlaskConical size={18} aria-hidden />
          <p>Ini data contoh. Coba-coba saja dulu, lalu mulai dengan data sekolahmu sendiri kalau sudah paham.</p>
          <Button size="sm" variant="outline" onClick={() => void leaveDemo()}>
            Mulai dengan data sendiri
          </Button>
        </div>
      )}
      {needsBackup && (
        <div className="notice warning">
          <DatabaseBackup size={18} aria-hidden />
          <p>
            {backupAge === null ? "Data ini belum pernah di-backup." : `Backup terakhir ${backupAge} hari lalu.`} Simpan
            salinannya di flashdisk atau Google Drive, supaya aman kalau komputer rusak.
          </p>
          <Button size="sm" variant="outline" onClick={() => goTo("settings")}>
            Buka backup
          </Button>
        </div>
      )}

      {needsSetup && (
        <div className="panel">
          <h2>Langkah memulai</h2>
          <ol className="steps">
            {steps.map((step) => (
              <li key={step.label} className={step.done ? "done" : undefined}>
                {step.done ? <CheckCircle2 size={18} aria-label="Selesai" /> : <Circle size={18} aria-label="Belum" />}
                <span>{step.label}</span>
                {!step.done && (
                  <Button size="sm" variant="outline" onClick={() => goTo(step.view)}>
                    Buka
                  </Button>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {data.classes.length === 0 ? (
        !needsSetup && (
          <EmptyState icon={GraduationCap} title="Belum ada kelas" description="Tambahkan kelas untuk mulai mengisi absensi.">
            <Button onClick={() => goTo("classes")}>Buka Data Kelas</Button>
          </EmptyState>
        )
      ) : (
        <div className="dashboard-grid">
          <div className="panel flush">
            <h2>Absensi hari ini</h2>
            <ul className="class-progress">
              {classes.map(({ classGroup, progress }) => (
                <li key={classGroup.id}>
                  <button type="button" onClick={() => openClass(classGroup.id)}>
                    <strong>{classGroup.name}</strong>
                    <progress max={progress.expected || 1} value={progress.filled} aria-hidden />
                    <span>
                      {progress.expected === 0
                        ? "Belum ada siswa"
                        : progress.filled === 0
                          ? "Belum diisi"
                          : progress.filled >= progress.expected
                            ? "Lengkap"
                            : `${progress.filled}/${progress.expected} jam`}
                    </span>
                    <span className="chips">
                      {STATUSES.filter((status) => ABSENT_STATUSES.includes(status.key) && progress.counts[status.key] > 0).map((status) => (
                        <span key={status.key} className={`chip status-${status.key}`} title={`${progress.counts[status.key]} jam ${status.label}`}>
                          {status.code} {progress.counts[status.key]}
                        </span>
                      ))}
                    </span>
                    <ChevronRight size={16} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="stack">
            <div className="panel">
              <h2>Tidak hadir hari ini</h2>
              {absentToday.length === 0 ? (
                <p className="muted">Belum ada siswa yang tercatat sakit, izin, atau alpa.</p>
              ) : (
                <ul className="people">
                  {absentToday.map(({ student, className, status, hours }) => (
                    <li key={`${student.id}${className}`}>
                      <span>
                        <strong>{student.name}</strong>
                        <small>{className}</small>
                      </span>
                      <span className={`chip status-${status}`}>
                        {statusLabel(status)} {hours} jam
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="panel">
              <h2>Alpa terbanyak, {formatMonth(monthKeyFromDate(today))}</h2>
              {mostAbsent.length === 0 ? (
                <p className="muted">Belum ada alpa bulan ini.</p>
              ) : (
                <ul className="people">
                  {mostAbsent.map((row) => (
                    <li key={row.student.id}>
                      <span>
                        <strong>{row.student.name}</strong>
                        <small>{classNameById(data.classes, row.student.classId)}</small>
                      </span>
                      <span className="chip status-absent">{row.counts.absent} jam</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
