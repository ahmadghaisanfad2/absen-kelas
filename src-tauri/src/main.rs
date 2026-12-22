#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod storage;

use std::{collections::HashMap, fs, path::PathBuf};

use percent_encoding::percent_decode_str;
use tauri::{ipc::InvokeBody, AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

fn app_folder(app: &AppHandle, child: &str) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|directory| directory.join(child))
        .map_err(|error| format!("Gagal menemukan folder data aplikasi: {error}"))
}

fn data_folder(app: &AppHandle) -> Result<PathBuf, String> {
    app_folder(app, "data")
}

fn backup_folder(app: &AppHandle) -> Result<PathBuf, String> {
    app_folder(app, "cadangan")
}

#[tauri::command]
async fn read_data_files(app: AppHandle) -> Result<HashMap<String, String>, String> {
    storage::read_all(&data_folder(&app)?)
}

#[tauri::command]
async fn write_data_file(app: AppHandle, name: String, contents: String) -> Result<(), String> {
    storage::write_atomic(&data_folder(&app)?, &name, contents.as_bytes())
}

#[tauri::command]
async fn delete_data_file(app: AppHandle, name: String) -> Result<(), String> {
    storage::delete(&data_folder(&app)?, &name)
}

#[tauri::command]
async fn quarantine_data_file(app: AppHandle, name: String, stamp: String) -> Result<(), String> {
    storage::quarantine(&data_folder(&app)?, &name, &stamp)
}

#[tauri::command]
async fn list_backups(app: AppHandle) -> Result<Vec<String>, String> {
    storage::list_names(&backup_folder(&app)?)
}

#[tauri::command]
async fn read_backup(app: AppHandle, name: String) -> Result<String, String> {
    storage::read_one(&backup_folder(&app)?, &name)
}

#[tauri::command]
async fn write_backup(app: AppHandle, name: String, contents: String) -> Result<(), String> {
    let directory = backup_folder(&app)?;
    storage::write_atomic(&directory, &name, contents.as_bytes())?;
    storage::prune_backups(&directory)
}

#[tauri::command]
fn get_app_data_dir(app: AppHandle) -> Result<String, String> {
    Ok(app_folder(&app, "")?.to_string_lossy().into_owned())
}

#[tauri::command]
fn open_app_data_dir(app: AppHandle) -> Result<(), String> {
    let directory = app_folder(&app, "")?;
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Gagal menyiapkan folder data aplikasi: {error}"))?;
    app.opener()
        .open_path(directory.to_string_lossy(), None::<&str>)
        .map_err(|error| format!("Gagal membuka folder data aplikasi: {error}"))
}

/// Menampilkan dialog "Simpan sebagai" lalu menulis isi request ke lokasi yang dipilih operator.
/// Mengembalikan lokasi file, atau `None` kalau operator membatalkan.
#[tauri::command]
async fn save_file_as(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<Option<String>, String> {
    let InvokeBody::Raw(contents) = request.body() else {
        return Err("Isi file tidak valid.".into());
    };
    let encoded_name = request
        .headers()
        .get("file-name")
        .and_then(|value| value.to_str().ok())
        .ok_or("Nama file tidak ada.")?;
    let name = percent_decode_str(encoded_name).decode_utf8_lossy().into_owned();
    let extension = name.rsplit('.').next().unwrap_or("").to_string();
    let label = if extension == "xlsx" { "Excel" } else { "Backup Absen Kelas" };

    let mut dialog = app
        .dialog()
        .file()
        .set_file_name(&name)
        .add_filter(label, &[extension.as_str()]);
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }
    let Some(target) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    let path = target
        .into_path()
        .map_err(|error| format!("Lokasi file tidak valid: {error}"))?;
    fs::write(&path, contents).map_err(|error| {
        format!("File tidak bisa disimpan. Kalau file itu sedang terbuka di Excel, tutup dulu lalu coba lagi. ({error})")
    })?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
fn show_in_folder(app: AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|error| format!("Gagal membuka folder: {error}"))
}

fn main() {
    tauri::Builder::default()
        // Dua jendela yang menulis ke file yang sama bisa saling menimpa, jadi cukup satu.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            read_data_files,
            write_data_file,
            delete_data_file,
            quarantine_data_file,
            list_backups,
            read_backup,
            write_backup,
            get_app_data_dir,
            open_app_data_dir,
            save_file_as,
            show_in_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running Absen Kelas");
}
