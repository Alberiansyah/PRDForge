# AGENTS.md — PRDForge Mechanical Contract

Dokumen ini adalah kontrak mekanis untuk coding agent (Cursor, Claude Code, Codex, dll.) yang bekerja di repositori **PRDForge**. Bila ada pertentangan antara dokumen ide/PRD dan file ini, **AGENTS.md ini yang menang**.

---

## 1. Stack & Runtime
- **Framework**: Next.js 14 (`App Router`, `src/app/**`), React 18, TypeScript 5, Tailwind CSS 3.4.
- **Database**: SQLite lokal (`data/forge.db`) via `better-sqlite3` + Drizzle ORM (`src/lib/db/schema.ts`, `src/lib/db/index.ts`).
- **Auth**: Single-user password gate via `APP_PASSWORD` + cookie `forge_session` (HMAC-SHA256 di `src/lib/session.ts` & `src/middleware.ts`).

## 2. Peta Struktur Direktori
- `src/lib/db/schema.ts` — skema tabel Drizzle (`projects`, `clarifications`, `prd_versions`, `validation_results`, `settings`).
- `src/lib/prompts.ts` — master prompts (`new` 15 sec, `feature` 11 sec, `change` 9 sec), `clarifyPrompt`, `revisePrompt`, `translatePrompt`, `designPrompt`, `agentPrompt`.
- `src/lib/generator.ts` — `saveVersion()` (wajib dalam `db.transaction`), `latestVersion()`.
- `src/lib/sse.ts` — shared SSE streaming helper (`pumpStream`, `docComplete`, `autoContinueDoc`, `formatChecks`).
- `src/lib/validate.ts` — validator per kind (`validateByKind`, `validateDesignMd`, `computePrdMetrics`).
- `src/lib/recon.ts` — repo recon deterministik 2-pass + secret denylist (`isSensitiveFile`).
- `src/lib/tasks.ts` — generator `tasks.md` deterministik dari PRD aktif.
- `src/app/api/**` — Route Handlers Next.js.
- `src/components/**` — `MarkdownPreview.tsx` (Mermaid `securityLevel: "strict"`), `QuestionModal.tsx`.
- `docs/**` — riset pasar (`research/prd-market-research.md`) & audit kode (`audit/code-audit.md`); bukan kode, diperbarui saat ada riset/audit baru.

## 3. Kontrak Penting (Wajib Dipatuhi)
1. **DB & Versioning**:
   - Semua pembuatan versi baru PRD **wajib** melalui `saveVersion()` di `src/lib/generator.ts` (menggunakan `db.transaction` agar `versionNo` atomic).
   - Jangan jalankan migrasi destruktif atau hapus `data/forge.db` tanpa persetujuan user.
2. **Kontrak API Validasi**:
   - Semua endpoint (REST `GET`/`PUT` maupun SSE `done`) mengembalikan item validasi dengan key `check_key` (bukan `key`) via `formatChecks()`.
3. **Keamanan**:
   - `recon.ts` wajib memblokir file sensitif (`.env*`, `*.pem`, `*.key`, `id_rsa*`, `*credentials*`, `*secret*`).
   - `MarkdownPreview.tsx` wajib menjaga `securityLevel: "strict"` untuk Mermaid dan meng-escape HTML (`esc()`) sebelum render.
   - Konteks repo eksternal & kontrak yang masuk ke prompt LLM wajib dibungkus `<untrusted_repo_context>` / `<repo_contract_data>`.
   - Cookie session wajib menggunakan `makeSessionToken()` (HMAC-SHA256), jangan simpan plaintext `APP_PASSWORD`.
4. **Do NOT Touch (kecuali diminta eksplisit)**:
   - `scripts/setup.mjs` (logika bootstrap idempoten `predev`/`prestart`).
   - `src/lib/crypto.ts` (format enkripsi `v1.<iv>.<tag>.<enc>` AES-256-GCM).

## 4. Verification Commands (Wajib Lulus Sebelum Selesai)
```bash
npx tsc --noEmit
npm run lint
npm run build
```

**PENTING**: `npm run build` menimpa `.next` — jangan dijalankan selagi `npm run dev` berjalan. Matikan dev server dulu (atau cukup `tsc` + `lint` saat dev), lalu build, lalu hapus `.next` dan nyalakan dev lagi. Melanggar ini membuat dev server crash `Cannot find module './N.js'`.
