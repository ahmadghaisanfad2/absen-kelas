import { Download, ExternalLink, FolderOpen, History, RefreshCw, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/app-context";
import { CommitInput, Field, PageHeader } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { daysBetween, formatShortDate, todayIso } from "@/lib/dates";
import { getDataDirectory, openDataDirectory, openLink, saveFile } from "@/lib/native";
import { createEmptyData } from "@/lib/seed";
import { backupFileName, createBackup, describeBackupName, errorMessage, parseBackup, writeSafetyBackup } from "@/lib/storage";
import { APP_VERSION, checkForUpdate, installUpdate, RELEASES_URL, REPOSITORY_URL, type UpdateResult } from "@/lib/update";
import type { AppData } from "@/lib/types";

export function SettingsView() {
  const { data, commit } = useApp();
  return (
    <section className="view settings">
      <PageHeader title="Pengaturan" description="Identitas lembaga, backup, dan pembaruan aplikasi." />
      <div className="panel">
        <h2>Identitas lembaga</h2>
        <p className="muted">Tampil di aplikasi dan jadi kop di setiap file rekap Excel.</p>
        <Field label="Nama sekolah atau lembaga">
          <CommitInput
            placeholder="Contoh: SDN 1 Serang"
            value={data.institutionName}
            onCommit={(institutionName) => {
              commit((current) => ({ ...current, institutionName }), "Nama lembaga disimpan.");
              return true;
            }}
          />
        </Field>
      </div>
      <BackupPanel />
      <UpdatePanel />
      <DangerPanel />
    </section>
  );
}

function BackupPanel() {
  const { data, driver, commit, notify, confirm, today } = useApp();
  const [backups, setBackups] = useState<string[]>([]);
  const [directory, setDirectory] = useState("");
  const fail = useCallback((error: unknown) => notify(errorMessage(error), { kind: "error" }), [notify]);

  const refresh = useCallback(() => {
    driver.backups
      ?.list()
      .then((names) => setBackups(names.filter(describeBackupName).reverse()))
      .catch(fail);
  }, [driver, fail]);

  useEffect(() => {
    refresh();
    getDataDirectory().then(setDirectory).catch(() => setDirectory(""));
  }, [refresh]);

  async function saveBackup() {
    try {
      const next = { ...data, lastBackupAt: todayIso() };
      if (await saveFile(backupFileName(), createBackup(next))) {
        commit((current) => ({ ...current, lastBackupAt: next.lastBackupAt }), "Backup tersimpan. Simpan salinannya di luar komputer ini juga.");
      }
    } catch (error) {
      fail(error);
    }
  }

  async function restore(read: () => Promise<string>) {
    try {
      const { data: restored, exportedAt } = parseBackup(await read());
      const age = exportedAt && !Number.isNaN(Date.parse(exportedAt)) ? ` dari ${formatShortDate(todayIso(new Date(exportedAt)))}` : "";
      const accepted = await confirm({
        title: `Pulihkan backup${age}?`,
        description: `Isinya ${describeData(restored)}.\n\nData yang ada sekarang (${describeData(data)}) akan diganti seluruhnya. Cadangannya dibuat dulu secara otomatis.`,
        action: "Pulihkan",
        danger: true
      });
      if (!accepted) return;
      await writeSafetyBackup(driver, data, "sebelum-pulihkan");
      commit(() => restored, "Backup berhasil dipulihkan.", true);
      refresh();
    } catch (error) {
      fail(error);
    }
  }

  const age = data.lastBackupAt ? daysBetween(data.lastBackupAt.slice(0, 10), today) : null;

  return (
    <div className="panel">
      <h2>Backup dan pemulihan</h2>
      <p className="muted">
        {age === null ? "Belum pernah backup." : age <= 0 ? "Backup terakhir hari ini." : `Backup terakhir ${age} hari lalu.`} Simpan
        file backup di flashdisk atau Google Drive seminggu sekali. File yang sama dipakai untuk pindah komputer.
      </p>
      <div className="actions">
        <Button onClick={() => void saveBackup()}>
          <Download /> Simpan backup
        </Button>
        <label className="file-button">
          <Upload size={16} aria-hidden /> Pulihkan dari file
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void restore(() => file.text());
            }}
          />
        </label>
        {directory && (
          <Button variant="ghost" title={directory} onClick={() => void openDataDirectory().catch(fail)}>
            <FolderOpen /> Buka folder data
          </Button>
        )}
      </div>
      {driver.backups && (
        <details className="backup-list">
          <summary>
            <History size={16} aria-hidden /> Cadangan otomatis di komputer ini ({backups.length})
          </summary>
          <p className="muted">Dibuat sekali sehari dan sebelum data dihapus atau diganti. 20 cadangan terbaru disimpan.</p>
          {backups.map((file) => {
            const info = describeBackupName(file)!;
            return (
              <div key={file}>
                <span>
                  {formatShortDate(info.date)}, {info.time} <small>{info.reason}</small>
                </span>
                <Button size="sm" variant="outline" onClick={() => void restore(() => driver.backups!.read(file))}>
                  Pulihkan
                </Button>
              </div>
            );
          })}
        </details>
      )}
    </div>
  );
}

function describeData(data: AppData) {
  return `${data.classes.length} kelas, ${data.students.length} siswa, ${Object.keys(data.attendance).length} hari absensi`;
}

type UpdateState = { kind: "idle" | "checking" } | { kind: "installing"; percent: number | null } | { kind: "error"; message: string } | UpdateResult;

function UpdatePanel() {
  const { notify } = useApp();
  const [state, setState] = useState<UpdateState>({ kind: "idle" });
  const isBusy = state.kind === "checking" || state.kind === "installing";
  const open = (url: string) => void openLink(url).catch((error) => notify(errorMessage(error), { kind: "error" }));

  async function check() {
    setState({ kind: "checking" });
    try {
      setState(await checkForUpdate());
    } catch {
      setState({ kind: "error", message: "Tidak bisa mengecek pembaruan. Pastikan komputer terhubung internet, lalu coba lagi." });
    }
  }

  async function install(update: NonNullable<Extract<UpdateResult, { kind: "available" }>["install"]>) {
    setState({ kind: "installing", percent: null });
    try {
      await installUpdate(update, (percent) => setState({ kind: "installing", percent }));
    } catch (error) {
      setState({ kind: "error", message: `Pembaruan otomatis gagal. Unduh installer-nya secara manual. (${errorMessage(error)})` });
    }
  }

  const message = {
    idle: "Satu-satunya fitur yang butuh internet. Datamu tidak ikut dikirim.",
    checking: "Mengecek versi terbaru…",
    current: "Kamu sudah memakai versi terbaru.",
    available: state.kind === "available" ? `Versi ${state.version} tersedia. ${state.install ? "Aplikasi akan terbuka ulang setelah dipasang." : "Unduh installer-nya untuk memperbarui."}` : "",
    installing: state.kind === "installing" ? `Mengunduh pembaruan${state.percent === null ? "…" : ` ${state.percent}%`}` : "",
    error: state.kind === "error" ? state.message : ""
  }[state.kind];

  return (
    <div className="panel">
      <h2>
        Pembaruan aplikasi <Badge variant="outline">Versi {APP_VERSION}</Badge>
      </h2>
      <p className={state.kind === "error" ? "error-text" : "muted"} role="status">
        {message}
      </p>
      <div className="actions">
        {state.kind === "available" && state.install && <Button onClick={() => void install(state.install!)}>Pasang versi {state.version}</Button>}
        {(state.kind === "error" || (state.kind === "available" && !state.install)) && (
          <Button onClick={() => open(RELEASES_URL)}>
            <ExternalLink /> Buka halaman unduhan
          </Button>
        )}
        <Button variant="outline" disabled={isBusy} onClick={() => void check()}>
          <RefreshCw /> Cek pembaruan
        </Button>
        <Button variant="ghost" onClick={() => open(REPOSITORY_URL)}>
          <ExternalLink /> Tentang & bantuan
        </Button>
      </div>
    </div>
  );
}

function DangerPanel() {
  const { data, driver, commit, notify, confirm } = useApp();

  async function reset() {
    const accepted = await confirm({
      title: "Hapus semua data?",
      description: `${describeData(data)} akan dihapus dan aplikasi mulai dari kosong.${driver.backups ? "\n\nCadangannya dibuat dulu secara otomatis." : ""}`,
      action: "Hapus semua data",
      danger: true
    });
    if (!accepted) return;
    try {
      await writeSafetyBackup(driver, data, "sebelum-hapus-semua");
      commit((current) => ({ ...createEmptyData(), institutionName: current.institutionName }), "Semua data dihapus.", true);
    } catch (error) {
      notify(`Data tidak dihapus karena cadangan gagal dibuat. ${errorMessage(error)}`, { kind: "error" });
    }
  }

  return (
    <div className="panel danger">
      <div>
        <h2>Hapus semua data</h2>
        <p className="muted">Menghapus kelas, siswa, pola jam, dan absensi. Nama lembaga dipertahankan.</p>
      </div>
      <Button variant="outline" className="text-destructive" onClick={() => void reset()}>
        <Trash2 /> Hapus semua data
      </Button>
    </div>
  );
}
