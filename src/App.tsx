import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  LoaderCircle,
  Settings,
  Users,
  X,
  type LucideIcon
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AppContext, type AppContextValue, type ConfirmOptions, type ToastOptions, type ViewKey } from "./app-context";
import appLogoUrl from "./assets/app-logo-ui.png";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { todayIso } from "./lib/dates";
import { writeDailyBackup, type DataDriver, type DataSaver } from "./lib/storage";
import type { AppData } from "./lib/types";
import { AttendanceView } from "./views/attendance";
import { ClassesView } from "./views/classes";
import { DashboardView } from "./views/dashboard";
import { ExportsView } from "./views/exports";
import { SchedulesView } from "./views/schedules";
import { SettingsView } from "./views/settings";
import { StudentsView } from "./views/students";

const VIEWS: Array<{ key: ViewKey; label: string; icon: LucideIcon; component: () => React.ReactNode }> = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, component: DashboardView },
  { key: "attendance", label: "Input Absensi", icon: ClipboardList, component: AttendanceView },
  { key: "students", label: "Data Siswa", icon: Users, component: StudentsView },
  { key: "classes", label: "Data Kelas", icon: GraduationCap, component: ClassesView },
  { key: "schedules", label: "Pengaturan Jam", icon: CalendarClock, component: SchedulesView },
  { key: "exports", label: "Rekap & Export", icon: FileSpreadsheet, component: ExportsView },
  { key: "settings", label: "Pengaturan", icon: Settings, component: SettingsView }
];

type Toast = ToastOptions & { id: number; message: string };

export default function App({
  initialData,
  initialMessage,
  driver,
  saver
}: {
  initialData: AppData;
  initialMessage?: string;
  driver: DataDriver;
  saver: DataSaver;
}) {
  const [data, setData] = useState(initialData);
  const latest = useRef(initialData);
  const [view, setView] = useState<ViewKey>("dashboard");
  const [today, setToday] = useState(todayIso);
  const [date, setDate] = useState(today);
  const [chosenClassId, setClassId] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [question, setQuestion] = useState<(ConfirmOptions & { answer: (value: boolean) => void }) | null>(null);
  const mainPanel = useRef<HTMLElement>(null);
  const classId = data.classes.some((item) => item.id === chosenClassId) ? chosenClassId : (data.classes[0]?.id ?? "");

  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  const notify = useCallback(
    (message: string, options: ToastOptions = {}) => {
      const id = Date.now() + Math.random();
      setToasts((current) => [...current.slice(-2), { id, message, ...options }]);
      window.setTimeout(() => dismiss(id), options.action || options.kind === "error" ? 9000 : 4000);
    },
    [dismiss]
  );

  const commit = useCallback<AppContextValue["commit"]>(
    (change, message, undoable) => {
      const previous = latest.current;
      const next = change(previous);
      latest.current = next;
      setData(next);
      if (!message) return;
      const undo = () => {
        if (latest.current !== next) {
          notify("Tidak bisa diurungkan karena datanya sudah diubah lagi.", { kind: "info" });
          return;
        }
        latest.current = previous;
        setData(previous);
        notify("Perubahan diurungkan.", { kind: "info" });
      };
      notify(message, undoable ? { action: { label: "Urungkan", run: undo } } : undefined);
    },
    [notify]
  );

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((answer) => setQuestion({ ...options, answer })),
    []
  );

  function closeQuestion(value: boolean) {
    question?.answer(value);
    setQuestion(null);
  }

  useEffect(() => {
    void saver.save(data);
  }, [data, saver]);

  useEffect(() => {
    if (initialMessage) notify(initialMessage);
  }, [initialMessage, notify]);

  useEffect(() => {
    writeDailyBackup(driver, latest.current).catch(() =>
      notify("Cadangan harian gagal dibuat. Simpan backup sendiri dari menu Pengaturan.", { kind: "error" })
    );
  }, [driver, notify, today]);

  // Komputer sekolah sering tidak dimatikan semalaman, jadi tanggal kerja perlu ikut berganti.
  useEffect(() => {
    const refresh = () => {
      const current = todayIso();
      if (current === today) return;
      setToday(current);
      setDate((selected) => (selected === today ? current : selected));
    };
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [today]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saver.save(latest.current).then(() => {
          if (saver.getState().kind === "saved") notify("Semua data sudah tersimpan.");
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [notify, saver]);

  useEffect(() => {
    if (!isTauri()) return;
    const listener = getCurrentWindow().onCloseRequested(async (event) => {
      await saver.save(latest.current);
      const state = saver.getState();
      if (state.kind !== "error") return;
      event.preventDefault();
      const leave = await confirm({
        title: "Perubahan terakhir belum tersimpan",
        description: `${state.message}\n\nKalau aplikasi ditutup sekarang, perubahan terakhir hilang.`,
        action: "Tutup tanpa menyimpan",
        danger: true
      });
      if (leave) await getCurrentWindow().destroy();
    });
    return () => void listener.then((stop) => stop());
  }, [confirm, saver]);

  const goTo = useCallback((next: ViewKey) => {
    setView(next);
    mainPanel.current?.scrollTo({ top: 0 });
  }, []);

  const context = useMemo<AppContextValue>(
    () => ({ data, driver, commit, notify, confirm, goTo, today, date, setDate, classId, setClassId }),
    [data, driver, commit, notify, confirm, goTo, today, date, classId]
  );
  const ActiveView = VIEWS.find((item) => item.key === view)!.component;

  return (
    <AppContext.Provider value={context}>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand">
            <img src={appLogoUrl} alt="" />
            <div>
              <strong>Absen Kelas</strong>
              <small title={data.institutionName}>{data.institutionName.trim() || "Nama lembaga belum diisi"}</small>
            </div>
          </div>
          <nav aria-label="Menu utama">
            {VIEWS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                className="nav-item"
                title={label}
                aria-current={view === key ? "page" : undefined}
                onClick={() => goTo(key)}
              >
                <Icon size={18} aria-hidden />
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <SaveStatus saver={saver} onRetry={() => void saver.save(latest.current)} />
        </aside>

        <main className="main-panel" ref={mainPanel}>
          <ActiveView key={view} />
        </main>
      </div>

      <div className="toasts" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.kind ?? "success"}`} role={toast.kind === "error" ? "alert" : "status"}>
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  dismiss(toast.id);
                  toast.action?.run();
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button type="button" className="toast-close" aria-label="Tutup notifikasi" onClick={() => dismiss(toast.id)}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      <Dialog open={question !== null} onOpenChange={(open) => !open && closeQuestion(false)}>
        {question && (
          <DialogContent role="alertdialog" title={question.title} description={question.description} hideClose>
            <DialogFooter>
              <Button variant="outline" onClick={() => closeQuestion(false)}>
                Batal
              </Button>
              <Button variant={question.danger ? "destructive" : "default"} onClick={() => closeQuestion(true)}>
                {question.action}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </AppContext.Provider>
  );
}

function SaveStatus({ saver, onRetry }: { saver: DataSaver; onRetry: () => void }) {
  const state = useSyncExternalStore(saver.subscribe, saver.getState);

  if (state.kind === "error") {
    return (
      <div className="save-status error" role="alert" title={state.message}>
        <CircleAlert size={18} aria-hidden />
        <div>
          <strong>Belum tersimpan</strong>
          <small>{state.message}</small>
          <button type="button" onClick={onRetry}>
            Coba simpan lagi
          </button>
        </div>
      </div>
    );
  }
  const time = state.kind === "saved" && state.at?.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="save-status" title="Data tersimpan otomatis di perangkat ini">
      {state.kind === "saving" ? <LoaderCircle size={18} aria-hidden /> : <CheckCircle2 size={18} aria-hidden />}
      <div>
        <strong>{state.kind === "saving" ? "Menyimpan…" : "Tersimpan otomatis"}</strong>
        <small>{time ? `Terakhir pukul ${time}` : "Di perangkat ini, tanpa internet"}</small>
      </div>
    </div>
  );
}
