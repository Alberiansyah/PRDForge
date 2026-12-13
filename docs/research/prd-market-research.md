# Riset Kompetitor & Best Practice PRD Generator untuk AI Coding Agent (2025–2026)

> **Catatan sumber**: URL sumber di bawah berasal dari hasil pencarian web (termasuk tautan redirect Google Grounding tempat halaman tersebut dirujuk). Klaim tanpa data publik yang terverifikasi ditandai `[belum terverifikasi]`.

---

## 1. Analisis Kompetitor

### 1.1 Tabel Perbandingan Kompetitor

| Produk / Tool | Kategori | Input Utama User | Struktur Output PRD / Spec | Integrasi | Pricing | Keluhan Utama User |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **NgodingPakeAI** (`ngodingpakeai.com`) | Project Memory & Codebase Context Layer untuk AI coding agent | Repo lokal via CLI (`connect`, `index`, `sync`) | File tree, metadata, framework detection, routes, ringkasan AI (Basic Sync) atau potongan kode aman (Full Context) | CLI (`npx ngodingpakeai`), Claude Code, Cursor | `[belum terverifikasi]` | `[belum terverifikasi]` |
| **DesainPakeAI** (`desainpakeai.com`) *(user menulis `designpakeai.com`)* | AI UI & Design Spec Generator | Deskripsi teks ide produk / landing page / app flow | Kanvas UI interaktif + PRD + file `DESIGN.md` (design tokens & aturan visual) | Live link publish, Cursor, Claude Code, Codex, Gemini CLI | `[belum terverifikasi]` | `[belum terverifikasi]` |
| **Refinar** (`refinar.ai`) | AI Live-App Change & Guardrail Tool (PM/non-dev → GitHub PR) | Deskripsi perubahan plain-language atau point-and-click di preview sandbox | Preview perubahan live di sandbox + PR GitHub otomatis dengan safety guardrails (perubahan rutin vs auth/data/payment) | **GitHub** (sync repo privat), kompatibel dengan app dari Replit/Bolt/Lovable | `[belum terverifikasi]` | `[belum terverifikasi]` |
| **ChatPRD** (`chatprd.ai`) | Dedicated AI Copilot untuk PM & Founder | Deskripsi fitur, catatan rapat, transkrip suara, riset mentah + konteks Project | Overview, Personas, User Stories & Requirements, Acceptance Criteria, Edge Cases & Out-of-Scope, Metrics; + CPO Scorecard | Notion, Confluence, Google Drive, SharePoint, Linear, GitHub, Granola, Cursor, VS Code, **MCP Server** | Free (3 chat); Pro ~\$15–\$19/bln; Teams ~\$29–\$39/seat/bln | Hasil 80–90% mirip custom prompt ChatGPT/Claude; tidak melacak spec-to-code drift; kadang halusinasi metrik |
| **Productlane** (`productlane.com`) | Customer Support, Feedback Triage & Release Intelligence | Tiket support, feedback user, PR GitHub | Bug report di Linear, help center articles, changelog otomatis (bukan PRD panjang) | **Linear**, GitHub | Starter ~\$29–\$35/user/bln; Pro ~\$59–\$79; Scale ~\$99–\$129 + biaya overage AI resolution (~\$0.79) | Terkunci ke ekosistem Linear; biaya overage AI resolution cepat membengkak |
| **Zeda.io** (`zeda.io`) | Enterprise VoC Product Discovery & Roadmapping | Feedback pelanggan, data revenue, insight discovery | Feature specs & release notes yang terhubung ke customer pain points & revenue impact | Stack PM enterprise | Mulai ~\$499/bln (kontrak tahunan) | Harga sangat tinggi untuk startup/solo founder; UI padat & kurva belajar tinggi |
| **Productboard** (`productboard.com`) | Enterprise Feedback Aggregation & Roadmapping | Feedback notes, strategic objectives, deskripsi fitur | Problem framing, user stories, requirements, explicit trade-offs terhubung ke data validasi | Ekosistem PM & issue tracker enterprise | Free (50 AI credits/bln); Plus/Business ~\$19–\$59+/maker/bln; Enterprise custom | Lambat pada dataset feedback besar; kuota AI credits cepat habis; terlalu berat jika hanya butuh tulis spec |
| **Lovable** (`lovable.dev`) | Spec-to-Build Full-stack App Generator | Chat prompt + visual editing | Aplikasi web full-stack (React, Tailwind, TypeScript) + Supabase Cloud (PostgreSQL, Auth, Edge Functions) | GitHub sync, Supabase | Freemium / credit-based | "Infinite bug loop" memakan kredit; celah keamanan RLS Supabase sering terlewat; spaghetti code |
| **v0** (`v0.dev`, Vercel) | Spec-to-Build UI & Next.js App Generator | Prompt teks / referensi UI | Komponen UI React/Tailwind & aplikasi Next.js | Vercel ecosystem (Supabase, Neon, Upstash) | Freemium / credit-based | Terikat ekosistem React/Next.js/Vercel; kredit habis saat iterasi bug |
| **Bolt.new** (`bolt.new`) | Browser-based Full-stack IDE & App Generator | Prompt teks + kontrol kode di WebContainers | Full-stack app (React, Vue, Svelte, Node.js) di browser | GitHub sync, Bolt Cloud | Freemium / token-based | Token cepat habis pada konteks besar; isu keamanan/RLS jika backend dibuat cepat |
| **CoDraft** | Spec-to-Code Prompt Framework / Workflow | PRD terstruktur / Spec-Driven Prompting | Prompt deterministik & spec siap eksekusi AI builder | Target AI builder | `[belum terverifikasi]` | `[belum terverifikasi]` |
| **GitHub Spec Kit** (`github/spec-kit`) | Open-source Spec-Driven Development (SDD) Toolkit | Deskripsi fitur + project constitution | `constitution.md` + `spec.md` (what/why) → `plan.md` (how) → `tasks.md` (checklist berurutan) | 40+ AI agents (Copilot, Claude Code, Cursor, Gemini CLI) via `/speckit-*` | Open-source (Gratis) | Membutuhkan disiplin workflow multi-file |
| **BMAD Method** (`bmad-code-org/BMAD-METHOD`) | Open-source Multi-Agent Agile Framework | Product brief / ide | Artefak modular `_bmad/` (Product Brief, PRD, Architecture, UX, Sprint stories) | Multi-agent personas (Analyst, PM, Architect, Dev, QA, SM) | Open-source (Gratis) | Overhead tinggi untuk proyek kecil atau perubahan cepat |
| **AWS Kiro** | Spec-Driven AI IDE | Prompt / kebutuhan fitur | Spesifikasi terstruktur + task execution langsung di IDE | Native Kiro IDE / CLI / Web | `[belum terverifikasi]` | Terikat lingkungan IDE Kiro |
| **Taskmaster** & **PRD CLI/Skills** (`Sikandar-irfan/prd-generator`, `Vann4799/ai-prd-generator`) | Open-source PRD-to-Task & Interactive Interview | Tanya-jawab 1-per-1 atau CLI prompt | Markdown PRD + granular executable task list | Claude Code, Codex, OpenRouter | Open-source (Gratis) | Bergantung pada kualitas model LLM pengguna |

---

## 2. Detail Kompetitor Kunci & Sumber URL

1. **NgodingPakeAI** (`ngodingpakeai.com`)
   - Fokus: Project memory & codebase context layer dengan CLI (`npx ngodingpakeai doctor|connect|index|sync`) sebagai security gate. Memisahkan **Basic Sync** (tree, metadata, framework, routes, ringkasan) dari **Full Code Context** (opsional) dan memblokir `.env`, private keys, `node_modules`, build dir, dan database dumps.
   - Sumber: [GitHub / NgodingPakeAI CLI](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEAecqWXsvIvZ8usDBHbRGl5-WzYjkf0dSO_on421QHNsH62Qvgrjh6gItQgtutLbELNmOQYn4QTKeJ7NUrr6Eka9ZCEW1taw_N9lEJO7vd9vH4M2eJtegnHMaQ1H4xWiHV4E246FLzaQEGMc3p6A==)
2. **DesainPakeAI** (`desainpakeai.com`)
   - Fokus: Menghasilkan UI, app flow, PRD, dan file `DESIGN.md` (berisi design tokens dan aturan visual) yang dirancang untuk Cursor, Claude Code, Codex, dan Gemini CLI, plus publish live link instan.
   - Sumber: [DesainPakeAI](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFb6ig_cigOu7si6KaRnJCVqbGg1-webt3GDY8hWygVY2AhCGUmFw6CZjFaMLq6s7VjzK7SwOfyFvRmIikcBxrAJeFRfOzRzYAQ1bgjjHw8)
3. **Refinar** (`refinar.ai`)
   - Fokus: Memungkinkan PM, marketer, atau operator non-teknis mengubah teks, desain, atau fitur kecil pada aplikasi web yang tersimpan di GitHub lewat deskripsi bahasa alami + preview sandbox privat.
   - **Developer Guardrails**: Perubahan rutin (copy/UI) bisa dipublikasikan cepat, sedangkan perubahan berisiko tinggi (auth, akses data, payment logic) otomatis diarahkan sebagai Pull Request untuk review developer — pola yang sangat selaras dengan klasifikasi *Review Flags* (`Safe` / `Needs review` / `Blocked`) pada mode Change/Feature di PRDForge.
   - Sumber: [Refinar.ai](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHP7EMPEi8Ez8e0uHFi56ykS4tqunYehXIDviaDOHCNmOVr6WhhIzPCJ0dLHH7ekdEFd12GSYK76FfAMjHSGsHcQNX5VDDM3fpj5pRvaMcjvUlSWeI-4D8x_mk5P_FpeQ==), [EveryDev.ai](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF1evFZ5acmTkUWcLiIPXlxm2DTXvTCzot0ROOCxqwrK9qBbqH0N6eHIw0ujUxSu8-S2r29YvP69152zULU3S_Xr7mmx5w6ZgY5RVJxISsoxalaAvl_o7XbeGKzfAVdWA==), [Machroui.com](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH3kv1B1OlqJ9sD07voAw0L6L2gJ2ftgMfFtRisSz-RhAoylQKcCXUQqYUKyZ-38KFs1Y1GNMAGXSePw9G08m3Ym1nS3-5n0aensXV32So5ynRP2us=)
4. **ChatPRD**
   - Sumber: [ChatPRD](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFB5VxRM9B85HwtmF0ZyL-KbebatQb-X0JSqlUTtWvNpoPomUXAT4uihpdUNCzD9Pn4-8S_-Dv7Jo8ljStXXtqD-sfs_pkr9e6AcCYefTsTD_Osp1s=), [Better-Design](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGd7p-HROgtkcxxPRGBxqiSeIhmzxSK5UVC4-RHddccUhGBd9prkD6j2IkF-2yW5_VwpjyUNrnlQapTMaETwaBHdFuJ6vxdSB2VVuAnotQGeuOtV-sTo62VhQM-zA==), [Stonewall.dev](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFDGps3ACXmGE6oZDzr_RH0rvX_3I4qt3LAJyWTl19c-NXO-aVVT9plvQqdyAG3MXf22ZdjduJwFSFqvaTWTOC5CvJGr0NsvbnV5sBRFWhKVFB5xf494h_X5R89X3yJCdKt8QLvl0_YcA==)
5. **Productlane, Zeda.io, Productboard**
   - Sumber: [Productlane](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHsXF15cKNVv2hpmsRkDTOkujjxCB1Z3iVHygPkJ0QHAZHM9RJenuuyP6r9TYF5zPOcSFl3xXVAVARn1JYLyEUBOFMjysUXKCcKOYxwtQZcoJjBkq0=), [Pickalts (Zeda.io)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFgnKznCj7vXYIMQcR4uxhuSrKQbcsLeYA-wT-3qWp2LBvCZJjcDsecvnjd1yPRTARspFpNjFzpgvFYbTrrQ5o-NavKtb3MNv08fEPAIeYPzi9JWNvCvrrqB2o=), [Productboard](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGRWytGqELE9ZFbKIL0dPIVIayUK3ztWwjNG43rS4O6ogffAAF2nuYS09ZXyDAvspG3HOTkxwQi697U_wJVKUJgIUm4zsIHGlq13b4q8YguEEm6oz9HZTMGXuUmm3tGIkOgWJTuUOlJrU50mTSakIlnEF4t9pqx9r50LWsX6JvmVarr1w==), [Emergent.sh](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE9ZH7ILNuvm0pjDbdTKqiIvFcObCrft727A05zO5t2RcQ2o7YXomCmqve3Lx-ryK4JgEFnMG0Ff14jCy5XDttSrQmMPWASr_NcVNGAjwyJ06Fycp3TZ1HBAttyalFDYJNw3MBmp8GvaAl3Geo=)
6. **Lovable, v0, Bolt.new**
   - Sumber: [Lovable](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFTpFMqQtJkqiAzRlbl7ui6CbadeOMOsPuMFaGoeWc3LmxwPPInye2dk6gsegn-ZcHICGFA9_P6gZGcQTLoXX9mKfD1sNaOtQwx7rd1N1G7QZhT-92xBsibSY9TKZoyBQsS-R_dkQ==), [Particula.tech](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFexP3TMWiARnnK_gWiobBm73fdn3nUodchFDyTeQW7lMCRAXOjbLx1k5unl9URpCni51qYfcNysEM8z2mPU2kbE-uT5gPplxGiubPWHnQrO3Qj7xJvzT1bOirz8v0NZ7hrDCnb_rNooCN1LmDu3s-7eOR8K_aM), [Daily.dev](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEtFPGRnR3BPlpJHHgbM6QTOCrL0enOiyFg0VZ1EOiKUjXhQNHXDP5WOVVcq5y5up7URz0xZL4yd_rGEXK-TtgeyUhgu9AVmJ4zMF1BgAfKJbtN0hLMBSaMBMsZSxsZfz8Nc2hnQDM8CDTLvI3tImsbWcVvAcCRKNGPXtYKxGBxckq5LX1F1i1agDIiL_ZFk_sI)
7. **Open-Source SDD / PRD Tools**
   - Sumber: [GitHub Spec Kit](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEFq6S0ipto6MfEaD4GFzUbAY9JivJAUzpOcKZCCMUFs3IOBHNTTvjO7KA_8z30-U0r2u0qONqTPk9dBVT2eIhpae5MTvgH62zHDep5_9zh5KttXWIlRzUsnnUPYTzCLF996_dDnTfhsclHWq0uMGTyEzPTv3v0), [BMAD-METHOD](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHTJdqwzgB0Ad0DMSuJjSi4B8llrsVI5P3Ob4fhdFRmnN-5L52CD5wNyeuX_8OqoqEZtWD1ifNiQLlB_2ZIVa22QWKznJ9SOgiNp0Uu-zyHNTPirogNe8aEZnOcHDTBT4ra), [AgentsCamp](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGZwMZlB7FrdOBj7NBWMzpUj3kh1aORavv9g0v3z6xQ2BbCZSRZeixSSZAEKlHkT8vq0Sm-aN-j6_9l8kwIpJ3ixmgetn4FUB5_aB4IxwdEuFlQlOhOTuPZlhIh4uJ4BJGFR1PmWn_SVklHaLd1D_tINa8_HZrB2LRfQGb0L-YVUKR9ShBG0QM=)

---

## 3. Best Practice & Golden Standard (2025–2026)

### 3.1 Struktur PRD "Golden Standard" untuk AI Coding Agent
Berbeda dari PRD tradisional untuk manusia (yang bisa bertanya di Slack), AI coding agent mengeksekusi instruksi secara literal dan mengisi ambiguitas dengan tebakan statistik ([Specky.space](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGh5XFOvxTZ9lx6_3lLCmsXH-pzPxCIJavHpiumPP2DJoGCfeB2RufKSTEU_80RGzRlOwqvvfCpGoTT5SW6sIfu4vGIQChqCretVFFqD_5iuaR0Km4bV1d1wEphR1qJJrKVzd7lmVkc7Yhig85Vpome)). Struktur golden standard 2025–2026 meliputi:
1. **Separation of Concerns**: Pisahkan aturan global repo (`CLAUDE.md` / `AGENTS.md` < 200–500 baris) dari keputusan fitur spesifik di PRD.
2. **Context & Problem Statement + Target Outcome**: Siapa, masalah apa, bukti, dan perubahan perilaku sistem yang terukur.
3. **Scope, Non-Goals & File Boundaries (`Do NOT Touch`)**: Daftar eksplisit file/direktori yang boleh diubah dan yang **dilarang disentuh** agar agent tidak over-refactor.
4. **Technical Constraints, Data Schema & API Contracts**: Schema DB (DDL/types + RLS/constraints), payload Request/Response JSON, error codes.
5. **Executable Acceptance Criteria (`Done When`)**: Setiap requirement punya ID unik (`REQ-001` / `F-01`), format deklaratif atau `Given/When/Then`, dan **perintah verifikasi yang bisa dijalankan agent** (mis. `npm test ...`, `npx tsc --noEmit`).
6. **Edge Cases & UI States**: Loading, Empty, Error + recovery, Success, Disabled, concurrency, dan batas input.
7. **Granular Task Breakdown (`tasks.md`)**: Checklist berurutan berbasis dependensi (`- [ ] T-01 ...`) yang memetakan setiap task ke requirement ID dan file target ([GitHub Spec Kit](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGj4tWuqtGuZ2BAKnm3HyALqgWk9JIHR7R6Tc8NuH86QNoJ9EN6KaiY1ftzPHEQ5_onMuXWFlOsKHIK0PORvwYcNENQ34Hr5w7WVbAaxYx8v5htRCMw_lx5qFHSbL21qSSroVf0fU6vfdsYXWWtPleU8TnAkyVsxYw3fagb1Ns2YiqYScK8ccaZhmtPjQ_15_FrWDKhyA6dJShgaG-VIJGW1eMlr_72YdX77BZCBGVuWKY=)).
8. **Open Questions + Default Assumptions**: Pertanyaan belum terjawab disertai asumsi default yang aman.

### 3.2 Pola Input Terbaik: One-Shot vs Multi-Turn vs Interview-Style Q&A
- **One-shot**: Cepat, tetapi sering menghasilkan PRD generik penuh asumsi salah pada ide kompleks.
- **Interview-style Q&A (Adaptive / 1-question-at-a-time atau batch terfokus dengan recommended defaults)**: Terbukti terbaik untuk mengurangi ambiguitas sebelum generasi dokumen ([Vann4799/ai-prd-generator](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGXRMEDF_iD7J_sIWVEdmOiZPiexTZUL1wa_5re586YeI6kF1IcH7IQcyMtnktX_DnWOiTayxuDHNGt85FOTi6y0RM8bJN4_wnOEz86urZYe5k1pJwxBHn5dk3CpBgt09q-Rg==)).
- **Multi-turn Spec -> Plan -> Tasks + Coaching Review**: Setelah draft terbentuk, lakukan *pressure-test* (seperti CPO Scorecard ChatPRD atau `/speckit-converge`) untuk menambal edge cases sebelum implementasi.

### 3.3 Existing Codebase → Spec (vs Fitur Recon PRDForge)
Best practice ([GetClaudeSkills](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF2t5aJ_K16ur204z8MkjbI4TwJ3UfFfFZL4UUotdznCBy1QOCXNYORmenu87wJE4IcyhY8cJuSEzZfv06wILOAx9aTl9-GPhgBzGMhm9OG5Gpk_8aReFlPj-6Rqf_Rx10j_-rA1r9UHijEicBJaNYJPx5IXgEGGg==), [NgodingPakeAI](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEAecqWXsvIvZ8usDBHbRGl5-WzYjkf0dSO_on421QHNsH62Qvgrjh6gItQgtutLbELNmOQYn4QTKeJ7NUrr6Eka9ZCEW1taw_N9lEJO7vd9vH4M2eJtegnHMaQ1H4xWiHV4E246FLzaQEGMc3p6A==)):
- **Deterministic Grounding dulu**: Ekstrak entry points (routes/controllers), data models (DB schema/Zod), dan auth/middleware secara deterministik sebelum LLM menganalisis.
- **Layered / Modular Scanning**: Jangan jejalkan seluruh repo ke 1 prompt; scan per slice (Frontend, Backend, Auth).
- **Security Gate**: Blokir file sensitif (`.env*`, private keys, credentials, dumps).
- **Traceability ke File Aktual**: Setiap requirement hasil reverse-engineering mencantumkan `Source: src/...` dan `Rules It Must Keep`.
- **Perbandingan dengan PRDForge (`src/lib/recon.ts`)**:
  - PRDForge sudah bagus menggunakan arsitektur 2-pass deterministik (Pass A pilih file -> Pass B baca dengan cap 90k chars) + git log/status.
  - **Kekurangan PRDForge**: (1) Belum ada *security gate* pemblokir `.env`/key file di `selectFiles` / `readCapped`; (2) Tidak ada ekstraksi deterministik otomatis untuk route/schema (semua bergantung pilihan LLM di Pass A pada tree depth 3); (3) Tidak ada mode *Reverse-Engineer PRD* khusus untuk produk existing (hanya menjadi konteks untuk `feature`/`change`/`new`); (4) UI Recon tersembunyi sebelum PRD digenerate (`{content && ...}`).

### 3.4 Metrik Kualitas PRD
Berdasarkan kerangka evaluasi AI-ready PRD ([Atrix.dev](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG60_zJUdxJk0FdXBg4fwUQEKV-4KH6yY08nPGJ4P2ZnnJIUQuuLNQJNHPCwmwA1LMu3H2ElkBg8EdMF-G2qhDmgFu-aL9L6d5u_hhCCTMBrDx8vM0cbGNXsdq6ZkontycN2bL8v5--4A==), [Medium / PRDBench](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGuLRUieWSgLylRBT_A_Ne8kLhhwxp1zvWf__CqCb2SplzaBqjPAmTiwWa_jda2WDfUYt6a4id18vH1srO3GasxsM--_hBIBc10VW8QQviSWJi8R1-fzA5CEK3brM9vaBhy0XI7aW9PZEVaXRogVs1JGaB2iSGJMOqJRim6ieRqkuFiMPHEDy38yJqTtB8phFh815HYXNQP36fn5cjFMEt4LJ9I5Vo3mZCIHpH0qSPsqwzW_wBKDEa7HA==)):
1. **Testability Ratio**: Persentase requirement (`F-xx` / `AC-xx`) yang memiliki acceptance criteria terukur / executable check (Target: 100%).
2. **Ambiguity Index**: Kepadatan kata subjektif non-falsifiable (*mudah, cepat, optimal, user-friendly, clean*) per 100 kata (Target: 0).
3. **Non-Goal & Boundary Coverage**: Keberadaan bagian `Non-Goals` dan batasan file/modul (`Do NOT Touch` / `Must Not Change`).
4. **Eval Contract / Edge Case Completeness**: Cakupan error handling, empty/loading/error/disabled states, dan skenario gagal.
5. **Agent-as-a-Judge Pre-Flight Check**: Review otomatis oleh LLM sebelum coding untuk mendeteksi kontradiksi antar section (mis. schema DB tidak cocok dengan API contract atau UI).
