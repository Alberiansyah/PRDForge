# PRD — HTML/CSS Prototyping Per Halaman & Pengayaan Readiness PRD (PRDForge)

> **Jenis Dokumen**: Feature / Module Addition PRD (11 Section) untuk repositori **PRDForge**
> **Kontrak Mekanis**: Ikuti `AGENTS.md` — bila ada pertentangan antara PRD ini dan `AGENTS.md`, `AGENTS.md` yang menang.
> **Status**: Ready for Agent Execution

---

## 1. Ringkasan Fitur & Nilai Tambah

PRDForge saat ini sudah kuat dalam menyusun dokumen PRD terstruktur (15/11/9 section), `DESIGN.md` anti-AI-slop, `tasks.md`, dan Repo Recon. Namun, dibandingkan alur kerja modern *spec-to-build* (referensi `bikinpakeai.com` / `ngodingpakeai.com`), masih ada dua celah utama sebelum sebuah PRD siap dieksekusi oleh coding agent (seperti OpenCode + omo slim):

1. **Belum ada tahap HTML/CSS Prototyping cepat per halaman**: pengguna harus langsung lompat dari teks PRD ke implementasi codebase penuh, padahal iterasi visual menggunakan HTML/CSS mandiri jauh lebih cepat, hemat token, dan meminimalkan salah tafsir layout.
2. **Belum ada sub-bagian kesiapan produksi wajib di PRD**: spesifikasi **Environment Variables**, **Deployment & CI/CD Topology**, dan **Seed Data & Demo Account** belum diwajibkan di master prompt maupun diperiksa oleh validator.

Fitur ini menambahkan:
- **Modul HTML/CSS Prototyping Per Halaman** (ekstraksi daftar halaman otomatis dari PRD, generate HTML/CSS mandiri berbasis token `DESIGN.md`, preview sandboxed iframe mobile `390px` / desktop `1440px`, iterasi ulang per halaman, dan ekspor file `.html` / copy kode).
- **Pengayaan Master Prompt & Validator PRD** untuk mewajibkan sub-bagian **Environment Variables**, **Deployment & CI/CD Topology**, dan **Seed Data & Demo Account** agar PRD yang dihasilkan langsung siap produksi sejak hari pertama.

---

## 2. Konteks Sistem Saat Ini & Dampak Modul

### File & Modul Existing yang Berinteraksi
| Path | Peran Saat Ini | Dampak Perubahan |
| :--- | :--- | :--- |
| `src/lib/db/schema.ts` | Skema Drizzle SQLite (`projects`, `clarifications`, `prd_versions`, `validation_results`, `settings`) | Tambah tabel baru `page_prototypes` (FK ke `projects.id`, `onDelete: "cascade"`) |
| `src/lib/prompts.ts` | Master prompt `new`/`feature`/`change`, `designPrompt`, `agentPrompt` | Tambah kewajiban sub-bagian **Env Vars**, **Deployment & CI/CD**, **Seed Data & Demo Account** di `masterPrompt` & `featurePromptFor`; tambah `prototypePrompt()` & `extractPagesPrompt()` (atau ekstraksi deterministik + fallback LLM) |
| `src/lib/validate.ts` | `validatePrd`, `validateFeaturePrd`, `validateChangePrd`, `validateDesignMd`, `computePrdMetrics` | Tambah `CheckKey` baru (`env_vars_present`, `deployment_topology_present`, `seed_data_present`) dan perbarui bobot/info `computePrdMetrics` |
| `src/lib/sse.ts` | Shared helper `pumpStream`, `formatChecks` | Digunakan ulang bila generate HTML prototype menggunakan SSE; **wajib** memakai `formatChecks()` agar API validasi selalu mengembalikan key `check_key` |
| `src/app/api/projects/[slug]/prototypes/**` | *(Baru)* Route Handler CRUD + Generate/Regen/Download HTML prototype | Endpoint REST baru mengikuti pola `src/app/api/projects/[slug]/design/route.ts` |
| `src/app/projects/[slug]/page.tsx` | Workspace utama proyek (PRD, Validasi, DESIGN.md, Recon, Export) | Tambah tab/panel **Prototype** dengan daftar halaman, tombol Generate/Regen, toggle viewport `390px`/`1440px`, sandboxed iframe preview, edit instruksi iterasi, copy/download `.html` |
| `src/components/PrototypePreview.tsx` | *(Baru)* Komponen sandboxed iframe viewer + code view | Render HTML/CSS prototype dengan `sandbox=""` (tanpa `allow-same-origin` dan tanpa `allow-scripts` secara default) |

### Titik Integrasi
- **LLM Client**: gunakan helper existing `getLlmConfig()` dan `llmComplete()` / `fetch` streaming dari `src/lib/llm.ts`.
- **Auth Gate**: seluruh route `/api/projects/[slug]/prototypes/**` otomatis terlindungi oleh `src/middleware.ts` (cookie `forge_session`).
- **Database**: gunakan instance `db` di `src/lib/db/index.ts`. **Jangan** hapus `data/forge.db`; buat tabel baru secara idempoten (migrasi non-destruktif `CREATE TABLE IF NOT EXISTS` / `drizzle-kit push`).

---

## 3. Tujuan & Metrik Sukses

| Metrik | Baseline Saat Ini | Target Pasca-Rilis | Timeframe |
| :--- | :--- | :--- | :--- |
| PRD `new` yang memiliki sub-bagian Env Vars, Deployment/CI-CD, & Seed Data | 0% (tidak diwajibkan) | ≥ 90% lulus 3 check baru pada generate pertama | Langsung pasca-rilis |
| Waktu dari PRD selesai → preview visual halaman pertama | Harus implementasi codebase manual | ≤ 45 detik per halaman (1 klik Generate) | Langsung pasca-rilis |
| Jumlah eksekusi JS tidak aman / XSS dari preview prototype HTML | N/A | 0 (seluruh preview pakai `<iframe sandbox>` tanpa `allow-same-origin` / `allow-scripts`) | Berkelanjutan |
| Backward compatibility PRD lama & API existing | 100% | 100% (tidak ada regresi `saveVersion()`, `formatChecks()`, `recon.ts`, `crypto.ts`) | Saat verifikasi akhir |

---

## 4. Ruang Lingkup & Non-Goals

### In-Scope
- **P0 (Wajib untuk Rilis)**:
  - Penambahan sub-bagian wajib di `masterPrompt` (`new`) dan `featurePromptFor` (`feature`): **Environment Variables**, **Deployment & CI/CD Topology**, dan **Seed Data & Demo Account**.
  - Penambahan 3 validator baru di `src/lib/validate.ts` (`env_vars_present`, `deployment_topology_present`, `seed_data_present`) dengan output `check_key` via `formatChecks()`.
  - Skema tabel baru `page_prototypes` di `src/lib/db/schema.ts`.
  - API endpoint untuk ekstraksi daftar halaman dari PRD aktif, generate HTML/CSS prototype per halaman, iterasi/revisi prototype dengan catatan user, simpan edit manual, dan download file `.html` (atau ZIP/gabungan single HTML opsional).
  - UI Tab **Prototype** di `src/app/projects/[slug]/page.tsx` lengkap dengan preview sandboxed iframe (`390px` Mobile vs `1440px` Desktop), panel instruksi iterasi, toggle Preview/Kode, dan tombol Copy/Download.
- **P1 (Nilai Tambah Setelah P0 Stabil)**:
  - Tombol **"Generate Semua Halaman"** (eksekusi sekuensial per halaman dengan indikator progres & kemampuan batal).
  - Opsi menyertakan referensi daftar prototype yang tersedia ke `agentPrompt` (hanya referensi nama file/catatan, **bukan** memecah `agentPrompt` menjadi prompt per tahap).

### Non-Goals (Scope Out — Dilarang Dikerjakan)
- **TIDAK membuat prompt bertahap / per fase** (*Phase 1 FE, Phase 2 BE, Phase 3 Audit*, dll.) di `agent-prompt` — user menggunakan OpenCode dengan `omo slim` yang sudah mendelegasikan tugas multitask ke agent.
- **TIDAK** membangun visual drag-and-drop canvas editor (seperti Figma/Webflow).
- **TIDAK** membuat hosting publik / shareable link publik (`bikinpakeai.com/s/...`).
- **TIDAK** menambahkan fitur A/B comparison multi-model atau katalog starter template di halaman Proyek Baru.
- **TIDAK** memodifikasi file yang dilarang `AGENTS.md`:
  - `Do NOT Touch`: `scripts/setup.mjs`
  - `Do NOT Touch`: `src/lib/crypto.ts`
  - `Do NOT Touch`: `data/forge.db` (dilarang dihapus atau direset; hanya migrasi aditif tabel baru)

---

## 5. Wajib Tidak Berubah (Backward Compatibility)

1. **`saveVersion()` di `src/lib/generator.ts`**: tetap satu-satunya jalur pembuatan versi baru PRD di dalam `db.transaction`.
2. **Kontrak `formatChecks()`**: semua endpoint validasi REST maupun SSE `done` tetap mengembalikan array objek dengan key `check_key` (bukan `key`).
3. **Jumlah & Urutan Section PRD**:
   - Mode `new` tetap **15 section** bernomor `1–15` (kewajiban baru masuk sebagai **sub-bagian** di dalam section 9/10/14, **bukan** menambah section 16+).
   - Mode `feature` tetap **11 section** bernomor `1–11` (kewajiban baru masuk sebagai sub-bagian di section 7/8/11).
   - Mode `change` tetap **9 section** bernomor `1–9` (tidak diperberat dengan kewajiban deployment/seed penuh kecuali relevan).
4. **Kompatibilitas `docComplete()` di `src/lib/sse.ts`**: karena jumlah heading `## N.` tidak berubah, `autoContinueDoc` dan `docComplete` tetap berjalan tanpa perubahan.
5. **Keamanan `MarkdownPreview.tsx` & `recon.ts`**: `securityLevel: "strict"` untuk Mermaid, `esc()` HTML, dan denylist file sensitif di `recon.ts` tidak boleh melemah.
6. **Kompatibilitas PRD Lama**: PRD existing di DB yang belum memiliki sub-bagian baru tetap dapat dibuka dan divalidasi (check baru berstatus `warning`, bukan `fail`, agar tidak merusak proyek lama).
7. **Auth & Session**: `src/lib/session.ts` dan `src/middleware.ts` tetap menggunakan HMAC-SHA256 cookie `forge_session`.

---

## 6. Kebutuhan Fungsional & Acceptance Criteria

### Bagian A — Pengayaan Master Prompt & Validator PRD

**F-01 — Sub-bagian Wajib di Master Prompt (`new` & `feature`) · P0**
Perbarui `src/lib/prompts.ts` agar PRD mencakup 3 sub-bagian kesiapan produksi tanpa mengubah jumlah heading `##`:
- Pada `masterPrompt` (`new`, 15 section):
  - **§10 (Arsitektur & Tech Stack)**: wajib menyertakan sub-bagian **`### Environment Variables`** (tabel: `Variable | Service | Wajib/Opsional | Contoh/Format | Keterangan`, **tanpa** nilai rahasia asli) dan **`### Deployment & CI/CD Topology`** (pemisahan service API/Web/DB, strategi build Dockerfile/platform, DNS/subdomain, serta alur deploy otomatis/CI-CD).
  - **§14 (Milestone & Urutan Pengerjaan)**: wajib menyertakan sub-bagian **`### Seed Data & Demo Account`** (skenario data awal minimum untuk QA/testing + format akun demo non-production bertanda `[asumsi]`).
- Pada `featurePromptFor` (`feature`, 11 section):
  - **§8 (Kontrak API & Integrasi)**: wajib menyebutkan perubahan/penambahan **Environment Variables** (atau tulis *"Tidak ada env var baru"* bila nihil).
  - **§11 (Urutan Implementasi, Verifikasi & Pertanyaan Terbuka)**: wajib menyertakan catatan **Deployment Impact** (migrasi/restart/build) dan **Seed Data / Akun Uji** bila fitur memerlukan data awal.

Acceptance Criteria:
- [ ] `sectionsFor("id", "new").length === 15`, `sectionsFor("id", "feature").length === 11`, `sectionsFor("id", "change").length === 9`.
- [ ] Prompt `masterPrompt("id")` dan `masterPrompt("en")` sama-sama memuat instruksi eksplisit untuk `Environment Variables`, `Deployment & CI/CD Topology`, dan `Seed Data & Demo Account`.
- [ ] Prompt `featurePromptFor("id")` dan `featurePromptFor("en")` memuat instruksi `Environment Variables`, `Deployment`, dan `Seed Data`.

**F-02 — Validator Kesiapan Produksi di `src/lib/validate.ts` · P0**
Tambahkan 3 `CheckKey` baru:
- `env_vars_present`: mendeteksi keberadaan pembahasan environment variables (`environment variable`, `env var`, `.env`, `DATABASE_URL`, atau tabel env vars).
- `deployment_topology_present`: mendeteksi keberadaan strategi deployment & topology (`deployment`, `dockerfile`, `docker`, `ci/cd`, `coolify`, `vercel`, `vps`, `dns`, `subdomain`).
- `seed_data_present`: mendeteksi keberadaan seed data / akun demo (`seed data`, `data seed`, `akun demo`, `demo account`, `data awal`, `fixture`).

Acceptance Criteria:
- [ ] Untuk mode `new`, ketiga check ditambahkan ke hasil `validatePrd()`; status `"pass"` bila terdeteksi, `"warning"` bila belum ada (tidak menggagalkan PRD lama secara fatal).
- [ ] Untuk mode `feature`, `env_vars_present` dan `deployment_topology_present` ditambahkan ke `validateFeaturePrd()` dengan status `"pass"`/`"warning"`.
- [ ] `formatChecks()` tetap mengembalikan setiap item dengan key `check_key`, `status`, dan `detail`.
- [ ] `computePrdMetrics()` tetap mengembalikan `qualityScore` pada rentang `0–100` tanpa NaN.

---

### Bagian B — HTML/CSS Prototyping Cepat Per Halaman

**F-03 — Ekstraksi Daftar Halaman dari PRD Aktif · P0**
Sistem mengekstrak daftar halaman/layar dari section *Halaman & Alur UI* (`new` §11 / `feature` §9 / `change` §1–§6) menjadi daftar terstruktur: `pageKey`, `title`, `route`, `summary`.
- Prioritaskan parser deterministik (heading/tabel/bullet route di section UI).
- Jika hasil deterministik kosong, sediakan opsi fallback LLM yang mengembalikan JSON tervalidasi.
- Pengguna juga dapat menambah halaman kustom secara manual (`title`, `route`, `notes`).

Acceptance Criteria:
- [ ] Endpoint `POST /api/projects/[slug]/prototypes/extract` mengembalikan daftar halaman valid dengan minimal `page_key` unik (slugified) dan `title`.
- [ ] Menjalankan `extract` ulang **tidak menghapus** HTML prototype yang sudah pernah digenerate untuk `page_key` yang sama (perilaku upsert/merge).

**F-04 — Generate & Iterasi HTML/CSS Prototype Per Halaman · P0**
Untuk setiap halaman, pengguna dapat menekan **Generate** atau **Regenerate** dengan instruksi revisi singkat (opsional, mis. *"kurangi padding header, buat tabel lebih padat, tonjolkan CTA utama"*).
- Konteks yang dikirim ke LLM:
  1. Ringkasan produk & platform dari `projects`.
  2. Isi section *Halaman & Alur UI* + fitur relevan dari versi PRD terbaru.
  3. Token warna, tipografi, layout, komponen & aturan Anti-AI-Slop dari `project.designMd` (atau fallback `parentProj.designMd` untuk proyek `feature`/`change` bila ada).
  4. HTML sebelumnya (jika mode iterasi/revisi) + instruksi perubahan user.
- Output wajib berupa **1 dokumen HTML5 self-contained** (inline `<style>` dengan CSS custom properties dari `DESIGN.md`, tanpa dependency eksternal CDN wajib agar tetap tampil baik saat offline; SVG inline sederhana diperbolehkan, **tanpa** `<script>` eksekusi logic berbahaya atau `on*` inline handler).
- Sanitasi sebelum simpan & render: buang markdown code fence pembungkus (` ```html ... ``` `) dan pastikan `<script>` eksternal/inline disaring atau tidak dieksekusi di sandbox.

Acceptance Criteria:
- [ ] Generate 1 halaman berhasil menyimpan record ke tabel `page_prototypes` beserta `htmlContent`, `model`, `promptNote`, `versionNo`, dan `updatedAt`.
- [ ] Iterasi ulang dengan catatan revisi menaikkan `versionNo` untuk halaman tersebut dan memperbarui preview tanpa memengaruhi halaman lain.
- [ ] Bila `PRD` belum ada (`latestVersion` null), endpoint mengembalikan HTTP `400` dengan pesan jelas.
- [ ] Bila `DESIGN.md` belum ada, prototype tetap bisa digenerate dengan fallback token CSS netral yang bersih (tanpa error).

**F-05 — Preview Sandboxed Iframe (Mobile & Desktop) · P0**
UI menampilkan tab/panel **Prototype** di `src/app/projects/[slug]/page.tsx` dengan:
- Sidebar/list halaman (status: `Belum dibuat` / `Tersedia vN`, tombol `+ Tambah Halaman`, tombol `Ekstrak dari PRD`).
- Toolbar preview: toggle viewport **`Mobile 390px`** vs **`Desktop 1440px`**, toggle mode **`Preview`** vs **`Kode HTML`**, tombol **`Copy HTML`**, dan **`Download .html`**.
- Iframe menggunakan **`srcDoc={htmlContent}`** dan atribut keamanan **`sandbox=""`** (tidak memberi `allow-same-origin`, tidak memberi `allow-scripts`, tidak memberi `allow-forms`/`allow-top-navigation`).
- Kotak input instruksi iterasi (*"Contoh: buat sidebar lebih ringkas, tambahkan empty state"*) + tombol **`Generate Prototype`** / **`Iterasi Ulang`**.
- Implementasi 5 UI states lengkap pada panel Prototype: **Empty** (belum ada halaman / belum digenerate), **Loading** (skeleton/indikator proses per halaman), **Error** (pesan gagal LLM + tombol Coba Lagi), **Success** (preview tampil + badge versi/model), dan **Disabled** (tombol dikunci saat request aktif atau PRD belum ada).

Acceptance Criteria:
- [ ] `<iframe sandbox="">` merender HTML/CSS prototype tanpa pernah bisa mengakses cookie, `localStorage`, atau DOM halaman utama PRDForge.
- [ ] Toggle `390px` mengubah lebar frame preview ke `390px` tanpa horizontal overflow pada shell PRDForge.
- [ ] Tombol `Download .html` mengunduh file bernama `prototype-<slug>-<pageKey>.html` dengan `Content-Type: text/html; charset=utf-8`.
- [ ] Seluruh tampilan panel Prototype tetap usable pada viewport mobile `390px` dan desktop `1440px`.

**F-06 — Generate Semua Halaman Sekuensial · P1**
Tombol **"Generate Semua (N)"** yang memproses halaman berstatus `Belum dibuat` secara berurutan (1 per 1), menampilkan progres `i/N`, dan mengizinkan pembatalan di tengah proses tanpa merusak halaman yang sudah selesai.

Acceptance Criteria:
- [ ] Jika 1 halaman gagal (mis. LLM timeout), halaman lain yang belum dicoba tetap bisa dilanjutkan atau dicoba ulang secara terpisah.

---

## 7. Perubahan Struktur Data & Migrasi

### Diagram Relasi (ERD)
```mermaid
erDiagram
    projects ||--o{ prd_versions : has
    projects ||--o{ page_prototypes : has

    projects {
        text id PK
        text slug UK
        text name
        text design_md
        text output_language
        text source_project_id
    }

    page_prototypes {
        text id PK
        text project_id FK
        text page_key
        text title
        text route
        text summary
        text html_content
        text last_instruction
        integer version_no
        text model
        integer created_at
        integer updated_at
    }
```

### Kamus Data Tabel Baru `page_prototypes`
| Kolom | Tipe | Constraint | Default | Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `text` | `PRIMARY KEY` | UUID/nanoid | ID unik record prototype |
| `project_id` | `text` | `NOT NULL`, `FK → projects.id ON DELETE CASCADE` | — | Pemilik proyek |
| `page_key` | `text` | `NOT NULL` | — | Identifier halaman slugified (unik per proyek) |
| `title` | `text` | `NOT NULL` | — | Nama halaman (mis. `Dashboard Utama`) |
| `route` | `text` | `NULL` | `""` | Path route (mis. `/dashboard`, `/orders`) |
| `summary` | `text` | `NULL` | `""` | Ringkasan fungsi/komponen dari PRD |
| `html_content` | `text` | `NULL` | `""` | HTML5 + inline CSS hasil generate/edit |
| `last_instruction` | `text` | `NULL` | `null` | Instruksi iterasi terakhir user |
| `version_no` | `integer` | `NOT NULL` | `0` | `0` = belum digenerate; `>= 1` = versi HTML |
| `model` | `text` | `NULL` | `null` | ID model LLM yang menghasilkan versi terakhir |
| `created_at` | `integer` | `NOT NULL` | `Date.now()` | Epoch ms |
| `updated_at` | `integer` | `NOT NULL` | `Date.now()` | Epoch ms |

**Indexes**:
- `UNIQUE INDEX page_prototypes_project_key_uq ON page_prototypes (project_id, page_key)`
- `INDEX page_prototypes_project_idx ON page_prototypes (project_id)`

### Rencana Migrasi Aman (Non-Destruktif)
- Tambahkan definisi `pagePrototypes` ke `src/lib/db/schema.ts`.
- Sediakan bootstrap DDL idempoten (`CREATE TABLE IF NOT EXISTS page_prototypes ...` dan `CREATE UNIQUE INDEX IF NOT EXISTS ...`) atau jalankan `npx drizzle-kit push` tanpa drop tabel lama.
- Tidak boleh menghapus atau menimpa `data/forge.db`.

---

## 8. Kontrak API & Integrasi

### Daftar Endpoint Baru
| Method | Path | Auth | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/projects/[slug]/prototypes` | Cookie `forge_session` | List seluruh halaman & HTML prototype milik proyek |
| `POST` | `/api/projects/[slug]/prototypes` | Cookie `forge_session` | Tambah halaman kustom manual ke proyek |
| `POST` | `/api/projects/[slug]/prototypes/extract` | Cookie `forge_session` | Ekstrak halaman dari PRD terbaru & upsert ke `page_prototypes` |
| `POST` | `/api/projects/[slug]/prototypes/[pageKey]/generate` | Cookie `forge_session` | Generate baru atau iterasi ulang HTML/CSS prototype untuk `pageKey` |
| `PUT` | `/api/projects/[slug]/prototypes/[pageKey]` | Cookie `forge_session` | Simpan edit manual HTML untuk `pageKey` |
| `DELETE` | `/api/projects/[slug]/prototypes/[pageKey]` | Cookie `forge_session` | Hapus 1 halaman prototype |
| `GET` | `/api/projects/[slug]/prototypes/[pageKey]/download` | Cookie `forge_session` | Unduh file `prototype-<slug>-<pageKey>.html` |

### Contoh Payload JSON

**`POST /api/projects/[slug]/prototypes/extract`** → `200 OK`
```json
{
  "added": 4,
  "kept": 1,
  "source": "deterministic",
  "prototypes": [
    {
      "id": "uuid",
      "page_key": "dashboard",
      "title": "Dashboard Utama",
      "route": "/",
      "summary": "Ringkasan metrik, daftar order terbaru, CTA tambah order.",
      "html_content": "",
      "version_no": 0,
      "model": null,
      "updated_at": 1734880000000
    }
  ]
}
```

**`POST /api/projects/[slug]/prototypes/[pageKey]/generate`**
- Request:
```json
{
  "instruction": "Buat padding lebih ringkas dan tampilkan empty state di tabel utama",
  "viewport_hint": "mobile"
}
```
- Response `200 OK`:
```json
{
  "prototype": {
    "id": "uuid",
    "page_key": "dashboard",
    "title": "Dashboard Utama",
    "route": "/",
    "html_content": "<!doctype html><html lang=\"id\">...</html>",
    "version_no": 2,
    "model": "cmd/deepseek/deepseek-v4.1-flash",
    "last_instruction": "Buat padding lebih ringkas dan tampilkan empty state di tabel utama",
    "updated_at": 1734880123456
  }
}
```

### Error Codes Standar
- `400`: PRD belum ada / `page_key` tidak valid / `html_content` kosong saat `PUT`.
- `404`: Proyek atau `pageKey` tidak ditemukan.
- `409`: Duplikat `page_key` saat menambah halaman manual.
- `502`: Upstream LLM gagal atau output bukan HTML valid yang memadai.

### Alur Generate & Sanitasi Prototype
```mermaid
sequenceDiagram
    actor U as User
    participant UI as Workspace (/projects/[slug])
    participant API as POST .../prototypes/[pageKey]/generate
    participant DB as SQLite (page_prototypes)
    participant LLM as Configured LLM

    U->>UI: Klik "Generate" / "Iterasi Ulang" (+ instruksi)
    UI->>API: POST { instruction, viewport_hint }
    API->>DB: Load project, latest PRD, DESIGN.md, existing HTML
    alt PRD belum ada
        API-->>UI: 400 PRD belum ada
    else PRD tersedia
        API->>LLM: llmComplete(prototypePrompt, context)
        alt LLM error / HTML terlalu pendek
            API-->>UI: 502 Pesan error
        else HTML valid
            API->>API: Strip code fence & sanitize script tags/handlers
            API->>DB: Update html_content, version_no + 1, model
            API-->>UI: 200 { prototype }
            UI->>UI: Render di <iframe sandbox="" srcDoc={html_content}>
        end
    end
```

---

## 9. Alur UI & Integrasi Halaman

- **Titik Masuk**: Tab baru **`Prototype`** pada navigation tabs di `src/app/projects/[slug]/page.tsx` (sejajar dengan tab PRD, Validasi, DESIGN.md, Recon).
- **Layout Komponen**:
  - Desktop (`1440px`): split pane — kiri daftar halaman (`260px`–`300px`), kanan toolbar + area canvas iframe + bar instruksi iterasi di bawah.
  - Mobile (`390px`): stack vertikal — selector/drawer daftar halaman di atas, toolbar ringkas (scroll-safe tanpa overflow horizontal), iframe preview penuh lebar, bar instruksi di bawah.
- **Kontrak 5 UI States**:
  - **Empty**: belum ada daftar halaman → pesan domain + CTA **`Ekstrak Halaman dari PRD`** dan tombol sekunder **`+ Tambah Manual`**.
  - **Loading**: skeleton/spinner di area preview & tombol disabled saat LLM memproses halaman aktif.
  - **Error + recovery**: banner error spesifik + tombol **`Coba Lagi`**.
  - **Success**: iframe menampilkan HTML/CSS prototype + badge `vN` & nama model.
  - **Disabled**: tombol Generate/Ekstrak dinonaktifkan dengan tooltip/hint jelas bila proyek belum memiliki PRD.
- **Keamanan Visual**: patuhi gaya visual PRDForge existing (CSS variables di `src/app/globals.css`, border tipis, tanpa gradient dekoratif berlebihan).

---

## 10. Edge Cases, Risiko & Review Flags

### Edge Cases
- **PRD tanpa section Halaman & Alur UI terstruktur**: fallback ekstraksi via LLM atau input manual agar user tidak buntu.
- **Output LLM dibungkus Markdown fence atau mengandung teks pengantar**: strip ` ```html ... ``` ` dan ambil rentang dari `<!doctype html>`/`<html` hingga `</html>`.
- **XSS / Script berbahaya dalam HTML hasil LLM**: wajib render menggunakan `<iframe sandbox="">` (tanpa `allow-scripts` dan tanpa `allow-same-origin`) serta sanitasi tag `<script>` / atribut `on*=` sebelum disimpan/diunduh.
- **PRD proyek `feature` / `change` yang tidak punya `DESIGN.md` sendiri**: fallback otomatis ke `parentProj.designMd` bila `sourceProjectId` ada.
- **Dokumen HTML besar**: batasi ukuran `html_content` masuk/keluar yang wajar (mis. validasi panjang minimal 150 karakter, batas maksimal 250.000 karakter) agar DB SQLite lokal tetap ringan.
- **PRD lama yang belum punya Env Vars / Deployment / Seed Data**: validator memberi `warning` (bukan `fail`).

### Review Flags
| Item | Klasifikasi | Alasan |
| :--- | :--- | :--- |
| Penambahan sub-bagian wajib di `src/lib/prompts.ts` | **Safe** | Perubahan instruksi prompt non-destruktif; jumlah section tetap `15/11/9` |
| Penambahan validator baru di `src/lib/validate.ts` | **Safe** | Status check baru berupa `pass`/`warning`; tetap memakai `formatChecks()` |
| Tabel baru `page_prototypes` di `src/lib/db/schema.ts` | **Needs review** | Perubahan skema DB — wajib migrasi aditif non-destruktif, jangan hapus `data/forge.db` |
| Render HTML hasil LLM di `PrototypePreview.tsx` | **Needs review** | Risiko XSS — wajib `sandbox=""` tanpa `allow-scripts`/`allow-same-origin` + sanitasi |
| Route API baru `/api/projects/[slug]/prototypes/**` | **Needs review** | Pastikan tetap tercakup middleware auth `forge_session` & validasi `slug`/`pageKey` |
| `scripts/setup.mjs` & `src/lib/crypto.ts` | **Blocked (Do NOT Touch)** | Dilarang disentuh sesuai kontrak `AGENTS.md` |

---

## 11. Urutan Implementasi, Verifikasi & Pertanyaan Terbuka

### Urutan Implementasi
1. **Skema DB & Migrasi Aditif**: tambah tabel `page_prototypes` di `src/lib/db/schema.ts` dan pastikan tabel terbentuk tanpa merusak `data/forge.db`.
2. **Pengayaan Prompt & Validator**: perbarui `masterPrompt`, `featurePromptFor`, tambah `prototypePrompt()` di `src/lib/prompts.ts`; tambah 3 check baru di `src/lib/validate.ts`.
3. **Helper Ekstraksi & Sanitasi HTML**: buat utilitas deterministik `src/lib/prototype.ts` (ekstrak halaman dari PRD, sanitasi HTML, strip code fences).
4. **API Route Handlers**: implementasikan endpoint `GET/POST /api/projects/[slug]/prototypes`, `POST .../extract`, `POST .../[pageKey]/generate`, `PUT/DELETE .../[pageKey]`, dan `GET .../[pageKey]/download`.
5. **UI Komponen & Integrasi Workspace**: buat `src/components/PrototypePreview.tsx` (sandboxed iframe + code view + toggle `390px`/`1440px`) dan tambahkan tab **Prototype** di `src/app/projects/[slug]/page.tsx`.
6. **P1 (Opsional setelah P0 lulus)**: tombol *Generate Semua Halaman* sekuensial + catatan referensi prototype di `agentPrompt`.

### Verification Checks (Wajib Lulus — Sesuai `AGENTS.md`)
Pastikan dev server tidak sedang berjalan sebelum menjalankan `npm run build`:
```bash
npx tsc --noEmit
npm run lint
npm run build
```

**Skenario Uji Manual**:
1. Buat atau generate ulang PRD mode `new` → pastikan section §10 berisi sub-bagian *Environment Variables* & *Deployment & CI/CD Topology*, §14 berisi *Seed Data & Demo Account*, dan tab Validasi menampilkan `env_vars_present`, `deployment_topology_present`, `seed_data_present` (key JSON `check_key`).
2. Buka PRD lama yang belum memiliki sub-bagian tersebut → pastikan tidak crash dan check baru berstatus `warning`.
3. Buka tab **Prototype** → klik **Ekstrak Halaman dari PRD** → daftar halaman muncul sesuai section *Halaman & Alur UI*.
4. Klik **Generate** pada 1 halaman → preview tampil di iframe dengan `sandbox=""`, toggle `390px` vs `1440px` bekerja tanpa horizontal scroll pada shell utama.
5. Masukkan instruksi revisi & klik **Iterasi Ulang** → `version_no` bertambah, tampilan berubah, dan halaman lain tidak terdampak.
6. Klik **Download .html** → file terbuka rapi di browser secara standalone tanpa error jaringan.

### Asumsi & Keputusan
1. `[asumsi]` Prototype disimpan per proyek di SQLite lokal (`page_prototypes`) sebagai versi aktif terbaru (`version_no` increment), bukan histori multi-baris terpisah per iterasi agar skema tetap ringkas.
2. `[asumsi]` Render prototype menggunakan HTML5 + inline CSS murni tanpa `<script>` runtime di dalam `<iframe sandbox="">` agar aman dari XSS sekaligus tetap ringan dan akurat untuk review layout/visual.
3. `[asumsi]` Pengambilan HTML dari LLM cukup memakai `llmComplete()` non-streaming (seperti `/api/projects/[slug]/design`) untuk kesederhanaan, karena 1 halaman HTML/CSS berukuran jauh lebih kecil dibanding 1 PRD penuh.
