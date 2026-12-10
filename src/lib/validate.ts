import { sectionsFor } from "./prompts";

export type CheckKey =
  | "sections_complete"
  | "criteria_present"
  | "no_empty_sections"
  | "questions_max5"
  | "opinion_words"
  | "source_leakage"
  | "change_checks";

export interface Check {
  key: CheckKey;
  status: "pass" | "warning" | "fail";
  detail: Record<string, unknown>;
}

const OPINION_WORDS = ["mudah", "cepat", "user-friendly", "simpel", "sangat", "optimal"];
const OPINION_WORDS_EN = ["easy", "fast", "user-friendly", "simple", "optimal", "seamless"];

/** Parse PRD jadi section: heading (dengan nomor) -> isi. Mengenali heading ID dan EN. */
export function parseSections(md: string): { heading: string; body: string; line: number }[] {
  const lines = md.split(/\r?\n/);
  const out: { heading: string; body: string; line: number }[] = [];
  let cur: { heading: string; body: string[]; line: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^##\s+(\d+)\.\s+(.+)$/);
    if (m) {
      if (cur) out.push({ heading: cur.heading, body: cur.body.join("\n").trim(), line: cur.line });
      cur = { heading: m[2].trim(), body: [], line: i + 1 };
    } else if (cur) {
      cur.body.push(lines[i]);
    }
  }
  if (cur) out.push({ heading: cur.heading, body: cur.body.join("\n").trim(), line: cur.line });
  return out;
}

/** Validasi PRD PERUBAHAN — struktur ringkas 9 section, bukan PRD produk penuh. */
export function validateChangePrd(md: string, lang: string, sourceProjectName?: string | null): Check[] {
  const id = lang !== "en";
  const checks: Check[] = [];
  const sections = parseSections(md);
  const wanted = id
    ? ["Ringkasan Perubahan", "Perilaku Saat Ini", "Tujuan", "Non-Goals", "Wajib Tidak Berubah", "User Stories", "Edge Cases", "Review Flags", "Pertanyaan Terbuka"]
    : ["Change Summary", "Current Behaviour", "Goals", "Non-Goals", "Must Not Change", "User Stories", "Edge Cases", "Review Flags", "Open Questions"];
  const missing = wanted.filter((w) => !sections.find((s) => s.heading.toLowerCase().includes(w.toLowerCase())));
  checks.push({ key: "change_checks", status: missing.length ? "fail" : "pass", detail: { missing, found: sections.length } });

  // acceptance criteria Given/When/Then checkable (boleh plain atau bold: "1. Given", "- **Given**")
  const gwt = (md.match(/(^|\n)\s*(?:\d+[.)]\s*|[-*]\s*)?(?:\*\*)?(?:Given|Diberikan)(?:\*\*)?/gi) ?? []).length;
  checks.push({ key: "criteria_present", status: gwt >= 1 ? "pass" : "fail", detail: { count: gwt, format: "given-when-then" } });

  // review flags ada
  const flags = (md.match(/Safe|Aman|Needs review|Perlu review|Blocked|Terblokir/gi) ?? []).length;
  checks.push({ key: "no_empty_sections", status: flags >= 1 ? "pass" : "warning", detail: { flags, note: id ? "klasifikasi review" : "review classification" } });

  // kebocoran nama sumber (untuk module di aplikasi induk, menyebut induk itu wajar — warning saja)
  if (sourceProjectName) {
    const leak = md.includes(sourceProjectName);
    checks.push({ key: "source_leakage", status: leak ? "warning" : "pass", detail: { source: sourceProjectName, leaked: leak } });
  }

  return checks;
}

function findSection(md: string, name: string) {
  return parseSections(md).find((s) => s.heading.toLowerCase().includes(name.toLowerCase()));
}

export function validatePrd(md: string, lang: string, sourceProjectName?: string | null): Check[] {
  const checks: Check[] = [];
  const wanted = sectionsFor(lang);
  const parsed = parseSections(md);
  const foundHeads = parsed.map((s) => s.heading.toLowerCase());

  // 1. kelengkapan 15 section (match pada kata kunci, toleran terhadap varian heading)
  const missing = wanted.filter((w) => {
    const key = w.split(/[(&]/)[0].trim().toLowerCase(); // kata utama sebelum tanda kurung/&
    return !foundHeads.some((h) => h.includes(key) || key.includes(h));
  });
  checks.push({
    key: "sections_complete",
    status: missing.length ? "fail" : "pass",
    detail: { missing, found: parsed.length },
  });

  // 2. acceptance criteria (checkbox list) ada di section Fitur/User Stories
  const feat = findSection(md, lang === "en" ? "Features" : "Fitur");
  const criteriaCount = feat ? (feat.body.match(/^\s*[-*]\s*\[.\]/gm) ?? []).length : 0;
  checks.push({
    key: "criteria_present",
    status: criteriaCount === 0 ? "fail" : "pass",
    detail: { count: criteriaCount, section_line: feat?.line ?? null },
  });

  // 3. section kosong
  const empty = parsed.filter((s) => !s.body).map((s) => s.heading);
  checks.push({
    key: "no_empty_sections",
    status: empty.length ? "warning" : "pass",
    detail: { empty, lines: parsed.filter((s) => !s.body).map((s) => s.line) },
  });

  // 4. pertanyaan terbuka ≤ 5 (section terakhir; jika sudah "Asumsi & Keputusan" → pass)
  const lastSec = parsed[parsed.length - 1];
  const qItems = lastSec ? (lastSec.body.match(/^\s*\d+[.)]\s+/gm) ?? []).length : 0;
  const isAssumptions = lastSec ? /asumsi|assumption/i.test(lastSec.heading) : false;
  checks.push({
    key: "questions_max5",
    status: isAssumptions || qItems <= 5 ? "pass" : "warning",
    detail: { open_questions: qItems, closed_as_assumptions: isAssumptions, section_line: lastSec?.line ?? null },
  });

  // 5. deteksi opini pada acceptance criteria
  const opinions: string[] = [];
  const critText = [feat, findSection(md, "Stories")].map((s) => s?.body ?? "").join("\n");
  const critLines = critText.split("\n").filter((l) => /^\s*[-*]\s*\[.\]/.test(l));
  for (const line of critLines) {
    const lower = line.toLowerCase();
    const bad = (lang === "en" ? OPINION_WORDS_EN : OPINION_WORDS).filter((w) => lower.includes(w));
    if (bad.length) opinions.push(`${line.trim().slice(0, 80)} → ${bad.join(", ")}`);
  }
  checks.push({
    key: "opinion_words",
    status: opinions.length ? "warning" : "pass",
    detail: { count: opinions.length, samples: opinions.slice(0, 5) },
  });

  // 6. kebocoran nama proyek sumber (clone)
  if (sourceProjectName) {
    const leak = md.includes(sourceProjectName);
    checks.push({
      key: "source_leakage",
      status: leak ? "warning" : "pass",
      detail: { source: sourceProjectName, leaked: leak },
    });
  }

  return checks;
}
