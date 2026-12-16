# Changelog

Seluruh perubahan penting pada proyek **Mobile Legends Broadcast Overlay** dicatat dalam file ini.

Format mengacu pada [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/).

---

## [2026-12-16] - Kalibrasi OCR Multi-Rasio, Tukar Tim Post-Match, Edit Skor Jadwal & Auto-Standby

### Ditambahkan
- **Edit Skor Inline di Halaman Jadwal Match:**
  - Endpoint baru `PATCH /studio/matches/{match}/score` (`UpdateStudioMatchScoreRequest` & `StudioMatchController::updateScore`) untuk mengedit skor seri (`0–4`) langsung dari daftar **Jadwal Match**.
  - Otomatis memperbarui status match (`finished` saat seri selesai atau kembali ke `scheduled`/`live` jika skor diturunkan), memajukan pemenang ke babak berikutnya pada bagan turnamen, dan menaikkan `state_version` agar overlay OBS ikut ter-update.
  - Mode edit skor inline di `MatchesSection` (klik tombol **Edit Skor** atau klik angka skor langsung, mendukung `Enter` simpan dan `Esc` batal).
- **Fitur Tukar Tim (Blue ↔ Red) pada Statistik Post-Match Game:**
  - Tombol **⇄ Tukar Tim (Blue ↔ Red)** yang menonjol di bar ringkasan atas `ScreenshotStatsModal` lengkap dengan indikator status tukar, serta tombol 1-klik **⇄ Tukar Tim** pada setiap baris game tersimpan di tab **Victory**.

### Diperbaiki & Ditingkatkan
- **Akurasi OCR Multi-Rasio Layar (`matchIdOcr.js`):**
  - Deteksi otomatis 8 ikon kolom header (`⚔ 💀 ✊ $`) di bar Biru/Merah sehingga koordinat kolom `K/D/A`, `Gold`, `Medal`, `IGN`, dan `Level` terkalibrasi otomatis pada rasio layar `16:9`, `19.5:9`, `20:9`, `21:9`, maupun tablet/emulator.
  - Penghapusan tag clan/guild berwarna emas/kuning dan ikon gender (`♂/♀`) kini dilakukan pada resolusi asli `1x` piksel sebelum upscale agar tag yang menempel rapat tanpa spasi tetap bersih terhapus tanpa mengganggu IGN putih.
  - Deteksi MVP otomatis dari kepadatan piksel pita merah medali MVP (termasuk MVP yang tidak berada di baris pertama), pembacaan rating & level per sel, pemulihan digit level yang terpotong latar portrait, dan validasi silang total kill tim terhadap jumlah kill 5 pemain.
- **Sinkronisasi Pemenang & Skor Series saat Edit/Tukar Tim Post-Match:**
  - `MatchResultController::store()` kini otomatis menyesuaikan `blue_series_score`, `red_series_score`, status series, serta `winner` saat pemenang pada game yang sudah tersimpan ditukar (`blue` ↔ `red`).
- **Auto-Scene Standby saat Aktivasi Live dari Jadwal:**
  - Mengaktifkan match dari halaman **Jadwal Match** (`StudioMatchController::activate`) otomatis mengatur `active_scene` ke `standby` sehingga Live Control Panel dan overlay OBS langsung menampilkan scene **Jadwal / Standby**.

---

## [2026-12-16] - Bagan Turnamen di Standby, OCR Statistik Screenshot & Statistik Pemain Event (`6930cd0`)

### Ditambahkan
- **Bagan Turnamen (Single-Elimination Bracket):**
  - Generator bagan turnamen otomatis dari daftar tim terdaftar (mendukung urutan pendaftaran maupun acak, format per babak `BO1`/`BO3`/`BO5`/`BO7`, slot `BYE`, serta pemenang yang otomatis maju ke babak berikutnya saat series selesai).
  - Kolom `bracket_round` dan `bracket_position` pada tabel `overlay_matches`.
  - Komponen `BracketOverlayCanvas` dan `TournamentBracketView` (mode penuh & compact).
- **Integrasi Bagan ke Panel Kiri Standby & Pengaturan Looping:**
  - Memindahkan tampilan Bagan Turnamen ke sisi kiri scene **Jadwal / Standby** bersama kartu **Pertandingan Akan Datang**, sementara sisi kanan tetap menampilkan jadwal & hasil sementara event (dengan marquee loop otomatis untuk >4 match).
  - Pengaturan mode panel kiri Standby (**Loop Keduanya**, **Bagan Turnamen**, **Pertandingan**) serta durasi interval loop (`3–120` detik dengan preset cepat `5d`, `10d`, `15d`, `20d`, `30d`) di Live Control Panel, tersinkronisasi antar Preview, OBS, dan Extend Screen.
- **OCR Statistik Game dari Screenshot MLBB:**
  - Pembacaan otomatis screenshot layar akhir MLBB menggunakan `tesseract.js` dengan deteksi otomatis bar header Blue/Red, penyesuaian rasio layar HP (`16:9`, `19.5:9`, `20:9`, `21:9`), dan isolasi baris bebas ikon item.
  - Mengekstrak **pemenang (`VICTORY`/`DEFEAT`)**, **durasi pertandingan**, **skor kill Blue & Red**, **Battle ID**, serta **5v5 statistik pemain** (IGN, Level, `K/D/A`, Gold, Rating, `MVP`, `TF%`, `DMG%`) maupun **Match ID 24-karakter** jika screenshot berisi link `getMatchUrl`.
  - Pembersihan otomatis **tag clan/guild/squad** berwarna emas/kuning (serta ikon gender) dari IGN pemain tanpa memotong IGN multi-kata.
  - Modal review & edit (`ScreenshotStatsModal`) dengan preview screenshot yang bisa di-zoom, tombol **Tukar Sisi Blue ↔ Red**, dan **Hitung Ulang Kill & TF%**, tersedia di tab **In-Game HUD** maupun tiap baris game di tab **Victory** (upload file atau paste `Ctrl+V`).
- **Statistik Pemain Event, Auto-Sync Nama Pemain & Reset Statistik:**
  - Agregasi **Statistik Pemain Event** di menu **Statistik Event** (Game, Win/WR, `K/D/A`, `KDA`, Avg Gold, Rating, `TF%`, `DMG%`, jumlah `MVP`, dan daftar hero yang dipakai) lengkap dengan pencarian dan sortir.
  - Penambahan kolom `KDA` pada tab **Statistik Hero** dan sinkronisasi otomatis hero pick dari `post_match_data`.
  - Nama pemain pada `MatchGame`, `OverlayMatch`, dan data `Team` otomatis diperbarui dari hasil statistik yang disimpan.
  - Tombol **Reset Statistik** (`DELETE /studio/events/{event}/stats`) untuk menghapus statistik pemain, statistik hero, dan riwayat game event aktif tanpa menghapus tim atau jadwal match.
- **Import Jadwal Match & Reset Massal:**
  - Fitur import jadwal pertandingan via Excel/CSV beserta download template `.xlsx`.
  - Export tim terdaftar event aktif ke dalam template Excel tim.
  - Tombol **Reset Jadwal** dan **Reset Tim** per event.

### Diubah
- **Audio Transisi Scene:** Menambahkan efek fade-in & fade-out halus pada BGM dan SFX antar scene di `draftSfx.js`.
- **Auto Skor Series Post-Match:** Penyimpanan hasil MLBB otomatis memperbarui `blue_series_score` / `red_series_score` dan status `finished` saat series selesai.
- **Penyempurnaan Overlay:** Menyembunyikan kotak coach di Draft Overlay saat masih placeholder `[COACH ...]`, menghilangkan monogram fallback di `TeamCrestBadge` bila tim tanpa logo, serta mengurutkan daftar match secara ascending.

---

## [2026-12-15] - Scene Standby, Manajer Audio, Capture Card & Mode Extend Screen (`4a7f104`)

### Ditambahkan
- **Scene Jadwal / Standby** untuk menampilkan informasi pertandingan aktif dan jadwal event di OBS sebelum Draft Pick dimulai.
- **Audio & Backsound Manager** untuk mengunggah dan mengelola BGM/SFX custom per scene serta kontrol volume BGM langsung dari Live Control Panel.
- **Capture Card Video & Audio Layer** (`VideoCaptureLayer`) pada In-Game HUD dan mode Extend Screen.
- **Mode Extend Layar ke-2 (`?extend=1`)** dengan kontrol fullscreen (`F`) dan pemilihan perangkat capture card.

---

## [2026-12-12] - Layout Draft 10 Kolom, Transisi Zoom & Perbaikan Voice Hero (`0362a12`)

### Ditambahkan
- **Layout Draft / Analysis 10 Kolom (Bottom Dock)** dengan transisi morph zoom mulus antara scene Draft Pick dan Draft Analysis.
- Penataan logo event di tengah header overlay.

### Diperbaiki
- Perbaikan pemutaran voice line hero saat pick/ban di overlay Draft.

---

## [2026-12-11] - Statistik Post-Match MLBB, Import Tim Excel & Efek Broadcast (`59b8453`)

### Ditambahkan
- Integrasi pengambilan hasil post-match MLBB per game melalui Match ID / `getMatchUrl` untuk ditampilkan pada overlay **Victory** (tampilan 10 kartu hero beserta Level, Gold, K/D/A, DMG%, TF%, dan MVP).
- Fitur **Import Tim via Excel/CSV** lengkap dengan template `.xlsx`.
- Efek visual broadcast (ambient aura, sheen, stinger curtain transisi antar scene).

---

## [2026-12-11] - Dokumentasi & Rilis Awal (`34ac7c6`, `fa3cf76`)

### Ditambahkan
- Dokumentasi instalasi dan panduan penggunaan lengkap di `README.md`.
- Rilis awal aplikasi **Mobile Legends Broadcast Overlay** berbasis Laravel 13, Inertia.js (React 19), Tailwind CSS v4, dan Three.js:
  - Master Auto-Scene Overlay (`/overlay`) dan scene terpisah (`draft`, `analysis`, `ingame`, `victory`).
  - Operator Studio Panel (Event, Tim & Roster, Jadwal Match, Live Control Panel, dan Statistik Hero Event).
  - Command Artisan sinkronisasi hero, artwork `500x500`, meta stats, dan voice line MLBB.
