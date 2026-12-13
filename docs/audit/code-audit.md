# Audit Kode PRDForge (Fase 1)

Tanggal audit: 2026-12-12  
Cakupan: Arsitektur end-to-end, Prompt Engineering, Validasi & Error Handling, DB Schema, UI Alur Pengguna, dan Keamanan Dasar.

---

## Ringkasan Temuan Berperingkat

### P0 — Bug Kritis & Celah Keamanan / Alur Putus

| ID | Area | Lokasi | Temuan | Dampak | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AUD-01** | Prompt Engineering | `src/lib/prompts.ts:298-313` | Di `revisePrompt()`, `const id = lang !== "en"; const bahasa = id ? "ENGLISH" : "BAHASA INDONESIA";` terbalik! Saat `lang === "en"`, prompt menginstruksikan LLM: `Output in BAHASA INDONESIA`. | Revisi PRD berbahasa Inggris bisa keluar dalam Bahasa Indonesia. | `fixed` |
| **AUD-02** | Keamanan (Secret Exposure) | `src/lib/recon.ts:193-197`, `158-167` | `selectFiles()` hanya memfilter `..` dan `BINARY_EXTS`. Jika LLM memilih `.env`, `.env.local`, `*.pem`, `*.key`, atau `id_rsa`, `readCapped()` akan membacanya dan mengirim secret ke LLM eksternal. | Kebocoran API key / secret lokal ke LLM provider. | `fixed` |
| **AUD-03** | Keamanan (XSS) | `src/components/MarkdownPreview.tsx:138` | `mermaid.initialize({ securityLevel: "loose" })` merender SVG via `dangerouslySetInnerHTML`. | Output LLM atau PRD impor dengan payload Mermaid berbahaya dapat mengeksekusi JS (XSS). | `fixed` |
| **AUD-04** | UI Alur Pengguna | `src/app/projects/[slug]/page.tsx:960-1091` | Card "Konteks kontrak repo & Recon repo" dibungkus `{content && (...)}`. User pada proyek baru (`feature`/`change`/existing) **tidak bisa** menjalankan Recon atau Import Contract sebelum generate PRD pertama. | Fitur Recon tidak bisa dipakai di momen paling krusial (sebelum generate). | `fixed` |
| **AUD-05** | UI State & Data Loss | `src/app/projects/[slug]/page.tsx:308, 385-389` | `streamSSE()` langsung menghapus `setContent("")` sebelum `fetch()` berhasil, dan setelah loop selesai selalu memanggil `setSavedContent(acc)` bahkan saat `!done` (stream terputus) — membuat `dirty === false` sehingga autosave **tidak pernah** menyimpan hasil parsial. | Hasil stream terputus hilang saat refresh; jika fetch 502, PRD aktif hilang dari state editor. | `fixed` |
| **AUD-06** | Keamanan (Session Cookie) | `src/middleware.ts`, `src/lib/session.ts`, `src/app/api/login/route.ts` | Token session diganti dari `base64url` plaintext `APP_PASSWORD` menjadi HMAC-SHA256 via Web Crypto API (`crypto.subtle`). | `fixed` |

---

### P1 — Perbaikan Penting (Kontrak, Reliabilitas, Prompt, Validasi, DB)

| ID | Area | Lokasi | Temuan | Rencana Aksi | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AUD-07** | UI State Sync | `src/app/projects/[slug]/page.tsx:419-430, 446-456, 491-500, 228-264` | (1) `saveVersionManual()` tidak update `prdVersion`, `savedContent`, `validations`; (2) `saveAnswers()` & `markFinal()` tidak cek `res.ok`; (3) `loadProject()` diam-diam berhenti saat 404 sehingga UI stuck di `"Memuat…"`. | Perbaiki sinkronisasi state, cek `res.ok`, tampilkan error/not-found state dengan tombol kembali. | `fixed` |
| **AUD-08** | Duplikasi & Inkonsistensi SSE | `src/lib/sse.ts`, `generate/route.ts`, `revise/route.ts`, `translate/route.ts`, `sections/regenerate/route.ts` | Diekstrak ke shared helper `src/lib/sse.ts` (`pumpStream`, `docComplete`, `autoContinueDoc`, `formatChecks`) dengan payload `check_key` seragam. | `fixed` |
| **AUD-09** | Race Condition & Transaksi DB | `src/lib/generator.ts` | `saveVersion()` dibungkus dalam `db.transaction()` untuk mencegah duplikasi `versionNo`. | `fixed` |
| **AUD-10** | Validasi Input API & SSRF | `src/app/api/settings/route.ts`, `projects/route.ts`, `projects/[slug]/route.ts` | Validasi allowlist `provider`, validasi URL `http/https` untuk `base_url`, dan sanitasi/merge aman `meta`. | `fixed` |
| **AUD-11** | DB Schema (Index & Cascade) | `src/lib/db/schema.ts` | Index & `onDelete: "cascade"` ditambahkan di `schema.ts`. **Migrasi belum dijalankan** (review `npx drizzle-kit push`). | `fixed (pending migration)` |
| **AUD-12** | Prompt Injection Framing | `generate/route.ts`, `clarifications/generate/route.ts` | Konteks repo & kontrak dibungkus `<untrusted_repo_context>` dan `<repo_contract_data>` dengan instruksi abaikan prompt tersembunyi. | `fixed` |
| **AUD-13** | UI Konsistensi Pengaturan | `src/app/projects/new/page.tsx` | Halaman New Project sekarang mengambil `default_output_language` dari `/api/settings` saat mount. | `fixed` |

---

### P2 — Pola, Dead Code & Peningkatan Kualitas

| ID | Area | Lokasi | Temuan | Status |
| :--- | :--- | :--- | :--- | :--- |
| **AUD-14** | Dead Code / Unused Fields | `llm-models/route.ts`, `agent-prompt/route.ts`, `src/app/page.tsx` | `void name` dihapus, `stackHint` diteruskan di `agent-prompt`, dan counter `export_count_paste/commit` ditampilkan di kartu dashboard. | `fixed` |
| **AUD-15** | Kualitas Validasi (`validate.ts`) | `src/lib/validate.ts`, `projects/[slug]/route.ts`, `page.tsx` | `diagrams_present` 0 diagram jadi `fail`, guard heading pendek, ditambah `computePrdMetrics()` (Skor 0–100, Testability, Ambiguity, Checks) di UI. | `fixed` |
| **AUD-16** | Duplikasi Komponen UI | `src/components/QuestionModal.tsx`, `src/app/projects/[slug]/page.tsx` | Modal Pertanyaan Terbuka dan `ClarificationModal` disatukan menjadi komponen `QuestionModal`. | `fixed` |
| **AUD-17** | Golden Standard & `tasks.md` | `src/lib/prompts.ts`, `src/lib/recon.ts`, `src/lib/tasks.ts`, `export/route.ts` | Ditambahkan `Do NOT Touch` / `Verification Commands` di prompt, deteksi deterministik routes & schema di `recon.ts`, serta ekspor `tasks.md` (`?mode=tasks`). | `fixed` |
