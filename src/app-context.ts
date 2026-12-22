import { createContext, useContext } from "react";
import type { DataDriver } from "./lib/storage";
import type { AppData } from "./lib/types";

export type ViewKey = "dashboard" | "attendance" | "students" | "classes" | "schedules" | "exports" | "settings";

export interface ToastOptions {
  kind?: "success" | "error" | "info";
  action?: { label: string; run: () => void };
}

export interface ConfirmOptions {
  title: string;
  description: string;
  action: string;
  danger?: boolean;
}

export interface AppContextValue {
  data: AppData;
  driver: DataDriver;
  /** Menyimpan perubahan; dengan `undoable`, notifikasinya punya tombol Urungkan. */
  commit: (change: (data: AppData) => AppData, message?: string, undoable?: boolean) => void;
  notify: (message: string, options?: ToastOptions) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  goTo: (view: ViewKey) => void;
  today: string;
  /** Tanggal dan kelas yang sedang dikerjakan, dipakai bersama semua layar. */
  date: string;
  setDate: (date: string) => void;
  classId: string;
  setClassId: (classId: string) => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp harus dipakai di dalam App.");
  return value;
}
