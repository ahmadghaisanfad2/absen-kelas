# Absen Kelas v0.2.0

Pembaruan besar: penyimpanan baru yang lebih aman, lembar absensi yang lebih cepat diisi, dan tampilan
yang dirapikan di semua halaman.

## Data lebih aman

- Data sekarang disimpan sebagai file di komputer, bukan di penyimpanan browser yang bisa penuh setelah
  beberapa hari dipakai banyak kelas. Data dari versi lama pindah otomatis saat aplikasi pertama dibuka.
- Setiap perubahan langsung tersimpan. Statusnya terlihat di kiri bawah.
- Cadangan otomatis dibuat setiap hari dan sebelum tindakan besar seperti menghapus atau memulihkan data.
- Kalau file data rusak, misalnya karena listrik padam, aplikasi menawarkan pemulihan dan tidak menimpa file lama.
- Hadir Semua, import, dan penghapusan bisa dibatalkan dengan **Urungkan**.

## Input absensi lebih cepat

- Isi langsung dari keyboard: `H`, `I`, `S`, `A`, `T`, `L`, lalu pindah dengan tombol panah.
  `Shift` + huruf mengisi semua jam siswa itu.
- **Hadir Semua** hanya mengisi jam yang masih kosong. Sakit, izin, dan alpa yang sudah dicatat tidak tertimpa.
- Jam yang belum diisi tampil kosong, tidak lagi terlihat seperti Alpa.
- Pola jam terpilih otomatis sesuai hari, misalnya pola Jumat.

## Fitur baru

- Rekap per periode (misalnya satu semester) dan persentase kehadiran.
- Pratinjau sebelum export, dan beberapa kelas sekaligus dalam satu file Excel.
- Pencarian siswa di semua kelas dan pindah kelas banyak siswa sekaligus.
- Pratinjau hasil import Excel, lengkap dengan alasan kalau ada baris yang dilewati.
- Dashboard menampilkan kelas yang belum lengkap dan siswa yang tidak hadir hari ini.

## Perbaikan

- Tanggal mengikuti jam komputer. Sebelumnya, sebelum pukul 07.00 WIB aplikasi masih memakai tanggal kemarin (#1).
- Mengosongkan tanggal tidak lagi membuat layar putih (#1).
- Spasi di kolom catatan tidak lagi hilang (#2).
- Export tidak lagi gagal kalau ada nama jam atau nama kelas yang mirip.

## Sebelum memperbarui

Simpan backup dulu dari **Pengaturan** di versi lama, untuk berjaga-jaga.

## Download

- Windows: file `.exe` atau `.msi`. Kalau SmartScreen muncul, klik **More info** lalu **Run anyway**.
- macOS: file `.dmg`. Aplikasi belum dinotarisasi Apple, jadi ikuti
  [panduan install macOS](https://github.com/ahmadghaisanfad2/absen-kelas/blob/main/docs/install-macos.md).
