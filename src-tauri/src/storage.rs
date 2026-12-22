//! Penyimpanan data di disk.
//!
//! Semua data kerja disimpan sebagai file JSON di `<folder data aplikasi>/data`, dan cadangan
//! otomatis di `<folder data aplikasi>/cadangan`. Penulisan selalu lewat file sementara lalu
//! rename, supaya file lama tetap utuh kalau komputer mati di tengah proses.

use std::{
    collections::HashMap,
    fs,
    io::{ErrorKind, Write},
    path::Path,
};

const MAX_BACKUPS: usize = 20;

/// Hanya nama file sederhana yang diterima, sehingga frontend tidak bisa menulis ke luar folder data.
pub fn check_name(name: &str) -> Result<(), String> {
    let stem = name.strip_suffix(".json").unwrap_or("");
    let valid = !stem.is_empty()
        && stem.len() <= 80
        && stem
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if valid {
        Ok(())
    } else {
        Err(format!("Nama file tidak valid: {name}"))
    }
}

pub fn write_atomic(directory: &Path, name: &str, contents: &[u8]) -> Result<(), String> {
    check_name(name)?;
    let describe = |error: std::io::Error| format!("Gagal menyimpan {name}: {error}");

    fs::create_dir_all(directory).map_err(describe)?;
    let temporary = directory.join(format!("{name}.tmp"));
    let mut file = fs::File::create(&temporary).map_err(describe)?;
    file.write_all(contents).map_err(describe)?;
    file.sync_all().map_err(describe)?;
    drop(file);
    fs::rename(&temporary, directory.join(name)).map_err(describe)
}

pub fn read_all(directory: &Path) -> Result<HashMap<String, String>, String> {
    list_names(directory)?
        .into_iter()
        .map(|name| {
            // Byte rusak tidak boleh menggagalkan semua file; pemeriksaan JSON ada di frontend.
            let bytes = fs::read(directory.join(&name))
                .map_err(|error| format!("Gagal membaca {name}: {error}"))?;
            Ok((name, String::from_utf8_lossy(&bytes).into_owned()))
        })
        .collect()
}

pub fn read_one(directory: &Path, name: &str) -> Result<String, String> {
    check_name(name)?;
    fs::read_to_string(directory.join(name)).map_err(|error| format!("Gagal membaca {name}: {error}"))
}

pub fn delete(directory: &Path, name: &str) -> Result<(), String> {
    check_name(name)?;
    match fs::remove_file(directory.join(name)) {
        Err(error) if error.kind() != ErrorKind::NotFound => {
            Err(format!("Gagal menghapus {name}: {error}"))
        }
        _ => Ok(()),
    }
}

/// Menyisihkan file yang tidak terbaca supaya isinya masih bisa diselamatkan.
pub fn quarantine(directory: &Path, name: &str, stamp: &str) -> Result<(), String> {
    check_name(name)?;
    let target = format!("{name}.rusak-{stamp}");
    if !stamp.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Penanda waktu tidak valid.".into());
    }
    fs::rename(directory.join(name), directory.join(target))
        .map_err(|error| format!("Gagal menyisihkan {name}: {error}"))
}

/// Nama file JSON di folder, urut naik.
pub fn list_names(directory: &Path) -> Result<Vec<String>, String> {
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("Gagal membaca folder data: {error}")),
    };
    let mut names = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| format!("Gagal membaca folder data: {error}"))?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if check_name(&name).is_ok() {
            names.push(name);
        }
    }
    names.sort();
    Ok(names)
}

/// Nama cadangan diawali tanggal dan jam, jadi urutan nama sama dengan urutan waktu.
pub fn prune_backups(directory: &Path) -> Result<(), String> {
    let names = list_names(directory)?;
    let excess = names.len().saturating_sub(MAX_BACKUPS);
    names.iter().take(excess).try_for_each(|name| delete(directory, name))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temporary_directory(label: &str) -> std::path::PathBuf {
        let directory = std::env::temp_dir().join(format!("absen-kelas-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&directory);
        directory
    }

    #[test]
    fn rejects_names_outside_the_data_folder() {
        for name in ["../x.json", "a/b.json", "a\\b.json", ".json", "x.txt", "C:x.json", ""] {
            assert!(check_name(name).is_err(), "{name} seharusnya ditolak");
        }
        assert!(check_name("absensi-2026-12.json").is_ok());
    }

    #[test]
    fn replaces_reads_and_deletes_files() {
        let directory = temporary_directory("tulis");
        assert!(read_all(&directory).unwrap().is_empty());
        write_atomic(&directory, "data.json", b"satu").unwrap();
        write_atomic(&directory, "data.json", b"dua").unwrap();
        assert_eq!(read_all(&directory).unwrap()["data.json"], "dua");
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 1);
        delete(&directory, "data.json").unwrap();
        delete(&directory, "data.json").unwrap();
        assert!(read_all(&directory).unwrap().is_empty());
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn quarantined_files_are_kept_but_not_loaded() {
        let directory = temporary_directory("rusak");
        write_atomic(&directory, "data.json", b"{rusak").unwrap();
        quarantine(&directory, "data.json", "20261222-0700").unwrap();
        assert!(read_all(&directory).unwrap().is_empty());
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 1);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn keeps_only_the_newest_backups() {
        let directory = temporary_directory("cadangan");
        for day in 1..=25 {
            write_atomic(&directory, &format!("2026-12-{day:02}_0700_otomatis.json"), b"{}").unwrap();
        }
        prune_backups(&directory).unwrap();
        let names = list_names(&directory).unwrap();
        assert_eq!(names.len(), MAX_BACKUPS);
        assert_eq!(names[0], "2026-12-06_0700_otomatis.json");
        fs::remove_dir_all(directory).unwrap();
    }
}
