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
