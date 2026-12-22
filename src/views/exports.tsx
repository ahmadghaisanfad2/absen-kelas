import { Download, FileSpreadsheet } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "@/app-context";
import { DateInput, EmptyState, Field, PageHeader, SelectField } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { buildDailyRows, buildSummaryRows, scheduleForSheet } from "@/lib/attendance";
import { monthKeyFromDate, monthRange, semesterRange } from "@/lib/dates";
import { createReportWorkbook, reportFileName, reportPeriod, reportRange, SUMMARY_HEADERS, type Report } from "@/lib/excel";
import { saveFile, showInFolder } from "@/lib/native";
import { STATUSES } from "@/lib/status";
import { errorMessage } from "@/lib/storage";

const KINDS: Array<{ key: Report["kind"]; label: string }> = [
  { key: "daily", label: "Harian" },
  { key: "monthly", label: "Bulanan" },
  { key: "range", label: "Per periode" }
];

export function ExportsView() {
  const { data, notify, goTo, date, setDate, classId, setClassId } = useApp();
  const [kind, setKind] = useState<Report["kind"]>("monthly");
  const [range, setRange] = useState(() => semesterRange(date));
  const [excluded, setExcluded] = useState<string[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const month = monthKeyFromDate(date);
  const classIds = data.classes.map((item) => item.id).filter((id) => !excluded.includes(id));
  const report: Report = kind === "daily" ? { kind, date } : kind === "monthly" ? { kind, month } : { kind, range };
  const isRangeReversed = kind === "range" && range.from > range.to;

  async function exportReport() {
    setIsExporting(true);
    try {
      const saved = await saveFile(reportFileName(data, report, classIds), await createReportWorkbook(data, report, classIds));
      if (!saved) return;
      const { path } = saved;
      notify(`Rekap ${classIds.length} kelas tersimpan.`, {
        action: path ? { label: "Tampilkan file", run: () => void showInFolder(path).catch((error) => notify(errorMessage(error), { kind: "error" })) } : undefined
      });
    } catch (error) {
      notify(errorMessage(error), { kind: "error" });
    } finally {
      setIsExporting(false);
    }
  }

  if (data.classes.length === 0) {
    return (
      <section className="view">
        <PageHeader title="Rekap & Export" description="Buat rekap absensi dan simpan sebagai file Excel." />
        <EmptyState icon={FileSpreadsheet} title="Belum ada yang bisa direkap" description="Tambahkan kelas dan siswa, lalu isi absensinya.">
          <Button onClick={() => goTo("students")}>Buka Data Siswa</Button>
        </EmptyState>
      </section>
    );
  }

  return (
    <section className="view">
      <PageHeader title="Rekap & Export" description={isRangeReversed ? "Periksa lagi tanggalnya." : `${KINDS.find((item) => item.key === kind)!.label} · ${reportPeriod(report)}`}>
        <Button disabled={classIds.length === 0 || isRangeReversed || isExporting} onClick={() => void exportReport()}>
          <Download /> {isExporting ? "Menyiapkan…" : `Export ${classIds.length} kelas ke Excel`}
        </Button>
      </PageHeader>

      <div className="panel toolbar">
        <div className="field">
          <span>Jenis rekap</span>
          <div className="segmented" role="group" aria-label="Jenis rekap">
            {KINDS.map((item) => (
              <button key={item.key} type="button" aria-pressed={kind === item.key} onClick={() => setKind(item.key)}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {kind === "daily" && (
          <Field label="Tanggal">
            <DateInput value={date} onChange={setDate} />
          </Field>
        )}
        {kind === "monthly" && <MonthInput month={month} onChange={(next) => setDate(`${next}-01`)} />}
        {kind === "range" && (
          <>
            <Field label="Dari">
              <DateInput value={range.from} onChange={(from) => setRange({ ...range, from })} />
            </Field>
            <Field label="Sampai">
              <DateInput value={range.to} onChange={(to) => setRange({ ...range, to })} />
            </Field>
            <Button variant="outline" onClick={() => setRange(monthRange(month))}>
              Bulan ini
            </Button>
            <Button variant="outline" onClick={() => setRange(semesterRange(date))}>
              Semester ini
            </Button>
          </>
        )}
      </div>
      {isRangeReversed && (
        <p className="notice error" role="alert">
          Tanggal “Dari” harus sebelum tanggal “Sampai”.
        </p>
      )}

      <fieldset className="panel class-picker">
        <legend>Kelas yang diexport</legend>
        <label className="check">
          <Checkbox
            checked={classIds.length === data.classes.length ? true : classIds.length > 0 ? "indeterminate" : false}
            onCheckedChange={(value) => setExcluded(value === true ? [] : data.classes.map((item) => item.id))}
          />
          Semua kelas
        </label>
        {data.classes.map((item) => (
          <label className="check" key={item.id}>
            <Checkbox
              checked={!excluded.includes(item.id)}
              onCheckedChange={(value) => setExcluded((current) => (value === true ? current.filter((id) => id !== item.id) : [...current, item.id]))}
            />
            {item.name}
          </label>
        ))}
        <small className="muted">Setiap kelas jadi satu sheet di file Excel.</small>
      </fieldset>

      {!isRangeReversed && (
        <div className="panel table-panel">
          <div className="table-title">
            <h2>Pratinjau</h2>
            <SelectField label="Kelas" value={classId} options={data.classes.map((item) => ({ value: item.id, label: item.name }))} onChange={setClassId} />
          </div>
          <Preview report={report} classId={classId} />
        </div>
      )}
    </section>
  );
}

/** Input bulan bawaan browser tidak didukung WebKit di macOS, jadi dipisah menjadi bulan dan tahun. */
function MonthInput({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const [year, number] = month.split("-");
  const [draft, setDraft] = useState(year);
  const months = Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1).padStart(2, "0"),
    label: new Intl.DateTimeFormat("id-ID", { month: "long" }).format(new Date(2026, index, 1))
  }));
  return (
    <>
      <SelectField label="Bulan" value={number} options={months} onChange={(next) => onChange(`${year}-${next}`)} />
      <Field label="Tahun" className="year">
        <Input
          type="number"
          min={2000}
          max={2999}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (/^2\d{3}$/.test(event.target.value)) onChange(`${event.target.value}-${number}`);
          }}
          onBlur={() => setDraft(year)}
        />
      </Field>
    </>
  );
}

function Preview({ report, classId }: { report: Report; classId: string }) {
  const { data } = useApp();
  const table = useMemo(() => {
    if (report.kind === "daily") {
      const schedule = scheduleForSheet(data, report.date, classId);
      return {
        headers: schedule.slots.map((slot) => slot.name),
        rows: buildDailyRows(data, report.date, classId, schedule).map((row) => ({ student: row.student, cells: row.cells.map((cell) => cell ?? "–") }))
      };
    }
    return {
      headers: SUMMARY_HEADERS,
      rows: buildSummaryRows(data, reportRange(report), classId).map((row) => ({
        student: row.student,
        cells: [
          ...STATUSES.map((status) => String(row.counts[status.key])),
          String(row.total),
          row.presentRate === null ? "–" : `${Math.round(row.presentRate * 100)}%`
        ]
      }))
    };
  }, [data, report, classId]);

  if (table.rows.length === 0) return <p className="muted table-note">Belum ada siswa di kelas ini.</p>;
  return (
    <div className="table-scroll">
      <table className="data-table numbers">
        <thead>
          <tr>
            <th scope="col">Nama</th>
            {table.headers.map((header, index) => (
              <th scope="col" key={index}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.student.id}>
              <td>
                <strong>{row.student.name}</strong>
              </td>
              {row.cells.map((cell, index) => (
                <td key={index} className={cell === "0" || cell === "–" || cell === "Belum diisi" ? "muted" : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
