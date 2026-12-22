import { CheckCheck, ChevronLeft, ChevronRight, ClipboardList, Eraser, StickyNote, TriangleAlert, Users } from "lucide-react";
import { memo, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { useApp } from "@/app-context";
import { DateInput, EmptyState, Field, PageHeader, SelectField } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import {
  clearSlots,
  fillPresent,
  getSheet,
  otherPatternEntries,
  recordedSchedule,
  rosterForSheets,
  scheduleForSheet,
  setEntries,
  sheetProgress,
  trackedSlots
} from "@/lib/attendance";
import { addDays, formatLongDate } from "@/lib/dates";
import { entryText, statusCode, statusFromCode, STATUSES } from "@/lib/status";
import type { AttendanceEntry, LessonSlot, SchedulePattern, Student } from "@/lib/types";

type CellPosition = { studentId: string; slotId: string };

export function AttendanceView() {
  const { data, commit, notify, confirm, goTo, date, setDate, today, classId, setClassId } = useApp();
  const [choice, setChoice] = useState<{ date: string; classId: string; scheduleId: string } | null>(null);
  const sheet = getSheet(data, date, classId);
  const students = useMemo(() => rosterForSheets(data, classId, [sheet]), [data, classId, sheet]);

  // Pilihan operator berlaku untuk tanggal itu; kelas lain yang sudah terisi tetap memakai polanya sendiri.
  const chosen = choice?.date === date ? data.schedulePatterns.find((item) => item.id === choice.scheduleId) : undefined;
  const schedule =
    chosen && choice?.classId === classId
      ? chosen
      : (recordedSchedule(data, date, classId) ?? chosen ?? scheduleForSheet(data, date, classId));
  const slots = trackedSlots(schedule);
  const progress = sheetProgress(data, date, classId, schedule);
  const others = otherPatternEntries(data, date, classId, schedule);
  const classIndex = data.classes.findIndex((item) => item.id === classId);
  const classGroup = data.classes[classIndex];
  const nextClass = data.classes[classIndex + 1];
  const isComplete = progress.expected > 0 && progress.filled >= progress.expected;

  const chooseSchedule = (scheduleId: string) => setChoice({ date, classId, scheduleId });

  function markAllPresent() {
    const { filled, kept } = fillPresent(data, date, classId, schedule);
    if (filled === 0) {
      notify("Semua jam di lembar ini sudah terisi.", { kind: "info" });
      return;
    }
    commit(
      (current) => fillPresent(current, date, classId, schedule).data,
      `${filled} jam diisi Hadir.${kept > 0 ? ` ${kept} jam yang sudah terisi tidak diubah.` : ""}`,
      true
    );
  }

  async function clearSheet(pattern: SchedulePattern, slotIds: string[], total: number) {
    const accepted = await confirm({
      title: `Kosongkan absensi ${classGroup.name}?`,
      description: `${total} jam yang terisi dengan pola ${pattern.name} pada ${formatLongDate(date)} akan dihapus.`,
      action: "Kosongkan",
      danger: true
    });
    if (accepted) commit((current) => clearSlots(current, date, classId, slotIds), "Lembar absensi dikosongkan.", true);
  }

  if (!classGroup) {
    return (
      <section className="view">
        <PageHeader title="Input Absensi" description="Salin buku absen per kelas dan per jam pelajaran." />
        <EmptyState icon={ClipboardList} title="Belum ada kelas" description="Tambahkan kelas dan siswa dulu. Paling cepat lewat import Excel di Data Siswa.">
          <Button onClick={() => goTo("students")}>Buka Data Siswa</Button>
          <Button variant="outline" onClick={() => goTo("classes")}>
            Buka Data Kelas
          </Button>
        </EmptyState>
      </section>
    );
  }

  const sheetTotal = Object.values(sheet).reduce((sum, entries) => sum + slots.filter((slot) => entries[slot.id]).length, 0);

  return (
    <section className="view fill">
      <PageHeader title="Input Absensi" description={`${classGroup.name} · ${formatLongDate(date)}${date === today ? " (hari ini)" : ""}`}>
        <Button
          variant="outline"
          disabled={sheetTotal === 0}
          onClick={() => void clearSheet(schedule, slots.map((slot) => slot.id), sheetTotal)}
        >
          <Eraser /> Kosongkan
        </Button>
        <Button disabled={progress.expected === 0} onClick={markAllPresent} title="Mengisi Hadir pada jam yang masih kosong">
          <CheckCheck /> Hadir Semua
        </Button>
      </PageHeader>

      <div className="panel toolbar">
        <div className="date-stepper">
          <Button size="icon" variant="outline" aria-label="Hari sebelumnya" onClick={() => setDate(addDays(date, -1))}>
            <ChevronLeft />
          </Button>
          <Field label="Tanggal">
            <DateInput value={date} onChange={setDate} />
          </Field>
          <Button size="icon" variant="outline" aria-label="Hari berikutnya" onClick={() => setDate(addDays(date, 1))}>
            <ChevronRight />
          </Button>
          {date !== today && (
            <Button variant="ghost" onClick={() => setDate(today)}>
              Hari ini
            </Button>
          )}
        </div>
        <SelectField
          label="Kelas"
          value={classId}
          options={data.classes.map((item) => ({ value: item.id, label: item.name }))}
          onChange={setClassId}
        />
        <SelectField
          label="Pola Jam"
          value={schedule.id}
          options={data.schedulePatterns.map((item) => ({ value: item.id, label: item.name }))}
          onChange={chooseSchedule}
        />
      </div>

      {others.map(({ pattern, slotIds, total }) => (
        <div key={pattern.id} className="notice warning">
          <TriangleAlert size={18} aria-hidden />
          <p>
            Tanggal ini sudah punya {total} jam terisi dengan pola <strong>{pattern.name}</strong>. Kalau dua pola diisi,
            total jam di rekap jadi dobel.
          </p>
          <Button size="sm" variant="outline" onClick={() => chooseSchedule(pattern.id)}>
            Buka pola {pattern.name}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void clearSheet(pattern, slotIds, total)}>
            Hapus isinya
          </Button>
        </div>
      ))}

      {students.length === 0 ? (
        <EmptyState icon={Users} title={`Belum ada siswa di ${classGroup.name}`} description="Tambahkan siswa satu per satu atau import dari Excel.">
          <Button onClick={() => goTo("students")}>Buka Data Siswa</Button>
        </EmptyState>
      ) : slots.length === 0 ? (
        <EmptyState icon={ClipboardList} title={`Pola ${schedule.name} belum punya jam wajib absen`} description="Tandai minimal satu jam sebagai wajib absen.">
          <Button onClick={() => goTo("schedules")}>Buka Pengaturan Jam</Button>
        </EmptyState>
      ) : (
        <>
          <div className="sheet-progress" aria-live="polite">
            <progress max={progress.expected} value={progress.filled} aria-label="Jam terisi" />
            <strong>{isComplete ? "Lengkap" : `${progress.filled} dari ${progress.expected} jam terisi`}</strong>
            {STATUSES.filter((status) => status.key !== "present" && progress.counts[status.key] > 0).map((status) => (
              <span key={status.key} className={`chip status-${status.key}`}>
                {progress.counts[status.key]} {status.label}
              </span>
            ))}
            {isComplete && nextClass && (
              <Button size="sm" variant="outline" onClick={() => setClassId(nextClass.id)}>
                Lanjut ke {nextClass.name} <ChevronRight />
              </Button>
            )}
          </div>
          <Sheet key={`${date}/${classId}/${schedule.id}`} students={students} slots={schedule.slots} />
          <Legend />
        </>
      )}
    </section>
  );
}

function Legend() {
  return (
    <p className="legend">
      {STATUSES.map((status) => (
        <span key={status.key}>
          <kbd className={`status-${status.key}`}>{status.code}</kbd> {status.label}
        </span>
      ))}
      <span>
        <kbd>Shift</kbd>+huruf: semua jam siswa itu
      </span>
      <span>
        <kbd>Enter</kbd> catatan
      </span>
      <span>
        <kbd>Del</kbd> kosongkan
      </span>
    </p>
  );
}

/**
 * Lembar absensi seperti buku fisik: satu baris per siswa, satu kotak per jam. Kotak bisa diklik,
 * atau diisi dari keyboard dengan huruf status dan tombol panah.
 */
function Sheet({ students, slots }: { students: Student[]; slots: LessonSlot[] }) {
  const { data, commit, date, classId } = useApp();
  const sheet = getSheet(data, date, classId);
  const tracked = slots.filter((slot) => slot.isAttendanceTracked);
  const grid = useRef<HTMLTableElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const [focused, setFocused] = useState<CellPosition>({ studentId: students[0].id, slotId: tracked[0].id });
  const [open, setOpen] = useState<CellPosition | null>(null);

  const rowIndex = students.findIndex((student) => student.id === focused.studentId);
  const active = rowIndex >= 0 ? focused : { studentId: students[0].id, slotId: tracked[0].id };

  function findCell({ studentId, slotId }: CellPosition) {
    return grid.current?.querySelector<HTMLElement>(`[data-student="${CSS.escape(studentId)}"][data-slot-id="${CSS.escape(slotId)}"]`);
  }

  function positionOf(target: EventTarget): CellPosition | null {
    const cell = (target as HTMLElement).closest<HTMLElement>("[data-slot-id]");
    return cell ? { studentId: cell.dataset.student!, slotId: cell.dataset.slotId! } : null;
  }

  function moveFrom(position: CellPosition, rows: number, columns: number) {
    const row = students.findIndex((student) => student.id === position.studentId) + rows;
    const column = tracked.findIndex((slot) => slot.id === position.slotId) + columns;
    if (row < 0 || row >= students.length || column < 0 || column >= tracked.length) return;
    findCell({ studentId: students[row].id, slotId: tracked[column].id })?.focus();
  }

  function moveToNext(position: CellPosition) {
    const row = students.findIndex((student) => student.id === position.studentId);
    const isLastColumn = tracked.at(-1)?.id === position.slotId;
    if (!isLastColumn) moveFrom(position, 0, 1);
    else if (row < students.length - 1) findCell({ studentId: students[row + 1].id, slotId: tracked[0].id })?.focus();
  }

  function write(position: CellPosition, entry: AttendanceEntry | null, wholeRow = false) {
    const slotIds = wholeRow ? tracked.map((slot) => slot.id) : [position.slotId];
    commit((current) => setEntries(current, date, classId, slotIds.map((slotId) => ({ studentId: position.studentId, slotId, entry }))));
  }

  function openEditor(position: CellPosition) {
    anchor.current = findCell(position) ?? null;
    setOpen(position);
  }

  function onKeyDown(event: KeyboardEvent) {
    const position = positionOf(event.target);
    if (!position || event.ctrlKey || event.metaKey || event.altKey) return;
    const moves: Record<string, () => void> = {
      ArrowUp: () => moveFrom(position, -1, 0),
      ArrowDown: () => moveFrom(position, 1, 0),
      ArrowLeft: () => moveFrom(position, 0, -1),
      ArrowRight: () => moveFrom(position, 0, 1),
      Home: () => findCell({ ...position, slotId: tracked[0].id })?.focus(),
      End: () => findCell({ ...position, slotId: tracked.at(-1)!.id })?.focus(),
      Delete: () => write(position, null, event.shiftKey),
      Backspace: () => write(position, null, event.shiftKey)
    };
    const status = event.key.length === 1 ? statusFromCode(event.key) : undefined;
    if (status) {
      const previous = sheet[position.studentId]?.[position.slotId];
      write(position, previous?.status === status ? previous : { status }, event.shiftKey);
      if (status === "other") openEditor(position);
      else if (event.shiftKey) moveFrom(position, 1, 0);
      else moveToNext(position);
    } else if (moves[event.key]) {
      moves[event.key]();
    } else {
      return;
    }
    event.preventDefault();
  }

  const openStudent = open && students.find((student) => student.id === open.studentId);
  const openSlot = open && tracked.find((slot) => slot.id === open.slotId);

  return (
    <div className="sheet-scroll panel">
      <table
        className="sheet"
        ref={grid}
        onKeyDown={onKeyDown}
        onFocus={(event: FocusEvent) => {
          const position = positionOf(event.target);
          if (position) setFocused(position);
        }}
        onClick={(event: MouseEvent) => {
          const position = positionOf(event.target);
          if (position) openEditor(position);
        }}
      >
        <thead>
          <tr>
            <th className="number" scope="col">
              No
            </th>
            <th className="name" scope="col">
              Siswa
            </th>
            {slots.map((slot) => (
              <th key={slot.id} scope="col" className={slot.isAttendanceTracked ? undefined : "break"} title={slot.name}>
                <span>{slot.name || "–"}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {students.map((student, index) => (
            <SheetRow
              key={student.id}
              number={index + 1}
              student={student}
              hasMoved={student.classId !== classId}
              slots={slots}
              entries={sheet[student.id]}
              activeSlotId={active.studentId === student.id ? active.slotId : null}
            />
          ))}
        </tbody>
      </table>

      <Popover open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <PopoverAnchor virtualRef={anchor as React.RefObject<HTMLElement>} />
        {open && openStudent && openSlot && (
          <PopoverContent
            key={`${open.studentId}/${open.slotId}`}
            aria-label={`Absensi ${openStudent.name}, ${openSlot.name}`}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (document.activeElement === document.body) findCell(open)?.focus();
            }}
          >
            <EntryEditor
              title={openStudent.name}
              subtitle={openSlot.name}
              entry={sheet[open.studentId]?.[open.slotId]}
              onChange={(entry, wholeRow) => write(open, entry, wholeRow)}
              onDone={() => {
                setOpen(null);
                findCell(open)?.focus();
              }}
            />
          </PopoverContent>
        )}
      </Popover>
    </div>
  );
}

const SheetRow = memo(function SheetRow({
  number,
  student,
  hasMoved,
  slots,
  entries,
  activeSlotId
}: {
  number: number;
  student: Student;
  hasMoved: boolean;
  slots: LessonSlot[];
  entries: Record<string, AttendanceEntry> | undefined;
  activeSlotId: string | null;
}) {
  return (
    <tr>
      <td className="number">{number}</td>
      <th className="name" scope="row">
        <strong title={student.name}>{student.name}</strong>
        <small>{hasMoved ? "Sudah pindah kelas" : student.nis || "Tanpa NIS"}</small>
      </th>
      {slots.map((slot) => {
        if (!slot.isAttendanceTracked) return <td key={slot.id} className="break" aria-hidden />;
        const entry = entries?.[slot.id];
        const hasNote = Boolean(entry?.note?.trim() || entry?.customStatus?.trim());
        return (
          <td key={slot.id}>
            <button
              type="button"
              className={entry ? `cell status-${entry.status}` : "cell"}
              data-student={student.id}
              data-slot-id={slot.id}
              tabIndex={activeSlotId === slot.id ? 0 : -1}
              aria-label={`${student.name}, ${slot.name}: ${entryText(entry)}`}
              title={hasNote ? entryText(entry) : undefined}
            >
              {entry ? statusCode(entry.status) : ""}
              {hasNote && <StickyNote className="note-mark" size={10} aria-hidden />}
            </button>
          </td>
        );
      })}
    </tr>
  );
});

function EntryEditor({
  title,
  subtitle,
  entry,
  onChange,
  onDone
}: {
  title: string;
  subtitle: string;
  entry: AttendanceEntry | undefined;
  onChange: (entry: AttendanceEntry | null, wholeRow?: boolean) => void;
  onDone: () => void;
}) {
  const customInput = useRef<HTMLInputElement>(null);

  function onKeyDown(event: KeyboardEvent) {
    if (event.target instanceof HTMLInputElement) {
      if (event.key === "Enter") {
        // Tanpa ini, Enter yang sama ikut menekan kotak yang baru difokuskan dan editor terbuka lagi.
        event.preventDefault();
        onDone();
      }
      return;
    }
    const status = event.key.length === 1 && !event.ctrlKey && !event.metaKey && statusFromCode(event.key);
    if (status) {
      event.preventDefault();
      onChange({ ...entry, status });
    }
  }

  return (
    <div className="entry-editor" onKeyDown={onKeyDown}>
      <header>
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </header>
      <div className="status-options" role="group" aria-label="Status">
        {STATUSES.map((status) => (
          <button
            key={status.key}
            type="button"
            className={`status-${status.key}`}
            aria-pressed={entry?.status === status.key}
            onClick={() => {
              onChange({ ...entry, status: status.key });
              if (status.key === "other") window.setTimeout(() => customInput.current?.focus());
            }}
          >
            <b>{status.code}</b> {status.label}
          </button>
        ))}
      </div>
      {entry?.status === "other" && (
        <Field label="Keterangan status">
          <Input
            ref={customInput}
            placeholder="Contoh: Lomba"
            value={entry.customStatus ?? ""}
            onChange={(event) => onChange({ ...entry, customStatus: event.target.value })}
          />
        </Field>
      )}
      <Field label="Catatan" hint={entry ? undefined : "Pilih status dulu untuk menulis catatan."}>
        <Input
          disabled={!entry}
          placeholder="Opsional"
          value={entry?.note ?? ""}
          onChange={(event) => entry && onChange({ ...entry, note: event.target.value })}
        />
      </Field>
      <div className="editor-actions">
        <Button size="sm" variant="outline" disabled={!entry} onClick={() => entry && onChange(entry, true)}>
          Terapkan ke semua jam
        </Button>
        <Button size="sm" variant="ghost" disabled={!entry} onClick={() => onChange(null)}>
          Kosongkan
        </Button>
      </div>
    </div>
  );
}
