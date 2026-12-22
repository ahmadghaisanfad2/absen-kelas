import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/app-context";
import { CommitInput, Field, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  addSchedulePattern,
  countSlotEntries,
  deleteSchedulePattern,
  nextSlotName,
  swapItems,
  trackedSlots,
  updateSchedulePattern
} from "@/lib/attendance";
import { DAY_LABELS, DAY_SHORT } from "@/lib/dates";
import { makeId } from "@/lib/ids";
import type { LessonSlot, SchedulePattern } from "@/lib/types";

const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function SchedulesView() {
  const { data, commit, notify, confirm } = useApp();
  const [openId, setOpenId] = useState("");
  const [name, setName] = useState("");
  const pattern = data.schedulePatterns.find((item) => item.id === openId) ?? data.schedulePatterns[0];

  function isNameTaken(value: string, ownId?: string) {
    return data.schedulePatterns.some((item) => item.id !== ownId && item.name.trim().toLowerCase() === value.trim().toLowerCase());
  }

  function add(newName: string, source?: SchedulePattern) {
    commit((current) => {
      const next = addSchedulePattern(current, newName, source);
      setOpenId(next.schedulePatterns.at(-1)!.id);
      return next;
    }, `Pola ${newName} ditambahkan.`);
  }

  function duplicate() {
    let copyName = `${pattern.name} (salinan)`;
    for (let number = 2; isNameTaken(copyName); number += 1) copyName = `${pattern.name} (salinan ${number})`;
    add(copyName, pattern);
  }

  const change = (patch: Partial<SchedulePattern>, message?: string, undoable?: boolean) =>
    commit((current) => updateSchedulePattern(current, { ...pattern, ...patch }), message, undoable);
  const changeSlot = (slotId: string, patch: Partial<LessonSlot>) =>
    change({ slots: pattern.slots.map((slot) => (slot.id === slotId ? { ...slot, ...patch } : slot)) });

  async function confirmHidden(title: string, slotIds: string[], action: string) {
    const total = countSlotEntries(data, slotIds);
    return (
      total === 0 ||
      (await confirm({
        title,
        description: `Sudah ada ${total} absensi yang tercatat di sini. Absensinya tetap dihitung di rekap bulanan, tapi tidak tampil lagi di Input Absensi dan rekap harian.\n\nKalau jadwalnya hanya berubah mulai sekarang, lebih baik buat pola baru.`,
        action,
        danger: true
      }))
    );
  }

  async function removeSlot(slot: LessonSlot) {
    if (await confirmHidden(`Hapus ${slot.name}?`, [slot.id], "Hapus jam")) {
      change({ slots: pattern.slots.filter((item) => item.id !== slot.id) }, `${slot.name} dihapus.`, true);
    }
  }

  async function toggleTracked(slot: LessonSlot, tracked: boolean) {
    if (tracked || (await confirmHidden(`Jadikan ${slot.name} pemisah?`, [slot.id], "Jadikan pemisah"))) {
      changeSlot(slot.id, { isAttendanceTracked: tracked });
    }
  }

  async function removePattern() {
    if (await confirmHidden(`Hapus pola ${pattern.name}?`, pattern.slots.map((slot) => slot.id), "Hapus pola")) {
      commit((current) => deleteSchedulePattern(current, pattern.id), `Pola ${pattern.name} dihapus.`, true);
    }
  }

  return (
    <section className="view">
      <PageHeader title="Pengaturan Jam" description="Susun jam pelajaran per hari. Jam pemisah seperti istirahat tidak perlu diabsen." />

      <div className="schedule-layout">
        <div className="panel flush pattern-list">
          <h2>Pola jam</h2>
          <ul>
            {data.schedulePatterns.map((item) => (
              <li key={item.id}>
                <button type="button" aria-current={item.id === pattern.id ? "true" : undefined} onClick={() => setOpenId(item.id)}>
                  <strong>{item.name}</strong>
                  <small>
                    {trackedSlots(item).length} jam absen
                    {item.days.length > 0 && ` · ${WEEK.filter((day) => item.days.includes(day)).map((day) => DAY_SHORT[day]).join(", ")}`}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const cleanName = name.trim();
              if (!cleanName) return notify("Tulis nama polanya dulu.", { kind: "error" });
              if (isNameTaken(cleanName)) return notify(`Pola ${cleanName} sudah ada.`, { kind: "error" });
              add(cleanName);
              setName("");
            }}
          >
            <Input aria-label="Nama pola baru" placeholder="Contoh: Ramadhan" value={name} onChange={(event) => setName(event.target.value)} />
            <Button type="submit" size="icon" variant="outline" aria-label="Tambah pola">
              <Plus />
            </Button>
          </form>
        </div>

        <div className="panel pattern-editor">
          <div className="pattern-head">
            <Field label="Nama pola" className="wide">
              <CommitInput
                value={pattern.name}
                onCommit={(next) => {
                  if (!next || isNameTaken(next, pattern.id)) {
                    notify(next ? `Pola ${next} sudah ada.` : "Nama pola tidak boleh kosong.", { kind: "error" });
                    return false;
                  }
                  change({ name: next });
                  return true;
                }}
              />
            </Field>
            <Button variant="outline" onClick={duplicate}>
              <Copy /> Salin pola
            </Button>
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={data.schedulePatterns.length < 2}
              title={data.schedulePatterns.length < 2 ? "Minimal harus ada satu pola" : undefined}
              onClick={() => void removePattern()}
            >
              <Trash2 /> Hapus
            </Button>
          </div>

          <fieldset className="day-picker">
            <legend>Dipakai otomatis di hari</legend>
            {WEEK.map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={pattern.days.includes(day)}
                onClick={() => change({ days: pattern.days.includes(day) ? pattern.days.filter((item) => item !== day) : [...pattern.days, day] })}
              >
                {DAY_LABELS[day]}
              </button>
            ))}
          </fieldset>

          <ol className="slots">
            {pattern.slots.map((slot, index) => (
              <li key={slot.id} className={slot.isAttendanceTracked ? undefined : "break"}>
                <CommitInput
                  aria-label={`Nama jam ke-${index + 1}`}
                  value={slot.name}
                  onCommit={(next) => {
                    if (!next) {
                      notify("Nama jam tidak boleh kosong.", { kind: "error" });
                      return false;
                    }
                    changeSlot(slot.id, { name: next });
                    return true;
                  }}
                />
                <label className="check">
                  <Checkbox checked={slot.isAttendanceTracked} onCheckedChange={(value) => void toggleTracked(slot, value === true)} />
                  Wajib absen
                </label>
                <div>
                  <Button size="icon-sm" variant="ghost" aria-label={`Naikkan ${slot.name}`} disabled={index === 0} onClick={() => change({ slots: swapItems(pattern.slots, index, -1) })}>
                    <ArrowUp />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Turunkan ${slot.name}`} disabled={index === pattern.slots.length - 1} onClick={() => change({ slots: swapItems(pattern.slots, index, 1) })}>
                    <ArrowDown />
                  </Button>
                  <Button size="icon-sm" variant="ghost" className="text-destructive" aria-label={`Hapus ${slot.name}`} onClick={() => void removeSlot(slot)}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          <div className="actions">
            <Button variant="outline" onClick={() => change({ slots: [...pattern.slots, { id: makeId("slot"), name: nextSlotName(pattern.slots), isAttendanceTracked: true }] })}>
              <Plus /> Tambah jam
            </Button>
            <Button variant="ghost" onClick={() => change({ slots: [...pattern.slots, { id: makeId("slot"), name: "Istirahat", isAttendanceTracked: false }] })}>
              <Plus /> Tambah pemisah
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
