import { GraduationCap, Plus, Trash2, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "@/app-context";
import { CommitInput, EmptyState, Field, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addClass, deleteClass, findClassByName, renameClass } from "@/lib/attendance";
import { errorMessage, writeSafetyBackup } from "@/lib/storage";
import type { ClassGroup } from "@/lib/types";

export function ClassesView() {
  const { data, driver, commit, notify, confirm, goTo, setClassId } = useApp();
  const [name, setName] = useState("");
  const studentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const student of data.students) counts.set(student.classId, (counts.get(student.classId) ?? 0) + 1);
    return counts;
  }, [data.students]);

  function add() {
    const cleanName = name.trim();
    if (!cleanName) return notify("Tulis nama kelasnya dulu.", { kind: "error" });
    if (findClassByName(data.classes, cleanName)) return notify(`${cleanName} sudah ada.`, { kind: "error" });
    commit((current) => addClass(current, cleanName), `${cleanName} ditambahkan.`);
    setName("");
  }

  function rename(classGroup: ClassGroup, nextName: string) {
    if (!nextName) {
      notify("Nama kelas tidak boleh kosong.", { kind: "error" });
      return false;
    }
    const duplicate = findClassByName(data.classes, nextName);
    if (duplicate && duplicate.id !== classGroup.id) {
      notify(`${nextName} sudah ada.`, { kind: "error" });
      return false;
    }
    commit((current) => renameClass(current, classGroup.id, nextName), `Nama kelas diubah menjadi ${nextName}.`);
    return true;
  }

  async function remove(classGroup: ClassGroup) {
    const count = studentCounts.get(classGroup.id) ?? 0;
    const accepted = await confirm({
      title: `Hapus ${classGroup.name}?`,
      description:
        count > 0
          ? `${count} siswa di kelas ini dan semua riwayat absensinya ikut terhapus.\n\nKalau siswanya hanya naik atau pindah kelas, pindahkan dulu lewat Data Siswa.`
          : "Riwayat absensi yang pernah dicatat di kelas ini ikut terhapus.",
      action: "Hapus kelas",
      danger: true
    });
    if (!accepted) return;
    try {
      await writeSafetyBackup(driver, data, "sebelum-hapus-kelas");
    } catch (error) {
      return notify(`Kelas tidak dihapus karena cadangan gagal dibuat. ${errorMessage(error)}`, { kind: "error" });
    }
    commit((current) => deleteClass(current, classGroup.id), `${classGroup.name} dihapus.`, true);
  }

  return (
    <section className="view">
      <PageHeader title="Data Kelas" description="Klik nama kelas untuk mengubahnya. Urutannya otomatis mengikuti nama." />
      <form
        className="panel toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <Field label="Kelas baru" className="wide">
          <Input placeholder="Contoh: Kelas 3B" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Button type="submit">
          <Plus /> Tambah Kelas
        </Button>
      </form>

      {data.classes.length === 0 ? (
        <EmptyState icon={GraduationCap} title="Belum ada kelas" description="Tambahkan di atas, atau import Excel siswa. Kelas yang belum ada akan dibuat otomatis.">
          <Button variant="outline" onClick={() => goTo("students")}>
            Import dari Excel
          </Button>
        </EmptyState>
      ) : (
        <div className="panel table-panel">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Nama kelas</th>
                <th scope="col">Jumlah siswa</th>
                <th scope="col" className="right">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody>
              {data.classes.map((classGroup) => (
                <tr key={classGroup.id}>
                  <td>
                    <CommitInput
                      className="quiet-input"
                      aria-label={`Nama kelas ${classGroup.name}`}
                      value={classGroup.name}
                      onCommit={(next) => rename(classGroup, next)}
                    />
                  </td>
                  <td>{studentCounts.get(classGroup.id) ?? 0} siswa</td>
                  <td className="right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setClassId(classGroup.id);
                        goTo("students");
                      }}
                    >
                      <Users /> Lihat siswa
                    </Button>
                    <Button size="icon-sm" variant="ghost" className="text-destructive" aria-label={`Hapus ${classGroup.name}`} title="Hapus kelas" onClick={() => void remove(classGroup)}>
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
