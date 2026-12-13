# DESIGN.md — PRDForge

## 1. Arah Visual & Prinsip
- **Estetika**: Dense Utility Workspace / Crisp Dark Clarity. Dirancang untuk PM dan developer yang membaca/mengedit dokumen spesifikasi panjang.
- **Prinsip**: Kontras teks tinggi, permukaan bertingkat dengan border 1px tipis, aksen indigo tunggal yang hemat, dan tipografi monospace untuk kode/ID/metrics.

## 2. Layout & Arsitektur Navigasi
- **Dashboard (`/`)**: Single-column container (`max-w-5xl`), header bar + filter bar (`search` + `status` segmented control + tombol `Fitur / Clone`), grid 2 kolom (`md:grid-cols-2`).
- **Workspace (`/projects/[slug]`)**: Split layout `lg:grid-cols-[minmax(0,1fr)_330px]` (`max-w-7xl`) — panel utama dokumen (Preview/Editor/DESIGN.md/Versi/Diff/Thinking) di kiri, sidebar aksi & validasi (330px) di kanan.
- **Responsif**: Stack vertikal pada `< 1024px` (mobile 390px tanpa horizontal overflow).

## 3. Design Tokens (CSS Variables — `src/app/globals.css`)
| Token | Nilai | Fungsi |
| :--- | :--- | :--- |
| `--bg` | `#0c0c10` | Latar belakang utama |
| `--surface` | `#141419` | Permukaan kartu (`.pf-card`) |
| `--surface-2` | `#1b1b22` | Input, segmented control, item sekunder |
| `--border` | `#26262e` | Hairline border 1px |
| `--text` | `#e8e8ee` | Teks utama |
| `--muted` | `#8b8b98` | Label, metadata, teks sekunder |
| `--accent` | `#6366f1` | Aksi primer (`.pf-btn-primary`) |
| `--accent-hover` | `#7c7ff3` | Hover aksi primer |
| `--amber` | `#f59e0b` | Warning, status klarifikasi, tag `[asumsi]` |
| `--green` | `#10b981` | Pass, status final, tersimpan |
| `--red` | `#ef4444` | Fail, error, aksi hapus |

## 4. Tipografi & Skala
- **UI**: `ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif`.
- **Code / Editor / Metrics**: `ui-monospace, "Cascadia Mono", Consolas, monospace`, menggunakan `tabular-nums` untuk angka versi, skor, dan jumlah karakter.

## 5. Komponen Inti (`src/app/globals.css`)
- `.pf-card` (radius `14px`, border 1px `var(--border)`), `.pf-input`, `.pf-btn`, `.pf-btn-primary`, `.pf-btn-ghost`, `.pf-seg`, `.pf-chip`, `.pf-bar`.
- Modal interaktif memakai `QuestionModal` (`src/components/QuestionModal.tsx`) dengan dukungan `Esc` to close dan klik backdrop.

## 6. State Matrix
- **Empty**: Dashed card dengan CTA langsung (Dashboard kosong, DESIGN.md kosong, Versi kosong).
- **Loading**: Skeleton pulse di Dashboard; indikator streaming + tab Thinking live di Workspace.
- **Error**: Toast merah auto-dismiss (15 detik) + pesan error dengan tombol kembali (mis. 404 project).
- **Success**: Toast hijau (5 detik) + status bar `"Selesai — vN tersimpan"`.
- **Disabled**: `opacity: 0.45`, `cursor: not-allowed` (saat streaming atau PRD berstatus `final`).

## 7. Aturan Anti-AI-Slop
- Jangan gunakan gradient dekoratif berlebihan atau neon glow di luar subtle ambient body background.
- Gunakan `.pf-*` primitives yang sudah ada di `globals.css`; jangan duplikasi style tombol/kartu.
- Jangan tampilkan placeholder copy generik; seluruh microcopy berbahasa Indonesia yang jelas dan spesifik aksi.
