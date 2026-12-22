import { ArrowDown, ArrowUp, Download, FileSpreadsheet, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "@/app-context";
import { EmptyState, Field, PageHeader, SelectField } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  addStudent,
  classNameById,
  compareNames,
  deleteStudents,
  moveStudentInOrder,
  moveStudents,
  setSortMode,
  sortModeForClass,
  studentsForClass,
  updateStudent,
  validateStudent,
  type StudentInput
} from "@/lib/attendance";
import { createStudentTemplate, parseStudentFile, planImport, type ImportPlan } from "@/lib/excel";
import { genderCode } from "@/lib/gender";
import { saveFile } from "@/lib/native";
import { errorMessage, writeSafetyBackup } from "@/lib/storage";
import type { Student, StudentSortMode } from "@/lib/types";

const SORT_OPTIONS: Array<{ value: StudentSortMode; label: string }> = [
  { value: "az", label: "Nama A–Z" },
  { value: "male-first", label: "Laki-laki dulu" },
  { value: "female-first", label: "Perempuan dulu" },
  { value: "custom", label: "Urutan sendiri" }
];

export function StudentsView() {
  const { data, driver, commit, notify, confirm, classId, setClassId } = useApp();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Student | "new" | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [moveTarget, setMoveTarget] = useState("");

  const search = query.trim().toLowerCase();
  const sortMode = sortModeForClass(data, classId);
  const students = useMemo(() => {
    if (!search) return studentsForClass(data, classId);
    return data.students
      .filter((student) => student.name.toLowerCase().includes(search) || student.nis?.toLowerCase().includes(search))
      .sort((first, second) => compareNames(first.name, second.name));
  }, [data, classId, search]);
  // Pilihan hanya berlaku untuk baris yang sedang terlihat, supaya tidak ada yang ikut terhapus diam-diam.
  const checked = students.filter((student) => selected.includes(student.id)).map((student) => student.id);
  const canReorder = !search && sortMode === "custom";
  const otherClasses = data.classes.filter((item) => search || item.id !== classId);
  const target = otherClasses.find((item) => item.id === moveTarget);

  async function readImport(file: File) {
    try {
      setPlan(planImport(data, await parseStudentFile(await file.arrayBuffer())));
    } catch (error) {
      notify(errorMessage(error), { kind: "error" });
    }
  }

  function applyImport({ added, newClasses }: ImportPlan) {
    commit(
      (current) => ({
        ...current,
        classes: [...current.classes, ...newClasses].sort((first, second) => compareNames(first.name, second.name)),
        students: [...current.students, ...added]
      }),
      `${added.length} siswa berhasil diimport.`,
      true
    );
    setPlan(null);
    if (added[0]) setClassId(added[0].classId);
  }

  async function downloadTemplate() {
    try {
      if (await saveFile("template-siswa-absen-kelas.xlsx", await createStudentTemplate())) notify("Template tersimpan.");
    } catch (error) {
      notify(errorMessage(error), { kind: "error" });
    }
  }

  async function remove(ids: string[]) {
    const label = ids.length === 1 ? data.students.find((student) => student.id === ids[0])?.name : `${ids.length} siswa`;
    const accepted = await confirm({
      title: `Hapus ${label}?`,
      description:
        "Riwayat absensinya ikut terhapus dari semua rekap.\n\nUntuk siswa yang lulus atau keluar, lebih aman dipindahkan ke kelas lain, misalnya “Alumni”, supaya rekap lama tetap utuh.",
      action: "Hapus",
      danger: true
    });
    if (!accepted) return;
    try {
      await writeSafetyBackup(driver, data, "sebelum-hapus-siswa");
    } catch (error) {
      return notify(`Siswa tidak dihapus karena cadangan gagal dibuat. ${errorMessage(error)}`, { kind: "error" });
    }
    commit((current) => deleteStudents(current, ids), `${label} dihapus.`, true);
    setSelected([]);
  }

  const importButton = (
    <label className="file-button">
      <FileSpreadsheet size={16} aria-hidden /> Import Excel
      <input
        type="file"
        accept=".xlsx"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readImport(file);
        }}
      />
    </label>
  );

  return (
    <section className="view">
      <PageHeader title="Data Siswa" description={`${data.students.length} siswa di ${data.classes.length} kelas`}>
        <Button variant="ghost" onClick={() => void downloadTemplate()}>
          <Download /> Template Excel
        </Button>
        {importButton}
        <Button onClick={() => (data.classes.length > 0 ? setEditing("new") : notify("Tambahkan kelas dulu di Data Kelas, atau pakai Import Excel.", { kind: "error" }))}>
          <Plus /> Tambah Siswa
        </Button>
      </PageHeader>

      {data.classes.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Belum ada siswa"
          description="Unduh template, isi nama dan kelas, lalu import. Kelasnya dibuat otomatis dari file."
        >
          <Button onClick={() => void downloadTemplate()}>
            <Download /> Template Excel
          </Button>
          {importButton}
        </EmptyState>
      ) : (
        <>
          <div className="panel toolbar">
            <Field label="Cari di semua kelas" className="search">
              <Search size={16} aria-hidden />
              <Input className="pl-9" type="search" placeholder="Nama atau NIS" value={query} onChange={(event) => setQuery(event.target.value)} />
            </Field>
            {!search && (
              <>
                <SelectField label="Kelas" value={classId} options={data.classes.map((item) => ({ value: item.id, label: item.name }))} onChange={setClassId} />
                <SelectField label="Urutan di lembar dan rekap" value={sortMode} options={SORT_OPTIONS} onChange={(mode) => commit((current) => setSortMode(current, classId, mode))} />
              </>
            )}
          </div>

          {checked.length > 0 && (
            <div className="notice info selection">
              <p>
                <strong>{checked.length} siswa dipilih</strong>
              </p>
              <SelectField
                label="Pindahkan ke"
                value={target?.id ?? ""}
                placeholder="Pilih kelas"
                options={otherClasses.map((item) => ({ value: item.id, label: item.name }))}
                onChange={setMoveTarget}
              />
              <Button
                disabled={!target}
                onClick={() => {
                  if (!target) return;
                  commit((current) => moveStudents(current, checked, target.id), `${checked.length} siswa dipindahkan ke ${target.name}. Riwayat lama tetap di kelas sebelumnya.`, true);
                  setSelected([]);
                }}
              >
                Pindahkan
              </Button>
              <Button variant="ghost" className="text-destructive" onClick={() => void remove(checked)}>
                <Trash2 /> Hapus
              </Button>
              <Button variant="ghost" onClick={() => setSelected([])}>
                Batal pilih
              </Button>
            </div>
          )}

          {students.length === 0 ? (
            <EmptyState
              icon={search ? Search : Users}
              title={search ? `Tidak ada siswa “${query.trim()}”` : `Belum ada siswa di ${classNameById(data.classes, classId)}`}
              description={search ? "Coba potongan nama yang lebih pendek, atau cari dengan NIS." : "Tambah satu per satu atau import dari Excel."}
            />
          ) : (
            <div className="panel table-panel">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="narrow-cell">
                      <Checkbox
                        aria-label="Pilih semua siswa"
                        checked={checked.length === students.length ? true : checked.length > 0 ? "indeterminate" : false}
                        onCheckedChange={(value) => setSelected(value === true ? students.map((student) => student.id) : [])}
                      />
                    </th>
                    <th scope="col" className="narrow-cell">
                      No
                    </th>
                    <th scope="col">Nama</th>
                    {search && <th scope="col">Kelas</th>}
                    <th scope="col">NIS</th>
                    <th scope="col">L/P</th>
                    <th scope="col">Catatan</th>
                    <th scope="col" className="right">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student, index) => (
                    <tr key={student.id}>
                      <td className="narrow-cell">
                        <Checkbox
                          aria-label={`Pilih ${student.name}`}
                          checked={selected.includes(student.id)}
                          onCheckedChange={(value) =>
                            setSelected((current) => (value === true ? [...current, student.id] : current.filter((id) => id !== student.id)))
                          }
                        />
                      </td>
                      <td className="narrow-cell muted">{index + 1}</td>
                      <td>
                        <strong>{student.name}</strong>
                      </td>
                      {search && <td>{classNameById(data.classes, student.classId)}</td>}
                      <td>{student.nis || <span className="muted">–</span>}</td>
                      <td>{genderCode(student.gender) || <span className="muted">–</span>}</td>
                      <td className="muted">{student.note}</td>
                      <td className="right">
                        {canReorder && (
                          <>
                            <Button size="icon-sm" variant="ghost" aria-label={`Naikkan ${student.name}`} disabled={index === 0} onClick={() => commit((current) => moveStudentInOrder(current, classId, student.id, -1))}>
                              <ArrowUp />
                            </Button>
                            <Button size="icon-sm" variant="ghost" aria-label={`Turunkan ${student.name}`} disabled={index === students.length - 1} onClick={() => commit((current) => moveStudentInOrder(current, classId, student.id, 1))}>
                              <ArrowDown />
                            </Button>
                          </>
                        )}
                        <Button size="icon-sm" variant="ghost" aria-label={`Ubah ${student.name}`} title="Ubah" onClick={() => setEditing(student)}>
                          <Pencil />
                        </Button>
                        <Button size="icon-sm" variant="ghost" className="text-destructive" aria-label={`Hapus ${student.name}`} title="Hapus" onClick={() => void remove([student.id])}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        {editing && <StudentForm key={editing === "new" ? "new" : editing.id} student={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={plan !== null} onOpenChange={(open) => !open && setPlan(null)}>
        {plan && <ImportPreview plan={plan} onCancel={() => setPlan(null)} onApply={() => applyImport(plan)} />}
      </Dialog>
    </section>
  );
}

function StudentForm({ student, onClose }: { student: Student | null; onClose: () => void }) {
  const { data, commit, classId } = useApp();
  const blank: StudentInput = { name: "", classId, nis: "", gender: "", note: "" };
  const [form, setForm] = useState<StudentInput>(student ? { ...student, gender: genderCode(student.gender) } : blank);
  const [problem, setProblem] = useState<string | null>(null);
  const [addedName, setAddedName] = useState("");
  const change = (patch: Partial<StudentInput>) => {
    setForm((current) => ({ ...current, ...patch }));
    setProblem(null);
  };

  function save(keepOpen: boolean) {
    const message = validateStudent(data, form, student?.id);
    if (message) return setProblem(message);
    const name = form.name.trim();
    if (student) commit((current) => updateStudent(current, student.id, form), `Data ${name} diperbarui.`);
    else commit((current) => addStudent(current, form), keepOpen ? undefined : `${name} ditambahkan.`);
    if (!keepOpen) return onClose();
    setAddedName(name);
    setForm({ ...blank, classId: form.classId });
    document.getElementById("student-name")?.focus();
  }

  return (
    <DialogContent title={student ? "Ubah data siswa" : "Tambah siswa"}>
      <form
        className="form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          save(false);
        }}
      >
        <Field label="Nama lengkap" className="span">
          <Input id="student-name" autoFocus aria-invalid={problem !== null && !form.name.trim()} value={form.name} onChange={(event) => change({ name: event.target.value })} />
        </Field>
        <SelectField label="Kelas" value={form.classId} options={data.classes.map((item) => ({ value: item.id, label: item.name }))} onChange={(next) => change({ classId: next })} />
        <SelectField
          label="Jenis kelamin"
          value={form.gender || "-"}
          options={[
            { value: "-", label: "Belum diisi" },
            { value: "L", label: "Laki-laki" },
            { value: "P", label: "Perempuan" }
          ]}
          onChange={(next) => change({ gender: next === "-" ? "" : next })}
        />
        <Field label="NIS (opsional)">
          <Input value={form.nis ?? ""} onChange={(event) => change({ nis: event.target.value })} />
        </Field>
        <Field label="Catatan (opsional)">
          <Input value={form.note ?? ""} onChange={(event) => change({ note: event.target.value })} />
        </Field>
        {student && form.classId !== student.classId && (
          <p className="muted span">Riwayat absensi sebelumnya tetap tercatat di {classNameById(data.classes, student.classId)}.</p>
        )}
        {problem && (
          <p className="notice error span" role="alert">
            {problem}
          </p>
        )}
        {!problem && addedName && (
          <p className="muted span" role="status">
            {addedName} ditambahkan. Lanjut siswa berikutnya.
          </p>
        )}
        <DialogFooter className="span">
          {!student && (
            <Button type="button" variant="outline" onClick={() => save(true)}>
              Simpan, tambah lagi
            </Button>
          )}
          <Button type="submit">Simpan</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function ImportPreview({ plan, onCancel, onApply }: { plan: ImportPlan; onCancel: () => void; onApply: () => void }) {
  const { added, newClasses, skipped } = plan;
  return (
    <DialogContent
      title={added.length > 0 ? `${added.length} siswa siap diimport` : "Tidak ada siswa baru di file ini"}
      description={
        newClasses.length > 0
          ? `Kelas baru yang akan dibuat: ${newClasses.map((item) => item.name).join(", ")}.`
          : "Tidak ada kelas baru yang perlu dibuat."
      }
    >
      {added.length > 0 && (
        <p>
          <strong>Contoh:</strong> {added.slice(0, 4).map((student) => student.name).join(", ")}
          {added.length > 4 && `, dan ${added.length - 4} lainnya`}
        </p>
      )}
      {skipped.length > 0 && (
        <div>
          <p>
            <strong>{skipped.length} baris dilewati</strong>
          </p>
          <ul className="skipped">
            {skipped.map((item) => (
              <li key={item.line}>
                Baris {item.line}, {item.name}: {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          {added.length > 0 ? "Batal" : "Tutup"}
        </Button>
        {added.length > 0 && <Button onClick={onApply}>Import {added.length} siswa</Button>}
      </DialogFooter>
    </DialogContent>
  );
}
