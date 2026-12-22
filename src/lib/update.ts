import { isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import packageJson from "../../package.json";

export const APP_VERSION = packageJson.version;
export const REPOSITORY_URL = "https://github.com/ahmadghaisanfad2/absen-kelas";
export const RELEASES_URL = `${REPOSITORY_URL}/releases/latest`;

export type UpdateResult =
  | { kind: "current" }
  /** `install` tidak ada kalau pembaruan harus diunduh manual. */
  | { kind: "available"; version: string; install?: Update };

export function isNewerVersion(candidate: string, current: string) {
  const parse = (version: string) =>
    version.trim().replace(/^v/i, "").split("-")[0].split(".").map((part) => Number.parseInt(part, 10) || 0);
  const [first, second] = [parse(candidate), parse(current)];
  for (let index = 0; index < Math.max(first.length, second.length); index += 1) {
    const difference = (first[index] ?? 0) - (second[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

async function checkGithub(): Promise<UpdateResult> {
  const response = await fetch("https://api.github.com/repos/ahmadghaisanfad2/absen-kelas/releases/latest", {
    headers: { Accept: "application/vnd.github+json" }
  });
  if (!response.ok) throw new Error(`GitHub menjawab dengan status ${response.status}.`);
  const { tag_name: tag } = (await response.json()) as { tag_name: string };
  return isNewerVersion(tag, APP_VERSION) ? { kind: "available", version: tag.replace(/^v/i, "") } : { kind: "current" };
}

export async function checkForUpdate(): Promise<UpdateResult> {
  if (isTauri()) {
    try {
      const update = await check();
      if (update) return { kind: "available", version: update.version, install: update };
    } catch {
      // Paket otomatis tidak tersedia untuk perangkat ini; tetap beri tahu kalau ada rilis baru.
    }
  }
  return checkGithub();
}

export async function installUpdate(update: Update, onProgress: (percent: number | null) => void) {
  let total = 0;
  let downloaded = 0;
  await update.downloadAndInstall((event) => {
    if (event.event === "Started") total = event.data.contentLength ?? 0;
    if (event.event === "Progress") {
      downloaded += event.data.chunkLength;
      onProgress(total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null);
    }
  });
  await relaunch();
}
