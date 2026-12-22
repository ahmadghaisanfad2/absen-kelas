# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

Absen Kelas is an offline desktop app (Tauri 2 + React 19) for Indonesian school operators to digitize student attendance from physical attendance books. All UI text is Bahasa Indonesia. No backend, no accounts — data lives in JSON files on the operator's machine.

## Commands

| Task | Command |
|---|---|
| Install deps | `npm install` |
| Dev server (browser) | `npm run dev` |
| Dev server (Tauri desktop shell) | `npm run tauri dev` |
| Run tests | `npm test` (runs `vitest run`) |
| Type-check + build frontend | `npm run build` (`tsc && vite build`) |
| Build desktop installer | `npm run tauri build` (requires Rust toolchain) |
| Release | Set the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, add `docs/release-notes-vX.Y.Z.md`, tag `vX.Y.Z` and push — GitHub Actions builds macOS/Windows installers and publishes to GitHub Releases |

## Architecture

**UI**: `src/main.tsx` loads the data and picks the first screen: `views/welcome.tsx` (fresh install or damaged data) or `App.tsx`. `App.tsx` is the shell: sidebar, toasts with undo, confirm dialog, autosave. Each screen is one file in `src/views/`; they share state through `useApp()` (`src/app-context.ts`). Navigation is a `ViewKey` state variable. No router.

**Changing data**: views call `commit((data) => newData, message?, undoable?)`. Never mutate `AppData`.

**Pure business logic in `src/lib/`**: functions take `AppData` and return new `AppData`. No React dependencies in this layer.

| File | Purpose |
|---|---|
| `types.ts` | All TypeScript interfaces (`AppData`, `Student`, `AttendanceEntry`, etc.) |
| `attendance.ts` | Core CRUD, fill-present, schedule selection, summary and daily rows |
| `storage.ts` | Loading, 0.1.x migration, `DataSaver` (autosave), damage recovery, backup files |
| `native.ts` | `DataDriver` for Tauri and for the browser, save dialog, links |
| `update.ts` | In-app updater |
| `excel.ts` | Student import with preview, template, report workbook (ExcelJS, loaded on demand) |
| `seed.ts` | Empty data and demo data |
| `status.ts`, `gender.ts`, `dates.ts`, `ids.ts` | Status codes, L/P parsing, local-time ISO dates, IDs |

**Attendance shape**: `attendance[date][classId][studentId][slotId] = { status, customStatus?, note? }`. An unfilled cell has no entry; it is never treated as Alpa. The class is the one the student was in on that date, so moving class keeps history.

**Files** (in the Tauri app data directory): `data/data.json`, `data/absensi-YYYY-MM.json` (statuses packed to one letter), and `cadangan/` (20 newest automatic backups). `DataSaver` writes only what changed. Damaged files are renamed, never deleted, and only after the operator picks how to recover. In the browser the same files live in localStorage under `absen-kelas:v2:`. The old `absen-kelas:v1` key is read once for migration and left in place.

**Dates** are always local time. Do not use `toISOString()` to get today's date.

**UI components**: shadcn/ui primitives in `src/components/ui/`, shared pieces in `src/components/common.tsx`. Layout lives in `src/styles.css` inside `@layer components`, so Tailwind utilities on an element win over it.

**Tauri backend** (`src-tauri/src/`): `main.rs` has the commands, `storage.rs` the atomic file writes (with tests). The CSP is in `tauri.conf.json`; `npm run dev` does not apply it.

## Path Alias

`@` maps to `./src/` (configured in both `vite.config.ts` and `tsconfig.json`).

## Testing

Tests use Vitest (configured in `vite.config.ts` with `environment: "node"`, `globals: true`), co-located as `src/lib/*.test.ts`. Run a single file with `npx vitest run src/lib/attendance.test.ts`. Rust tests: `cargo test` in `src-tauri` (needs a built `dist`). CI runs both, with the Rust part on Windows and macOS.

## Product Principles (from CONTRIBUTING.md)

- Stay offline-first. No mandatory backend for core features.
- Target non-technical school operators.
- Use familiar Indonesian terminology.
- Keep scope tight: attendance, recap, import, export.
