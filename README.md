# Brother Orchestrator

Template ruang kendali untuk tim agent AI. Aplikasi ini kosong sejak awal: kamu yang mengisi agent, proyek, dan tugasnya sendiri.

Brother Orchestrator mencatat siapa mengerjakan apa, hasil mana yang menunggu keputusan kamu, dan menampilkan posisi tiap agent di kantor virtual sederhana. Aplikasi ini **tidak menjalankan AI**. Status tugas kamu gerakkan sendiri, sampai kamu menghubungkannya ke runtime agent milikmu.

## Menjalankan

Butuh Node.js 24 atau lebih baru.

```bash
npm install
npm run dev
```

Buka alamat yang muncul di terminal (biasanya `http://127.0.0.1:5173/`).

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan aplikasi di komputer kamu |
| `npm test` | Menjalankan tes logika |
| `npm run build` | Memeriksa tipe dan membuat versi siap pasang di folder `dist/` |
| `npm run preview` | Melihat hasil `build` |

## Menu

| Menu | Isi |
| --- | --- |
| Ringkasan | Jumlah agent dan tugas per status, hasil yang menunggu keputusan kamu, aktivitas terbaru |
| Agent | Tambah, ubah, dan hapus agent: nama, peran, label sumber AI, warna |
| Tugas | Kelola proyek, buat tugas, gerakkan status, cari dan saring |
| Virtual Office | Papan tim per ruang: peran, status, dan tugas tiap agent |
| Kantor | Denah visual tiga ruang: meja kerja, meja review, ruang istirahat |
| Aktivitas | 50 perubahan terakhir |
| Panduan | Langkah setup, ekspor dan impor data, hapus semua data |
| Pengaturan | Batas agent (8, 12, 18, atau 25), tema Terang/Gelap, dan kebijakan saat token hampir habis |

## Alur tugas

```
Antre → Dikerjakan → Butuh review → Selesai
                          ↓
                    Perlu revisi → Antre
```

Posisi agent di kantor mengikuti tugasnya:

- **Meja kerja**: punya tugas yang antre atau sedang dikerjakan.
- **Meja review**: semua tugas yang tersisa menunggu keputusan atau revisi.
- **Ruang istirahat**: tidak punya tugas terbuka.

## Data kamu

- Data tersimpan di `localStorage` browser dengan kunci `brother-orchestrator:workspace:v1`. Tidak ada yang dikirim ke server.
- Membersihkan data browser atau pindah perangkat akan menghilangkan data. Buat cadangan lewat **Panduan → Ekspor JSON**, lalu pulihkan dengan **Impor JSON**.
- Berkas impor diperiksa dulu. Kalau ada satu entri yang tidak valid, seluruh berkas ditolak dan data kamu tidak diubah.
- Batas awal 12 agent. Di **Pengaturan**, batasnya berupa pilihan tetap: 8, 12, 18, atau 25 agent. Pilihan yang lebih kecil dari jumlah agent terdaftar dinonaktifkan; mengubah batas tidak menghapus data.
- Tema Terang/Gelap dan kebijakan token tersimpan bersama ruang kerja dan ikut dalam ekspor/impor JSON. Cadangan versi lama tanpa pengaturan memakai batas awal 12, tema Terang, dan aturan token awal.
- Aturan token default: saat sisa token 20%, aksi **Stop**. Pilihan aksi lainnya: **Ajukan review** (hentikan lalu minta review) dan **Beri tanda** (lanjut dengan peringatan). Ini baru kebijakan yang disimpan; template belum membaca pemakaian token dan belum menjalankannya.
- Batas proyek (12) dan tugas (200) tetap; ubah di `LIMITS` dalam `src/model.ts` jika diperlukan.

## Keamanan

- Tidak ada formulir API key, dan jangan menambahkannya di sisi browser.
- Kolom "Sumber AI" hanya label, misalnya nama platform dan model. Teks yang bentuknya seperti API key ditolak.
- Jangan menaruh API key, token, atau kata sandi di kolom mana pun, di kode, atau di riwayat git.

## Struktur

```
src/model.ts       Semua aturan: agent, proyek, tugas, alur status, posisi kantor, validasi data
src/App.tsx        Tampilan tiap menu dan penyimpanan ke localStorage
src/office.tsx     Gambar agent di kantor (SVG)
src/styles.css     Warna dan tata letak
tests/model.test.ts  Tes untuk src/model.ts
```

Setiap fungsi di `src/model.ts` menerima keadaan lama dan mengembalikan keadaan baru tanpa mengubah yang lama. Kalau masukannya tidak valid, fungsi mengembalikan keadaan yang sama persis. Tampilan memakai aturan itu untuk tahu apakah sebuah perubahan tersimpan.

## Menyesuaikan

- **Warna**: ubah variabel di bagian `:root` dalam `src/styles.css`. Warna agent ada di blok `[data-color=...]`.
- **Nama dan teks**: label status, tombol, dan ruang kantor ada di `src/model.ts`. Teks halaman ada di `src/App.tsx`.
- **Aturan**: ubah `src/model.ts`, lalu sesuaikan tesnya dan jalankan `npm test`.

## Menghubungkan runtime agent kamu

Template ini belum terhubung ke runtime apa pun. Bagian yang perlu kamu bangun sendiri:

1. **Layanan di sisi server** yang memegang API key dan menjalankan agent. API key tidak boleh sampai ke browser.
2. **Penyimpanan**: ganti baca dan tulis `localStorage` di `src/App.tsx` (`readStored` dan efek penyimpanan di komponen `App`) dengan panggilan ke layanan kamu.
3. **Perubahan status**: saat runtime melaporkan agent mulai atau selesai bekerja, panggil `moveTask` dengan aksi `start` atau `submit`. Aksi `approve` dan `reject` sebaiknya tetap dilakukan manusia.
4. **Validasi**: lewatkan data dari luar melalui `parseWorkspace` sebelum dipakai.
5. **Kebijakan token**: baca `settings.tokenGuard` (`remainingPercent` 10/20/25 dan `action` `stop`/`review`/`warn`). Runtime kamu yang harus mengukur pemakaian token dan menjalankan aksinya; aplikasi ini hanya menyimpan pilihannya.

## Batasan

- Tidak menjalankan AI dan tidak terhubung ke layanan mana pun.
- Satu pengguna, satu browser. Tidak ada login atau sinkronisasi antar perangkat.
- Tombol Setujui hanya mengubah status di aplikasi ini.
- Kebijakan token di Pengaturan belum menghentikan agent sungguhan karena belum ada runtime atau pembacaan pemakaian token.
