![Absen Kelas GitHub banner](assets/brand/github-banner.png)

# Absen Kelas

Absen Kelas adalah aplikasi desktop offline untuk membantu tim operasional sekolah atau pesantren
menginput dan merekap absensi siswa per jam pelajaran.

Tujuan proyek ini sederhana: operator bisa menyalin data dari buku absen fisik ke aplikasi dengan cepat,
tanpa backend, tanpa akun, dan tanpa biaya server.

![Lembar input absensi](docs/screenshots/input-absensi.png)

## Fitur Utama

- **Input secepat buku absen.** Satu lembar per kelas dan tanggal. Klik **Hadir Semua**, lalu ubah yang berbeda.
  Bisa juga lewat keyboard: `H` Hadir, `I` Izin, `S` Sakit, `A` Alpa, `T` Tugas/Piket, `L` Lainnya.
- **Pola jam sesuai sekolah.** Buat beberapa pola (hari biasa, Jumat, Ramadhan) yang terpilih otomatis sesuai hari.
  Istirahat dan jam pemisah tidak ikut diabsen.
- **Import siswa dari Excel**, dengan pratinjau dan penjelasan untuk baris yang dilewati.
- **Rekap harian, bulanan, atau per periode** ke Excel, satu sheet per kelas, lengkap dengan persentase kehadiran.
- **Tersimpan otomatis di komputer sendiri**, dengan cadangan harian serta backup ke file untuk flashdisk atau pindah komputer.
- Berjalan di Windows dan macOS, tanpa internet dan tanpa akun.

![Rekap bulanan](docs/screenshots/rekap.png)

## Kenapa Open Source?

Banyak sekolah kecil masih merekap absensi dari buku fisik ke spreadsheet manual. Proyek ini memberi
alternatif gratis yang bisa dijalankan di satu komputer operator tanpa layanan berbayar. Sekolah,
developer lokal, dan komunitas pendidikan bisa memakai, memodifikasi, menerjemahkan, atau menyesuaikan
alur absensi sesuai kebutuhan masing-masing.

## Download dan Install

Download installer terbaru dari halaman
[GitHub Releases](https://github.com/ahmadghaisanfad2/absen-kelas/releases/latest).

### Windows

Download file `.exe` atau `.msi`, lalu jalankan installer seperti aplikasi Windows biasa.
Jika Windows SmartScreen menampilkan peringatan karena aplikasi ini masih baru, pastikan file berasal
dari halaman release resmi, lalu klik **More info** dan **Run anyway**.

### macOS

Download file `.dmg`, buka, lalu drag **Absen Kelas.app** ke folder **Applications**.

Catatan penting: build macOS belum ditandatangani dan belum dinotarize oleh Apple karena proyek
ini masih open source awal dan belum memakai akun Apple Developer berbayar. Karena itu macOS Gatekeeper
bisa menampilkan pesan seperti **"Absen Kelas" Not Opened** atau **Apple could not verify "Absen Kelas"
is free of malware**.

Ini bukan berarti GitHub menemukan malware. Peringatan tersebut muncul karena macOS belum bisa
memverifikasi identitas developer aplikasi. Lihat panduan lengkap di
[docs/install-macos.md](docs/install-macos.md).

## Format Import Excel Siswa

Kolom wajib:

| nama_siswa | kelas |
| --- | --- |
| Ahmad Fauzan | Kelas 1A |

Kolom opsional:

| nis | jenis_kelamin | catatan |
| --- | --- | --- |
| 1001 | L | Ketua kelas |

Judul kolom lain yang umum seperti `Nama`, `NISN`, atau `L/P` juga dikenali. Template siap pakai tersedia di
halaman **Data Siswa**.

## Lokasi Data

Buka lewat **Pengaturan → Buka folder data**. Folder `data` berisi data utama dan satu file absensi per bulan,
folder `cadangan` berisi 20 cadangan otomatis terakhir. Untuk pindah komputer, pakai **Simpan backup** lalu
**Pulihkan dari file** di komputer baru.

## Menjalankan di Mode Development

```bash
npm install
npm run dev
```

Untuk menjalankan shell desktop Tauri:

```bash
npm run tauri dev
```

## Build

Build web assets:

```bash
npm run build
```

Build installer desktop:

```bash
npm run tauri build
```

Catatan: build Tauri membutuhkan Rust toolchain dan dependency platform untuk Windows/macOS.

## Membuat Installer Windows/macOS

Repo ini sudah menyiapkan GitHub Actions di `.github/workflows/release.yml`.

Cara release:

```bash
git tag v0.2.0
git push origin v0.2.0
```

GitHub Actions akan membangun installer macOS dan Windows, menerbitkan release publik, lalu memakai
`docs/release-notes-vX.Y.Z.md` sebagai update log. Pastikan file release notes dibuat sebelum tag
dipush, dan versinya sudah sama di `package.json`, `src-tauri/Cargo.toml`, dan `src-tauri/tauri.conf.json`, supaya user bisa langsung melihat perubahan dan download asset terbaru.

Untuk mencoba sebelum rilis, jalankan workflow **Release Desktop Apps** secara manual dari sebuah branch. Hasilnya
installer uji di halaman run tersebut, tanpa menerbitkan apa pun.

## Roadmap Singkat

- Format rekap tambahan sesuai kebutuhan sekolah.
- Sync opsional antar komputer tanpa mengubah prinsip offline-first.

## Lisensi

MIT. Lihat [LICENSE](LICENSE).
