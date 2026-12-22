import { DatabaseBackup, FlaskConical, School } from "lucide-react";
import { useEffect, useState } from "react";
import appLogoUrl from "../assets/app-logo-ui.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common";
import { formatShortDate } from "@/lib/dates";
import { createDemoData, createEmptyData } from "@/lib/seed";
import { describeBackupName, errorMessage, parseBackup, recoverFromBackup, type Damage, type DataDriver } from "@/lib/storage";
import type { AppData } from "@/lib/types";

export function WelcomeView({
  driver,
  damage,
  onStart
}: {
  driver: DataDriver;
  damage: Damage | null;
  onStart: (data: AppData, message?: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const [backups, setBackups] = useState<string[]>([]);

  useEffect(() => {
    driver.backups
      ?.list()
      .then((names) => setBackups(names.filter(describeBackupName).reverse().slice(0, 5)))
      .catch(() => setBackups([]));
  }, [driver]);

  async function start(prepare: () => AppData | Promise<AppData>, message?: string) {
    try {
      await onStart(await prepare(), message);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  const restoreFile = (file: File) => start(async () => parseBackup(await file.text()).data, "Data dari backup sudah dipulihkan.");

  const restoreLocal = (name: string) =>
    start(async () => {
      const { data } = parseBackup(await driver.backups!.read(name));
      return damage ? recoverFromBackup(damage, data) : data;
    }, "Data dari cadangan sudah dipulihkan.");

  return (
    <main className="full-screen">
      <section className="panel welcome">
        <img src={appLogoUrl} alt="" />
        {damage ? (
          <>
            <h1>{damage.data ? "Sebagian data absensi tidak terbaca" : "Data utama tidak terbaca"}</h1>
            <p className="muted">
              File {damage.damaged.join(", ")} rusak, biasanya karena komputer mati mendadak atau disk bermasalah. File
              aslinya tidak dihapus. {backups.length > 0 ? "Pilih cadangan paling atas; absensi yang masih terbaca tetap dipakai." : "Kembalikan data dari file backup terakhir yang kamu punya."}
            </p>
          </>
        ) : (
          <>
            <h1>Selamat datang di Absen Kelas</h1>
            <p className="muted">
              Salin buku absen ke komputer, lalu buat rekapnya dalam satu klik. Semua data tersimpan di komputer ini,
              tanpa akun dan tanpa internet.
            </p>
          </>
        )}

        {problem && (
          <p className="notice error" role="alert">
            {problem}
          </p>
        )}

        {!damage && (
          <form
            className="welcome-form"
            onSubmit={(event) => {
              event.preventDefault();
              void start(() => ({ ...createEmptyData(), institutionName: name.trim() }));
            }}
          >
            <Field label="Nama sekolah atau lembaga">
              <Input autoFocus placeholder="Contoh: SDN 1 Serang" value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Button type="submit">
              <School /> Mulai dengan data sendiri
            </Button>
          </form>
        )}

        {backups.length > 0 && (
          <div className="backup-list">
            <h2>Cadangan otomatis di komputer ini</h2>
            {backups.map((file) => {
              const info = describeBackupName(file)!;
              return (
                <div key={file}>
                  <span>
                    {formatShortDate(info.date)}, {info.time} <small>{info.reason}</small>
                  </span>
                  <Button size="sm" variant="outline" onClick={() => void restoreLocal(file)}>
                    Pulihkan
                  </Button>
                </div>
              );
            })}
          </div>
        )}

        <div className="actions">
          {damage?.data && (
            <Button onClick={() => void start(() => damage.data!)}>Lanjut dengan data yang masih terbaca</Button>
          )}
          {!damage && (
            <Button variant="outline" onClick={() => void start(createDemoData)}>
              <FlaskConical /> Coba dengan data contoh
            </Button>
          )}
          <label className="file-button">
            <DatabaseBackup size={16} aria-hidden /> Pulihkan dari file backup
            <input
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void restoreFile(file);
              }}
            />
          </label>
          {damage && !damage.data && (
            <Button variant="ghost" onClick={() => void start(createEmptyData)}>
              Mulai dari kosong
            </Button>
          )}
        </div>
      </section>
    </main>
  );
}
