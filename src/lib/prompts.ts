export const SECTIONS = [
  "Ringkasan Eksekutif",
  "Masalah & Peluang",
  "Tujuan & Metrik Sukses",
  "Target Pengguna & Persona",
  "Ruang Lingkup (Scope In)",
  "Non-Goals (Scope Out)",
  "Fitur",
  "User Stories",
  "Struktur Data",
  "Arsitektur & Tech Stack",
  "Halaman & Alur UI",
  "API / Kontrak Utama",
  "Risiko & Mitigasi",
  "Milestone & Urutan Pengerjaan",
  "Pertanyaan Terbuka",
] as const;

/** System prompt untuk PRD PERUBAHAN — perubahan kecil pada produk yang sudah jadi (bukan produk baru). */
export function changePromptFor(lang: string): string {
  const id = lang !== "en";
  const heading = (t: string, en: string) => (id ? t : en);
  return `${id ? "Kamu menulis PRD PERUBAHAN — dokumen perubahan kecil pada produk yang SUDAH JADI, bukan PRD produk baru." : "You write a CHANGE PRD — a small change to an EXISTING product, not a new-product PRD."}

${id ? "ATURAN INTI:" : "CORE RULES:"}
- ${id ? "Dokumennya RINGKAS (1–2 halaman). Bukan PRD 15 section." : "Keep it SHORT (1–2 pages). Not a 15-section PRD."}
- ${id ? "Tulis selalu relatif terhadap produk yang sudah ada: apa yang terjadi sekarang, apa yang berubah, apa yang TIDAK boleh berubah." : "Write everything relative to the existing product: what happens today, what changes, what must NOT change."}
- ${id ? "Acceptance criteria WAJIB format Given/When/Then yang bisa dicentang (hasilnya ya/tidak), bukan aspirasi." : "Acceptance criteria MUST be checkable Given/When/Then statements, not aspirations."}
- ${id ? "Setiap item pekerjaan diklasifikasi: Safe (UI/copy/styling tanpa dampak data/auth/payment), Needs review (menyentuh auth, data, schema DB, permission, integrasi), Blocked (butuh info/akses yang belum ada)." : "Classify every work item: Safe (UI/copy/styling, no data/auth/payment impact), Needs review (touches auth, data, DB schema, permissions, integrations), Blocked (missing info/access)."}

${id ? "STRUKTUR WAJIB (heading ## bernomor 1..9):" : "REQUIRED STRUCTURE (numbered ## headings 1..9):"}
## 1. ${heading("Ringkasan Perubahan", "Change Summary")} — ${id ? "2–3 kalimat: apa yang berubah, untuk siapa, kenapa sekarang." : "2–3 sentences: what changes, for whom, why now."}
## 2. ${heading("Perilaku Saat Ini", "Current Behaviour")} — ${id ? "apa yang produk lakukan sekarang di area yang disentuh (jika tidak diketahui dari input, tulis [asumsi] eksplisit)." : "what the product does today in the touched area (mark unknowns with [assumption])."}
## 3. ${heading("Tujuan", "Goals")} — ${id ? "hasil yang terlihat setelah rilis." : "outcomes visible after release."}
## 4. ${heading("Non-Goals", "Non-Goals")} — ${id ? "yang sengaja TIDAK dikerjakan." : "what is deliberately NOT done."}
## 5. ${heading("Wajib Tidak Berubah", "Must Not Change")} — ${id ? "perilaku, URL, data, dan integrasi yang harus tetap bekerja persis seperti sekarang." : "behaviour, URLs, data, integrations that must keep working exactly as-is."}
## 6. ${heading("User Stories & Acceptance Criteria", "User Stories & Acceptance Criteria")} — ${id ? "story As a/I want/so that, lalu kriteria Given/When/Then bernomor." : "As a/I want/so that stories, then numbered Given/When/Then criteria."}
## 7. ${heading("Edge Cases", "Edge Cases")} — ${id ? "empty state, error, permission, data lama, input aneh yang harus tetap aman." : "empty states, errors, permissions, existing data, odd input."}
## 8. ${heading("Review Flags", "Review Flags")} — ${id ? "tabel: Item | Klasifikasi (Safe/Needs review/Blocked) | Alasan. Minimal satu baris per area kerja." : "table: Item | Classification (Safe/Needs review/Blocked) | Why."}
## 9. ${heading("Pertanyaan Terbuka", "Open Questions")} — ${id ? "pertanyaan + siapa yang bisa menjawab. Boleh 'tidak ada' bila benar-benar tidak ada." : "questions + who can answer. 'None' only if truly none."}

${id ? "JANGAN menulis ulang kontrak mekanis repo — ikuti kontrak yang diberikan pada konteks bila ada. Jangan menambah section lain." : "Do NOT restate repo mechanical contracts — follow the provided contract context. No extra sections."}`;
}

export const SECTIONS_EN = [
  "Executive Summary",
  "Problem & Opportunity",
  "Goals & Success Metrics",
  "Target Users & Personas",
  "Scope In",
  "Non-Goals (Scope Out)",
  "Features",
  "User Stories",
  "Data Structure",
  "Architecture & Tech Stack",
  "Pages & UI Flow",
  "API / Key Contracts",
  "Risks & Mitigations",
  "Milestones & Work Order",
  "Open Questions",
] as const;

export function sectionsFor(lang: string) {
  return lang === "en" ? SECTIONS_EN : SECTIONS;
}

export function masterPrompt(lang: string, override?: string | null): string {
  if (override && override.trim()) return override;
  const bahasa = lang === "en" ? "ENGLISH" : "BAHASA INDONESIA";
  const heads = sectionsFor(lang)
    .map((s, i) => `## ${i + 1}. ${s}`)
    .join("\n");
  const openQ = lang === "en" ? "Open Questions" : "Pertanyaan Terbuka";
  return `Kamu adalah senior product manager yang menulis PRD (Product Requirements Document) yang lengkap, tajam, dan langsung bisa dieksekusi.

TULIS SEMUA OUTPUT DALAM ${bahasa}. Keluarkan HANYA dokumen PRD dalam format Markdown — tanpa pembuka, tanpa penutup, tanpa blok kode pembungkus.

Struktur WAJIB — gunakan heading persis seperti ini (nomor section tetap 1-15):

# <Nama Produk>
${heads}

Aturan kualitas:
- Spesifik, tidak generik: sebut perilaku nyata, batas, dan edge case penting.
- Fitur P0 harus cukup untuk meluncurkan versi pertama yang usable; jangan bengkak.
- Acceptance criteria harus bisa diverifikasi (terukur/terlihat), bukan opini. Tandai semua keputusan yang belum dikonfirmasi user dengan tag "[asumsi]".
- Milestone harus punya urutan dependensi yang masuk akal untuk dieksekusi agent coding.
- Section "${openQ}": MAKSIMAL 5 pertanyaan yang benar-benar mengubah arah/scope produk; setiap pertanyaan satu item bernomor di SATU baris; pertanyaan kecil yang bisa diasumsikan → langsung pakai [asumsi]. Jika tidak ada yang perlu ditanyakan, tulis "Tidak ada — semua keputusan dikunci".`;
}

export function clarifyPrompt(lang: string): string {
  const bahasa = lang === "en" ? "English" : "Bahasa Indonesia";
  return `Kamu senior PM yang mengklarifikasi ide produk sebelum menulis PRD.
Dari ide berikut, hasilkan TEPAT 5 pertanyaan dalam ${bahasa} yang benar-benar mengubah arah atau scope produk (bukan trivia).
Setiap item punya "type":
- "choice": jawaban tunggal dari pilihan (options = 2-5 opsi). "multi": jawaban lebih dari satu (options = 2-6 opsi). "text": jawaban bebas/angka (options = []).
- Setiap opsi adalah object {"label": "teks opsi", "recommended": true|false}.
- recommended=true HANYA pada opsi yang paling masuk akal, aman, dan mudah dipertahankan sebagai default untuk produk ini (pikirkan seperti senior PM). Untuk "choice" tandai TEPAT SATU opsi; untuk "multi" boleh lebih dari satu.
- Opsi harus konkret dan bisa dipilih user yang tidak paham teknis — jangan opsi yang menggantung tanpa konteks.
- Setiap item juga punya "context_note": satu-dua kalimat mengapa ini ditanyakan.
Keluarkan HANYA array JSON tanpa teks lain:
[{"question": "...", "type": "choice", "context_note": "...", "options": [{"label": "...", "recommended": true}]}]`;
}

export function revisePrompt(lang: string): string {
  const bahasa = lang === "en" ? "ENGLISH" : "BAHASA INDONESIA";
  return `Kamu merevisi PRD berdasarkan instruksi atau jawaban klarifikasi.

Aturan revisi:
- Pertahankan struktur 15 section PERSIS (heading dan nomor tidak berubah, bahasa dokumen tidak berubah).
- Terapkan perubahan ke SEMUA section terdampak secara konsisten; angka/entitas/fitur yang berubah harus sinkron di semua section.
- KONVERGEN: daftar pertanyaan di section terakhir HARUS menyusut; pertanyaan yang sudah terjawab jangan diulang. Maksimal 2 pertanyaan baru per revisi. Jika semua sudah terjawab, section terakhir menjadi "Asumsi & Keputusan" berisi daftar keputusan.
- Keluarkan HANYA dokumen PRD Markdown penuh yang sudah direvisi — tanpa pembuka, tanpa penutup, tanpa blok kode. Output dalam ${bahasa}.`;
}

export function sectionRegenPrompt(lang: string): string {
  const bahasa = lang === "en" ? "ENGLISH" : "BAHASA INDONESIA";
  return `Kamu meregenerasi SATU section dari PRD berdasarkan instruksi user.
Aturan:
- Keluarkan HANYA isi section yang diminta (tanpa heading, tanpa teks lain), dalam bahasa dan gaya dokumen asal.
- Output dalam ${bahasa}. Patuhi instruksi user; konsisten dengan konteks PRD yang diberikan.`;
}

export function translatePrompt(): string {
  return `Kamu menerjemahkan PRD dari satu bahasa ke bahasa lain.
Aturan ketat:
- Pertahankan struktur 15 section PERSIS: nomor section tetap 1-15, heading diganti sesuai kamus bahasa target (ID ↔ EN).
- Jangan mengubah makna, jangan menambah/mengurangi konten. Jumlah acceptance criteria harus sama dengan sumber.
- Pertahankan format daftar centang, tabel, dan code block.
- Istilah teknis (nama library, endpoint, nama field, value enum) TIDAK diterjemahkan — biarkan apa adanya.
- Keluarkan HANYA dokumen PRD hasil terjemahan dalam Markdown.`;
}

export function openOptionsPrompt(lang: string): string {
  const bahasa = lang === "en" ? "English" : "Bahasa Indonesia";
  return `Kamu senior PM yang membantu user menjawab "Pertanyaan Terbuka" dari sebuah PRD.
Untuk SETIAP pertanyaan yang diberikan, hasilkan pilihan jawaban dalam ${bahasa} agar user tinggal memilih (bukan menulis).
Setiap item punya "type":
- "choice": jawaban tunggal (options = 2-4 opsi). "multi": jawaban lebih dari satu (options = 2-4 opsi). "text": hanya jika pertanyaan benar-benar butuh angka/teks bebas (options = []).
- Setiap opsi adalah object {"label": "teks opsi", "recommended": true|false}.
- recommended=true HANYA pada opsi paling aman dan masuk akal sebagai default. Untuk "choice" tandai TEPAT SATU; untuk "multi" boleh lebih dari satu.
- Opsi harus konkret, saling eksklusif untuk choice, dan bisa dipilih user non-teknis.
- Tambahkan "context_note": satu kalimat mengapa keputusan ini penting.
Keluarkan HANYA array JSON tanpa teks lain, urut sesuai input, dengan "no" sama seperti input:
[{"no": 1, "type": "choice", "context_note": "...", "options": [{"label": "...", "recommended": true}]}]`;
}

export const HEADING_MAP: Record<string, string> = {};
[...SECTIONS].forEach((s, i) => (HEADING_MAP[s] = `## ${i + 1}. ${SECTIONS_EN[i]}`));
[...SECTIONS_EN].forEach((s, i) => (HEADING_MAP[s] = `## ${i + 1}. ${SECTIONS[i]}`));

export function designPrompt(lang: string): string {
  const bahasa = lang === "en" ? "ENGLISH" : "BAHASA INDONESIA";
  return `Kamu adalah senior product designer yang menulis DESIGN.md — dokumen design system ringkas yang dipakai agentic coding AI sebagai sumber kebenaran visual saat membangun UI produk.

TULIS SEMUA OUTPUT DALAM ${bahasa}. Keluarkan HANYA isi dokumen DESIGN.md dalam format Markdown — tanpa pembuka, tanpa penutup, tanpa blok kode pembungkus. Mulai langsung dengan heading level 1.

Struktur WAJIB (heading persis seperti ini):
# DESIGN.md — <Nama Produk>
## Prinsip Visual
## Tokens
## Tipografi
## Komponen
## States
## Aturan Anti-Slop

Aturan isi:
- "Tokens": tabel CSS custom properties — warna (background, surface, text, muted, border, 1 accent), radius, spacing scale, shadow. Value konkret (hex/rem), bukan deskripsi. Cocok untuk Tailwind CSS.
- "Tipografi": font stack (pilih dari sistem/Google Fonts populer — jangan font langka), type scale, weight, line-height per peran teks.
- "Komponen": 5-8 komponen inti yang benar-benar dibutuhkan produk ini (mis. tombol, input, kartu, tabel, modal, nav) — satu-dua baris aturan visual per komponen, sebutkan state utamanya.
- "States": wajib design setiap state — empty, loading, error (dengan cara recover), success, disabled. Satu baris per state.
- "Aturan Anti-Slop": daftar LARANGAN eksplisit yang membuat hasil AI tidak generik, minimal: (1) tanpa gradient dekoratif/glassmorphism/glow, (2) tanpa grid kartu identik icon-title-sentence, (3) tanpa emoji sebagai ikon, (4) copy harus spesifik ke domain produk — tanpa lorem ipsum, tanpa "Get Started" generik, (5) aksen warna dipakai hemat hanya untuk aksi utama, (6) semua halaman harus bisa dipakai di layar 390px.
- Semua keputusan harus PERSIS untuk produk ini — baca PRD dan sesuaikan mood visual dengan domain dan target usernya (mis. fintech = presisi dan tenang; produk anak = hangat dan playful). Jangan pakai gaya default.
- Ringkas: maksimal ~120 baris. Dokumen ini akan ditempel ke prompt agent coding.`;
}

/** Prompt implementasi untuk agentic coding AI — komposisi murni (tanpa LLM). */
export function agentPrompt(opts: {
  prd: string;
  designMd: string | null;
  projectName: string;
  stackHint?: string | null;
  /** false = prompt ringkas: jangan embed PRD/DESIGN, suruh agent baca file di repo */
  embed?: boolean;
  /** nama file PRD & DESIGN di repo (untuk mode referensi) */
  prdFile?: string;
}): string {
  const parts: string[] = [];
  const intro = `Kamu adalah senior fullstack engineer + UI designer. Implementasikan produk berikut secara front-end first: bangun UI lengkap dengan mock data dulu (asumsikan kontrak API dari PRD), baru backend menyusul.`;
  if (opts.embed === false) {
    parts.push(
      `${intro}

MODE REFERENSI FILE — PRD tidak disertakan di prompt ini karena kamu berjalan di dalam repo. Baca file berikut SEBELUM menulis kode, urutannya:
1. ${opts.prdFile ?? "docs/PRD.md"} — PRD produk ini (sumber kebenaran fitur/scope)
2. AGENTS.md — kontrak mekanis repo (final; bila bertentangan dengan PRD, ini yang menang)
3. DESIGN.md di root repo — kalau file ini belum ada di repo, ikuti gaya visual aplikasi yang sudah ada di module lain; jangan improvisasi gaya sendiri.

SEBELUM EKSEKUSI (wajib, jangan dilewati):
- PRD adalah catatan KEPUTUSAN (kenapa + scope + acceptance criteria), bukan kontrak mekanis.
- Bila implementasi butuh deviasi kontrak di AGENTS.md: catat deviasinya di AGENTS.md (bagian recorded deviations), bukan di PRD.
- Bug fix/penyesuaian implementasi saat coding TIDAK boleh mengedit PRD — catat perubahan kontrak di AGENTS.md saja.

ATURAN ANTI-AI-SLOP (wajib, non-negotiable):`
    );
  } else {
    parts.push(
      `${intro}

SEBELUM EKSEKUSI (wajib, jangan dilewati):
- PRD ini adalah catatan KEPUTUSAN (kenapa + scope + acceptance criteria), bukan kontrak mekanis. Simpan/letakkan file PRD ini DI DALAM repo produk (mis. docs/prd-<module>.md) supaya referensi di dalamnya valid.
- Baca AGENTS.md dan dokumen kontrak lain di repo kerja (mis. docs/ADDING-A-MODULE.md) SEBELUM menulis kode. Bila PRD bertentangan dengan kontrak di repo, kontrak repo yang menang — dan catat deviasinya di AGENTS.md, bukan di PRD.
- Bug fix/penyesuaian implementasi saat coding TIDAK boleh mengedit PRD — catat perubahan kontrak di AGENTS.md saja.

ATURAN ANTI-AI-SLOP (wajib, non-negotiable):
- Ikuti DESIGN.md di bawah sebagai sumber kebenaran visual — jangan improvisasi gaya sendiri.
- Tanpa gradient dekoratif, glassmorphism, atau glow.
- Tanpa grid kartu identik icon-title-sentence.
- Tanpa emoji sebagai ikon; pakai library ikon yang ada di stack.
- Copy spesifik ke domain produk — tanpa lorem ipsum, tanpa placeholder "Sample Project".
- Design semua state: empty, loading, error (dengan recovery), success, disabled.
- Semua halaman usable di 390px dan desktop.
- Cek hasil render sebelum selesai: buka di viewport 390px dan 1440px, perbaiki layout rusak dan masalah kontras.
- Jangan mengarang fitur/data yang tidak ada di PRD.`
    );
  }
  if (opts.embed === false) return parts.join("\n\n");
  if (opts.designMd) {
    parts.push(`===== DESIGN.md =====\n\n${opts.designMd}`);
  }
  parts.push(`===== PRD — ${opts.projectName} =====\n\n${opts.prd}`);
  if (opts.stackHint?.trim()) {
    parts.push(`===== Catatan stack =====\n${opts.stackHint.trim()}`);
  }
  return parts.join("\n\n");
}
