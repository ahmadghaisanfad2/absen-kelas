import { invoke, isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { DataDriver } from "./storage";

const BROWSER_PREFIX = "absen-kelas:v2:";

function stamp() {
  return new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
}

const desktopDriver: DataDriver = {
  readAll: () => invoke("read_data_files"),
  write: (name, contents) => invoke("write_data_file", { name, contents }),
  remove: (name) => invoke("delete_data_file", { name }),
  quarantine: (name) => invoke("quarantine_data_file", { name, stamp: stamp() }),
  backups: {
    list: () => invoke("list_backups"),
    read: (name) => invoke("read_backup", { name }),
    write: (name, contents) => invoke("write_backup", { name, contents })
  }
};

/** Dipakai saat pengembangan di browser; kapasitasnya terbatas dan tidak punya cadangan otomatis. */
const browserDriver: DataDriver = {
  async readAll() {
    const names = Object.keys(localStorage).filter((key) => key.startsWith(BROWSER_PREFIX));
    return Object.fromEntries(names.map((key) => [key.slice(BROWSER_PREFIX.length), localStorage.getItem(key) ?? ""]));
  },
  async write(name, contents) {
    try {
      localStorage.setItem(BROWSER_PREFIX + name, contents);
    } catch {
      throw new Error("Penyimpanan browser penuh. Pakai aplikasi desktop untuk data sebesar ini.");
    }
  },
  async remove(name) {
    localStorage.removeItem(BROWSER_PREFIX + name);
  },
  async quarantine(name) {
    localStorage.setItem(`absen-kelas:rusak:${stamp()}:${name}`, localStorage.getItem(BROWSER_PREFIX + name) ?? "");
    localStorage.removeItem(BROWSER_PREFIX + name);
  }
};

export function getDriver() {
  return isTauri() ? desktopDriver : browserDriver;
}

export type SavedFile = { path: string | null };

/** Menyimpan file pilihan operator. Mengembalikan `null` kalau dibatalkan. */
export async function saveFile(name: string, contents: string | Uint8Array): Promise<SavedFile | null> {
  const bytes = typeof contents === "string" ? new TextEncoder().encode(contents) : contents;
  if (isTauri()) {
    const path = await invoke<string | null>("save_file_as", bytes, {
      headers: { "file-name": encodeURIComponent(name) }
    });
    return path === null ? null : { path };
  }

  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { path: null };
}

export function showInFolder(path: string) {
  return invoke<void>("show_in_folder", { path });
}

export function getDataDirectory() {
  return isTauri() ? invoke<string>("get_app_data_dir") : Promise.resolve("");
}

export function openDataDirectory() {
  return invoke<void>("open_app_data_dir");
}

export async function openLink(url: string) {
  if (isTauri()) await openUrl(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}
