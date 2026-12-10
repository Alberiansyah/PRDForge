# PRDForge

**Generator PRD (Product Requirements Document) berbasis AI** — ubah ide produk satu paragraf menjadi PRD lengkap 15 section yang siap dieksekusi tim engineering, lengkap dengan klarifikasi interaktif, revisi iteratif, dan kontrol kualitas otomatis.

> Masalah yang diselesaikan: menulis PRD yang tajam butuh jam. Prompt langsung ke chatbot sering menghasilkan dokumen generik yang melompat-lompat strukturnya. PRDForge mengunci struktur, menanyakan keputusan penting **sebelum** dan **sesudah** generate, dan memvalidasi hasilnya secara otomatis.

---

## Fitur

### 🧭 Klarifikasi pra-generate
Sebelum PRD pertama ditulis, AI mengajukan **5 pertanyaan yang benar-benar mengubah arah/scope produk** — bukan trivia:
- Tiga tipe pertanyaan: **choice** (pilih satu), **multi** (pilih beberapa), **text** (isian bebas)
- Setiap opsi dinilai oleh AI; pilihan paling aman ditandai **★ rekomendasi** dan sudah ter-pra-pilih
- Tidak cocok dengan pilihan? Ada opsi **"✎ Lainnya — tulis sendiri"**
- Pertanyaan yang dibiarkan kosong otomatis menjadi `[asumsi]` bertanda di PRD

### 📄 Generate PRD 15 section
Streaming real-time (SSE) dengan struktur terkunci: Ringkasan Eksekutif → Masalah & Peluang → Tujuan & Metrik → Target Pengguna → Scope In/Out → Fitur → User Stories → Struktur Data → Arsitektur & Tech Stack → Halaman & Alur UI → API → Risiko → Milestone → Pertanyaan Terbuka.

- **Auto-continue**: gateway LLM yang memotong output panjang ditangani otomatis — dokumen diteruskan sampai section 15 utuh
- **Validasi otomatis** setiap versi: kelengkapan 15 section, acceptance criteria terukur, kebocoran konteks proyek referensi (untuk clone), dsb.
- **Tab 🧠 Thinking**: alasan/reasoning model ditampilkan live saat streaming

### 🔁 Pertanyaan Terbuka → revisi konvergen
Section 15 PRD berisi keputusan yang belum bisa diasumsikan. PRDForge menjadikannya alur kerja:
1. Kartu **"Pertanyaan Terbuka dari PRD vN"** muncul di sidebar
2. AI mengubah tiap pertanyaan menjadi pilihan beropsi (dengan ★ rekomendasi) — pola UI sama dengan klarifikasi awal
3. User menjawab → AI **merevisi seluruh PRD**, menerapkan jawaban ke semua section terdampak
4. Section 15 menyusut hingga berubah menjadi **"Asumsi & Keputusan"** — semua keputusan terkunci

### 🌳 Manajemen versi
- Setiap generate/revisi/translate/restore menghasilkan versi baru (`v1, v2, …`) dengan metadata: trigger, model, token, jumlah karakter
- **Diff** antar versi berdampingan, **restore** versi lama sebagai versi baru (tidak ada yang hilang)
- Autosave 5 detik + simpan versi manual
- Tandai **Final** untuk mengunci PRD dari edit

### 🧬 Clone proyek
Punya PRD bagus untuk produk sejenis? Pilih proyek sumber, tentukan pola yang diwarisi (struktur section, tech stack, pola API, gaya acceptance criteria) — konten spesifik diadaptasi penuh untuk ide baru. Validasi khusus mencegah kebocoran konteks dari proyek sumber.

### 🌐 Translate ID ↔ EN
Terjemahan menjaga struktur 15 section, jumlah acceptance criteria, dan format (tabel, checklist, code block). Istilah teknis tidak diterjemahkan.

### 🎨 DESIGN.md + Agent Prompt (untuk agentic coding AI)
Setelah PRD matang, PRDForge meneruskan hasilnya ke tahap eksekusi:
- **Generate DESIGN.md** — LLM menyusun design system ringkas per proyek (tokens CSS, tipografi, komponen, states, dan **aturan anti-AI-slop**: tanpa gradient dekoratif, tanpa grid kartu identik, tanpa emoji-as-ikon, copy domain-spesifik, usable di 390px). Tersimpan per proyek di database.
- **Agent Prompt** — satu prompt siap-copy yang menggabungkan aturan anti-slop + DESIGN.md + PRD penuh, dengan instruksi **frontend-first** (UI lengkap dengan mock data dulu, backend menyusul). Tinggal tempel ke Claude Code / Cursor / agent coding lain — pola yang sama dipakai ngodingpakeai.com & desainpakeai.com.
- Tersedia tombol copy, download `.txt`, dan preview panjang karakter.

### 🗂 Lainnya
- Dashboard proyek: pencarian, filter status, hapus dengan konfirmasi dua langkah
- Export markdown: polos atau **siap-commit** (`PRD.md` + frontmatter metadata)
- Settings: kredensial LLM **terenkripsi** di database, override master prompt, test koneksi, **dropdown model dari gateway** (ambil live `/v1/models`, cache 5 menit) dan kontrol **Reasoning Effort** (Default/Low/Medium/High — dikirim sebagai `reasoning_effort`)
- Regenerasi satu section dengan instruksi khusus tanpa menyentuh section lain

---

## Memulai

**Prasyarat:** Node.js 18+, npm.

```bash
# 1. install dependensi
npm install

# 2. jalankan — setup otomatis berjalan sebelum server naik:
npm run dev
```

`npm run dev` otomatis menjalankan `scripts/setup.mjs` (idempoten, aman diulang):
- membuat `.env.local` dari `.env.example` kalau belum ada — `ENCRYPTION_KEY` digenerate acak, password login default `admin` (ubah di `.env.local`);
- memverifikasi native module `better-sqlite3` dan menjalankan `npm rebuild better-sqlite3` kalau gagal dimuat;
- menerapkan skema database via `npx drizzle-kit push` (SQLite di `data/forge.db`) — inilah yang mencegah error `no such table: projects` / `Unexpected end of JSON input` saat dashboard pertama dibuka.

Buka **http://localhost:3000** → login dengan `APP_PASSWORD` → buat proyek pertama dari ide produkmu.

### Konfigurasi manual (opsional)

```bash
# buat .env.local sendiri:
cp .env.example .env.local   # lalu isi ENCRYPTION_KEY (hex 64) & APP_PASSWORD

# buat skema database manual:
npx drizzle-kit push

# verifikasi native module:
node -e "new (require('better-sqlite3'))(':memory:').exec('select 1'); console.log('ok')"
```

> Tidak punya gateway LLM lokal? Endpoint apa pun yang kompatibel OpenAI (`/chat/completions`) bisa dipakai — OpenRouter, Together, vLLM, Ollama (dengan adapter OpenAI), dll. Konfigurasi via `.env.local` atau halaman Settings di dalam app.

**Catatan model:** PRDForge dirancang untuk *reasoning model* (yang mengirim `reasoning_content`). Model tanpa reasoning tetap bekerja — tab Thinking hanya tidak muncul.

### Settings di dalam app

| Field | Fungsi |
|---|---|
| Base URL + API Key | Koneksi gateway OpenAI-compatible; key disimpan terenkripsi AES-256-GCM |
| Model default | Input teks dengan **autocomplete dari gateway** (`GET /v1/models`, cache 5 menit) — tombol ↻ memuat ulang |
| Reasoning Effort | Default / Low / Medium / High — dikirim sebagai `reasoning_effort` ke semua panggilan LLM; kosong (Default) = parameter tidak dikirim |
| Bahasa output default | Pilihan awal form proyek baru |
| Master Prompt override | Ganti template master prompt bila perlu |

---

## Arsitektur

```
src/
├── app/
│   ├── page.tsx                      # dashboard proyek
│   ├── login/                        # halaman login
│   ├── projects/new | clone | [slug] # form ide, clone, workspace
│   ├── settings/                     # kredensial, model list, effort & override prompt
│   └── api/
│       ├── llm-models/               # daftar model gateway (cache 5 menit)
│       ├── settings/                 # GET/PUT settings + POST test koneksi
│       └── projects/[slug]/
│           ├── generate/             # SSE streaming + auto-continue
│           ├── clarify → clarifications/ # generate & simpan jawaban klarifikasi
│           ├── open-questions/options/   # opsionalisasi pertanyaan section 15
│           ├── revise/               # revisi PRD dari jawaban pertanyaan terbuka
│           ├── design/               # generate & ambil DESIGN.md per proyek
│           ├── agent-prompt/         # komposisi prompt agent (anti-slop + DESIGN + PRD)
│           ├── translate/  sections/regenerate/  prd/  versions/  export/
│           └── route.ts              # CRUD proyek (GET/PATCH/DELETE)
├── lib/
│   ├── prompts.ts                    # master prompt, revise, translate, design, agent prompt.
│   ├── generator.ts                  # saveVersion + validasi per versi
│   ├── validate.ts                   # 8+ pemeriksaan kualitas PRD
│   ├── llm.ts                        # koneksi LLM + retry reasoning-budget
│   ├── normalize.ts                  # normalisasi opsi (tepat 1 ★ per choice)
│   ├── db/schema.ts                  # Drizzle: projects (+design_md), prd_versions,
│   │                                 # clarifications, validation_results, settings
│   │                                 # (+reasoning_effort)
│   └── crypto.ts                     # enkripsi kredensial
└── middleware.ts                     # proteksi session cookie
```

**Keputusan desain penting:**
- **SQLite lokal via better-sqlite3** — nol konfigurasi, cocok untuk tool pribadi/tim kecil. Semua mutasi versi bersifat *additive*: restore tidak pernah menghapus histori.
- **SSE, bukan WebSocket** — streaming satu arah cukup, kompatibel dengan semua host Node.
- **Struktur dikunci di prompt, diverifikasi di kode** — master prompt menuntut 15 heading persis; `validate.ts` menolak dokumen yang melenceng. Prompt dan validator saling mengunci.
- **Reasoning budget guard** — model reasoning bisa menghabiskan seluruh token budget untuk *thinking*; `llm.ts` mendeteksi `finish_reason: length` dan mencoba ulang otomatis dengan budget 4×.

---

## Validasi kualitas otomatis

Setiap versi PRD melewati pemeriksaan (`src/lib/validate.ts`):

| Check | Apa yang diverifikasi |
|---|---|
| `sections_complete` | 15 heading bernomor 1–15 semua ada |
| `criteria_present` | Acceptance criteria terukur di setiap fitur |
| `assumptions_tagged` | Keputusan tanpa jawaban ditandai `[asumsi]` |
| `source_leakage` | (clone) tidak ada nama/entitas proyek sumber yang terbawa |
| `milestone_order` | Milestone punya urutan dependensi yang masuk akal |
| … | ditampilkan dengan emoji status di panel Validasi |

---

## Stack

[Next.js 14 (App Router)](https://nextjs.org) · TypeScript · Tailwind CSS · [Drizzle ORM](https://orm.drizzle.team) + better-sqlite3 · SSE streaming · LLM OpenAI-compatible

## Changelog arsitektur (Des 2026)

- **DESIGN.md per proyek** — kolom `design_md/design_md_model/design_md_at` di tabel `projects`; endpoint `POST/GET /api/projects/[slug]/design`.
- **Agent Prompt** — `GET /api/projects/[slug]/agent-prompt` (JSON; `?mode=raw` → download `.txt`); komposisi murni tanpa LLM.
- **Reasoning Effort global** — kolom `reasoning_effort` di tabel `settings`; dikirim sebagai `reasoning_effort` ke semua panggilan LLM (generate, revise, translate, regenerate section, klarifikasi, DESIGN.md, test koneksi) termasuk auto-continue. Kosong = parameter tidak dikirim.
- **max_tokens streaming 179200** (generate/revise/translate; 175k dalam kelipatan biner 175 × 1024, bukan 175000 desimal) — meminimalkan auto-continue yang memicu thinking ulang. Bisa diubah di Settings ("Max token respons", clamp 1024–200000).
- **Model list dari gateway** — `GET /api/llm-models` memproyeksikan `GET {baseUrl}/models` (cache 5 menit) untuk autocomplete model di Settings.

## Lisensi

MIT
