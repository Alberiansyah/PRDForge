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

### 🗂 Lainnya
- Dashboard proyek: pencarian, filter status, hapus dengan konfirmasi dua langkah
- Export markdown: polos atau **siap-commit** (`PRD.md` + frontmatter metadata)
- Settings: kredensial LLM **terenkripsi** di database, override master prompt, test koneksi
- Regenerasi satu section dengan instruksi khusus tanpa menyentuh section lain

---

## Memulai

**Prasyarat:** Node.js 18+, npm.

```bash
# 1. install dependensi
npm install

# 2. siapkan environment
#    buat file .env.local:
#    APP_PASSWORD=password-anda
#    LLM_BASE_URL=http://localhost:20128/v1   (endpoint OpenAI-compatible)
#    LLM_API_KEY=sk_...
#    LLM_MODEL=nama-model

# 3. buat skema database (SQLite di data/forge.db)
npx drizzle-kit push

# 4. jalankan
npm run dev
```

Buka **http://localhost:3000** → login dengan `APP_PASSWORD` → buat proyek pertama dari ide produkmu.

> Tidak punya gateway LLM lokal? Endpoint apa pun yang kompatibel OpenAI (`/chat/completions`) bisa dipakai — OpenRouter, Together, vLLM, Ollama (dengan adapter OpenAI), dll. Konfigurasi via `.env.local` atau halaman Settings di dalam app.

**Catatan model:** PRDForge dirancang untuk *reasoning model* (yang mengirim `reasoning_content`). Model tanpa reasoning tetap bekerja — tab Thinking hanya tidak muncul.

---

## Arsitektur

```
src/
├── app/
│   ├── page.tsx                      # dashboard proyek
│   ├── login/                        # halaman login
│   ├── projects/new | clone | [slug] # form ide, clone, workspace
│   ├── settings/                     # kredensial & override prompt
│   └── api/projects/[slug]/
│       ├── generate/                 # SSE streaming + auto-continue
│       ├── clarify → clarifications/ # generate & simpan jawaban klarifikasi
│       ├── open-questions/options/   # opsionalisasi pertanyaan section 15
│       ├── revise/                   # revisi PRD dari jawaban pertanyaan terbuka
│       ├── translate/  sections/regenerate/  prd/  versions/  export/
│       └── route.ts                  # CRUD proyek (GET/PATCH/DELETE)
├── lib/
│   ├── prompts.ts                    # master prompt, revise, translate, dll.
│   ├── generator.ts                  # saveVersion + validasi per versi
│   ├── validate.ts                   # 8+ pemeriksaan kualitas PRD
│   ├── llm.ts                        # koneksi LLM + retry reasoning-budget
│   ├── normalize.ts                  # normalisasi opsi (tepat 1 ★ per choice)
│   ├── db/schema.ts                  # Drizzle: projects, prd_versions,
│   │                                 # clarifications, validation_results, settings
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

## Lisensi

MIT
