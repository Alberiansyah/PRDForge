import { PrdKind, normalizeKind, sectionsFor } from "./prompts";

export type CheckKey =
  | "sections_complete"
  | "criteria_present"
  | "no_empty_sections"
  | "questions_max5"
  | "opinion_words"
  | "source_leakage"
  | "diagrams_present"
  | "req_ids_present"
  | "ui_states_present"
  | "feature_checks"
  | "change_checks"
  | "design_sections"
  | "design_tokens"
  | "design_states"
  | "design_antislop"
  | "env_vars_present"
  | "deployment_topology_present"
  | "seed_data_present";

export interface Check {
  key: CheckKey;
  status: "pass" | "warning" | "fail";
  detail: Record<string, unknown>;
}

const OPINION_WORDS = ["mudah", "cepat", "user-friendly", "simpel", "sangat", "optimal"];
const OPINION_WORDS_EN = ["easy", "fast", "user-friendly", "simple", "optimal", "seamless"];

/** Parse PRD jadi section: heading (dengan nomor, atau "## Asumsi & Keputusan") -> isi. */
export function parseSections(md: string): { heading: string; number: number | null; body: string; line: number }[] {
  const lines = md.split(/\r?\n/);
  const out: { heading: string; number: number | null; body: string; line: number }[] = [];
  let cur: { heading: string; number: number | null; body: string[]; line: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^##\s+(?:(\d+)\.\s+)?(.+)$/);
    if (m && (m[1] || /asumsi|assumption/i.test(m[2]))) {
      if (cur) out.push({ heading: cur.heading, number: cur.number, body: cur.body.join("\n").trim(), line: cur.line });
      cur = { heading: m[2].trim(), number: m[1] ? Number(m[1]) : null, body: [], line: i + 1 };
    } else if (cur) {
      cur.body.push(lines[i]);
    }
  }
  if (cur) out.push({ heading: cur.heading, number: cur.number, body: cur.body.join("\n").trim(), line: cur.line });
  return out;
}

function findSection(sections: ReturnType<typeof parseSections>, pattern: RegExp) {
  return sections.find((s) => pattern.test(s.heading));
}

function countOpinionLines(critText: string, lang: string): string[] {
  const opinions: string[] = [];
  const lines = critText.split("\n").filter((l) => /^\s*(?:[-*]\s*\[.\]|(?:\d+[.)]|[-*])\s*(?:\*\*)?(?:Given|Diberikan))/i.test(l));
  const words = lang === "en" ? OPINION_WORDS_EN : OPINION_WORDS;
  for (const line of lines) {
    const lower = line.toLowerCase();
    const bad = words.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(lower));
    if (bad.length) opinions.push(`${line.trim().slice(0, 80)} → ${bad.join(", ")}`);
  }
  return opinions;
}

function countOpenQuestions(lastSec: { heading: string; body: string } | undefined, onlyQuestionMark = false): {
  count: number;
  isAssumptions: boolean;
} {
  if (!lastSec) return { count: 0, isAssumptions: false };
  const isAssumptions = /asumsi|assumption/i.test(lastSec.heading);
  if (isAssumptions) return { count: 0, isAssumptions: true };
  const lines = lastSec.body.split("\n");
  const count = lines.filter((l) => {
    if (!/^\s*\d+[.)]\s+/.test(l)) return false;
    if (/tidak ada|none\b/i.test(l)) return false;
    if (onlyQuestionMark) return l.includes("?");
    return true;
  }).length;
  return { count, isAssumptions: false };
}

function countCriteria(md: string, sections: ReturnType<typeof parseSections>): { checkboxes: number; gwt: number; total: number; line: number | null } {
  const feat = findSection(sections, /fitur|feature|kebutuhan fungsional|functional requirement|user stories/i);
  const scopeText = sections
    .filter((s) => /fitur|feature|kebutuhan fungsional|functional requirement|user stories|acceptance/i.test(s.heading))
    .map((s) => s.body)
    .join("\n") || md;
  const checkboxes = (scopeText.match(/^\s*[-*]\s*\[.\]/gm) ?? []).length;
  const gwt = (scopeText.match(/(^|\n)\s*(?:\d+[.)]\s*|[-*]\s*)?(?:\*\*)?(?:Given|Diberikan)(?:\*\*)?/gi) ?? []).length;
  return { checkboxes, gwt, total: checkboxes + gwt, line: feat?.line ?? null };
}

function checkMermaidDiagrams(md: string): { count: number; types: string[] } {
  const blocks = Array.from(md.matchAll(/```mermaid\s*\r?\n([\s\S]*?)```/gi));
  const types = blocks.map((b) => {
    const first = b[1].trim().split(/\s+/)[0] || "diagram";
    return first;
  });
  return { count: blocks.length, types };
}

function checkReqIds(md: string): number {
  const ids = md.match(/\b(?:F|REQ|US|AC)-\d{1,3}\b/g) ?? [];
  return new Set(ids).size;
}

function checkUiStates(sections: ReturnType<typeof parseSections>): { found: string[]; missing: string[] } {
  const uiSec = findSection(sections, /halaman|alur ui|pages|ui flow|integrasi halaman|page integration/i);
  const text = (uiSec?.body ?? "").toLowerCase();
  const states = [
    { key: "empty", re: /\bempty\b|kosong/ },
    { key: "loading", re: /\bloading\b|memuat|skeleton/ },
    { key: "error", re: /\berror\b|gagal/ },
  ];
  const found = states.filter((s) => s.re.test(text)).map((s) => s.key);
  const missing = states.filter((s) => !s.re.test(text)).map((s) => s.key);
  return { found, missing };
}

const READINESS_PATTERNS = {
  env_vars_present: /\b(?:environment\s+variables?|env\s+vars?|database_url)\b|\.env\b/i,
  deployment_topology_present: /\b(?:deployment|deploy|dockerfile|docker|ci\/cd|coolify|vercel|vps|dns|subdomain)\b/i,
  seed_data_present: /\b(?:seed\s+data|data\s+seed|akun\s+demo|demo\s+account|data\s+awal|fixture)\b/i,
} as const;

type ReadinessKey = keyof typeof READINESS_PATTERNS;

function readinessCheck(md: string, key: ReadinessKey): Check {
  const matched = READINESS_PATTERNS[key].test(md);
  return {
    key,
    status: matched ? "pass" : "warning",
    detail: { matched, note: matched ? "terdeteksi di PRD" : "belum ada — tambahkan sub-bagian kesiapan produksi (tidak menggagalkan PRD lama)" },
  };
}

function readinessCoverage(md: string): number {
  const keys = Object.keys(READINESS_PATTERNS) as ReadinessKey[];
  const present = keys.filter((k) => READINESS_PATTERNS[k].test(md)).length;
  return Math.round((present / keys.length) * 100);
}

/** Validasi PRD PERUBAHAN KECIL — struktur ringkas 9 section. */
export function validateChangePrd(md: string, lang: string): Check[] {
  const id = lang !== "en";
  const checks: Check[] = [];
  const sections = parseSections(md);
  const wanted = sectionsFor(lang, "change");
  const foundHeads = sections.map((s) => s.heading.toLowerCase());

  const missing = wanted.filter((w, idx) => {
    const key = w.split(/[(&]/)[0].trim().toLowerCase();
    const isLast = idx === wanted.length - 1;
    return !foundHeads.some(
      (h) => h.includes(key) || key.includes(h) || (isLast && /asumsi|assumption/i.test(h))
    );
  });
  checks.push({ key: "change_checks", status: missing.length ? "fail" : "pass", detail: { missing, found: sections.length } });

  const crit = countCriteria(md, sections);
  checks.push({ key: "criteria_present", status: crit.total >= 1 ? "pass" : "fail", detail: { count: crit.total, gwt: crit.gwt, checkboxes: crit.checkboxes, format: "given-when-then" } });

  const flags = (md.match(/Safe|Aman|Needs review|Perlu review|Blocked|Terblokir/gi) ?? []).length;
  const empty = sections.filter((s) => !s.body).map((s) => s.heading);
  checks.push({
    key: "no_empty_sections",
    status: empty.length || flags < 1 ? "warning" : "pass",
    detail: { empty, flags, note: id ? "review flags & kelengkapan isi" : "review flags & content" },
  });

  const lastSec = sections[sections.length - 1];
  const oq = countOpenQuestions(lastSec);
  checks.push({
    key: "questions_max5",
    status: oq.isAssumptions || oq.count <= 5 ? "pass" : "warning",
    detail: { open_questions: oq.count, closed_as_assumptions: oq.isAssumptions, section_line: lastSec?.line ?? null },
  });

  const opinions = countOpinionLines(md, lang);
  checks.push({ key: "opinion_words", status: opinions.length ? "warning" : "pass", detail: { count: opinions.length, samples: opinions.slice(0, 5) } });

  return checks;
}

/** Validasi PRD PENAMBAHAN FITUR / MODUL BARU — struktur 11 section. */
export function validateFeaturePrd(md: string, lang: string): Check[] {
  const checks: Check[] = [];
  const sections = parseSections(md);
  const wanted = sectionsFor(lang, "feature");
  const foundHeads = sections.map((s) => s.heading.toLowerCase());

  const missing = wanted.filter((w, idx) => {
    const key = w.split(/[(&,]/)[0].trim().toLowerCase();
    const isLast = idx === wanted.length - 1;
    return !foundHeads.some(
      (h) => h.includes(key) || key.includes(h) || (isLast && /asumsi|assumption|pertanyaan terbuka|open questions/i.test(h))
    );
  });
  checks.push({ key: "feature_checks", status: missing.length ? "fail" : "pass", detail: { missing, found: sections.length } });

  const crit = countCriteria(md, sections);
  checks.push({ key: "criteria_present", status: crit.total >= 1 ? "pass" : "fail", detail: { count: crit.total, checkboxes: crit.checkboxes, gwt: crit.gwt, section_line: crit.line } });

  const empty = sections.filter((s) => !s.body).map((s) => s.heading);
  const flags = (md.match(/Safe|Aman|Needs review|Perlu review|Blocked|Terblokir/gi) ?? []).length;
  checks.push({
    key: "no_empty_sections",
    status: empty.length || flags < 1 ? "warning" : "pass",
    detail: { empty, flags },
  });

  const diag = checkMermaidDiagrams(md);
  checks.push({ key: "diagrams_present", status: diag.count >= 1 ? "pass" : "warning", detail: diag });

  const reqIds = checkReqIds(md);
  checks.push({ key: "req_ids_present", status: reqIds >= 1 ? "pass" : "warning", detail: { unique_ids: reqIds } });

  const uiStates = checkUiStates(sections);
  checks.push({ key: "ui_states_present", status: uiStates.missing.length === 0 ? "pass" : "warning", detail: uiStates });

  const lastSec = sections[sections.length - 1];
  const oq = countOpenQuestions(lastSec, true);
  checks.push({
    key: "questions_max5",
    status: oq.isAssumptions || oq.count <= 5 ? "pass" : "warning",
    detail: { open_questions: oq.count, closed_as_assumptions: oq.isAssumptions, section_line: lastSec?.line ?? null },
  });

  const opinions = countOpinionLines(md, lang);
  checks.push({ key: "opinion_words", status: opinions.length ? "warning" : "pass", detail: { count: opinions.length, samples: opinions.slice(0, 5) } });

  // kesiapan produksi (warning, bukan fail, agar PRD lama tetap lolos)
  checks.push(readinessCheck(md, "env_vars_present"));
  checks.push(readinessCheck(md, "deployment_topology_present"));

  return checks;
}

/** Validasi PRD PRODUK BARU — struktur 15 section. */
export function validatePrd(md: string, lang: string, sourceProjectName?: string | null): Check[] {
  const checks: Check[] = [];
  const wanted = sectionsFor(lang, "new");
  const parsed = parseSections(md);
  const foundHeads = parsed.map((s) => s.heading.toLowerCase());

  // 1. kelengkapan 15 section (section 15 boleh sudah berubah menjadi "Asumsi & Keputusan" / "Assumptions & Decisions")
  const missing = wanted.filter((w, idx) => {
    const key = w.split(/[(&]/)[0].trim().toLowerCase();
    const isLast = idx === wanted.length - 1;
    return !foundHeads.some(
      (h) => (h.length >= 3 && (h.includes(key) || key.includes(h))) || (isLast && /asumsi|assumption/i.test(h))
    );
  });
  checks.push({
    key: "sections_complete",
    status: missing.length ? "fail" : "pass",
    detail: { missing, found: parsed.length },
  });

  // 2. acceptance criteria (checkbox list atau Given/When/Then) ada di section Fitur / User Stories
  const crit = countCriteria(md, parsed);
  checks.push({
    key: "criteria_present",
    status: crit.total === 0 ? "fail" : "pass",
    detail: { count: crit.total, checkboxes: crit.checkboxes, gwt: crit.gwt, section_line: crit.line },
  });

  // 3. section kosong
  const empty = parsed.filter((s) => !s.body).map((s) => s.heading);
  checks.push({
    key: "no_empty_sections",
    status: empty.length ? "warning" : "pass",
    detail: { empty, lines: parsed.filter((s) => !s.body).map((s) => s.line) },
  });

  // 4. diagram Mermaid (ERD / Sequence / Flowchart)
  const diag = checkMermaidDiagrams(md);
  checks.push({
    key: "diagrams_present",
    status: diag.count >= 2 ? "pass" : diag.count === 1 ? "warning" : "fail",
    detail: diag,
  });

  // 5. requirement IDs (F-01, US-01, REQ-01)
  const reqIds = checkReqIds(md);
  checks.push({
    key: "req_ids_present",
    status: reqIds >= 2 ? "pass" : "warning",
    detail: { unique_ids: reqIds },
  });

  // 6. UI states (empty, loading, error) di Halaman & Alur UI
  const uiStates = checkUiStates(parsed);
  checks.push({
    key: "ui_states_present",
    status: uiStates.missing.length === 0 ? "pass" : "warning",
    detail: uiStates,
  });

  // 7. pertanyaan terbuka ≤ 5 (section terakhir; jika sudah "Asumsi & Keputusan" → pass)
  const lastSec = parsed.find((s) => s.number === 15) ?? parsed[parsed.length - 1];
  const oq = countOpenQuestions(lastSec);
  checks.push({
    key: "questions_max5",
    status: oq.isAssumptions || oq.count <= 5 ? "pass" : "warning",
    detail: { open_questions: oq.count, closed_as_assumptions: oq.isAssumptions, section_line: lastSec?.line ?? null },
  });

  // 8. deteksi opini pada acceptance criteria
  const critText = parsed
    .filter((s) => /fitur|feature|stories/i.test(s.heading))
    .map((s) => s.body)
    .join("\n");
  const opinions = countOpinionLines(critText || md, lang);
  checks.push({
    key: "opinion_words",
    status: opinions.length ? "warning" : "pass",
    detail: { count: opinions.length, samples: opinions.slice(0, 5) },
  });

  // 9. kebocoran nama proyek sumber (khusus clone produk baru terpisah)
  if (sourceProjectName) {
    const leak = md.toLowerCase().includes(sourceProjectName.toLowerCase());
    checks.push({
      key: "source_leakage",
      status: leak ? "warning" : "pass",
      detail: { source: sourceProjectName, leaked: leak },
    });
  }

  // 10-12. kesiapan produksi (warning, bukan fail, agar PRD lama tetap lolos)
  checks.push(readinessCheck(md, "env_vars_present"));
  checks.push(readinessCheck(md, "deployment_topology_present"));
  checks.push(readinessCheck(md, "seed_data_present"));

  return checks;
}

/** Dispatcher validasi otomatis sesuai jenis PRD ("new" | "feature" | "change"). */
export function validateByKind(
  md: string,
  lang: string,
  kind?: string | null,
  sourceProjectName?: string | null
): Check[] {
  const k: PrdKind = normalizeKind(kind);
  if (k === "change") return validateChangePrd(md, lang);
  if (k === "feature") return validateFeaturePrd(md, lang);
  return validatePrd(md, lang, sourceProjectName);
}

/** Validasi kualitas DESIGN.md agar bebas AI Slop dan memiliki token + 5 states lengkap. */
export function validateDesignMd(md: string): Check[] {
  const lower = md.toLowerCase();
  const requiredHeads = [
    { key: "visual", re: /arah visual|visual direction|prinsip/i },
    { key: "layout", re: /layout|navigasi|navigation/i },
    { key: "tokens", re: /token/i },
    { key: "typography", re: /tipografi|typography/i },
    { key: "screens", re: /blueprint|halaman|screen/i },
    { key: "components", re: /komponen|component/i },
    { key: "states", re: /state matrix|states/i },
    { key: "antislop", re: /anti-?slop|anti-?ai-?slop/i },
  ];
  const headings = Array.from(md.matchAll(/^##\s+(.+)$/gm)).map((m) => m[1]);
  const missingHeads = requiredHeads.filter((r) => !headings.some((h) => r.re.test(h))).map((r) => r.key);

  const cssVars = new Set(md.match(/--[a-z0-9-]{2,}/gi) ?? []).size;
  const hexColors = new Set(md.match(/#[0-9a-f]{3,8}\b/gi) ?? []).size;

  const statesNeeded = [
    { key: "empty", re: /\bempty\b|kosong/ },
    { key: "loading", re: /\bloading\b|skeleton/ },
    { key: "error", re: /\berror\b|gagal/ },
    { key: "success", re: /\bsuccess\b|sukses|berhasil/ },
    { key: "disabled", re: /\bdisabled\b|nonaktif/ },
  ];
  const missingStates = statesNeeded.filter((s) => !s.re.test(lower)).map((s) => s.key);
  const has390 = /390\s*px/i.test(md);

  return [
    { key: "design_sections", status: missingHeads.length === 0 ? "pass" : "warning", detail: { missing: missingHeads, found: headings.length } },
    { key: "design_tokens", status: cssVars >= 6 && hexColors >= 4 ? "pass" : "warning", detail: { css_vars: cssVars, hex_colors: hexColors } },
    { key: "design_states", status: missingStates.length === 0 ? "pass" : "warning", detail: { missing: missingStates } },
    { key: "design_antislop", status: has390 && /anti-?slop|gradient|emoji/i.test(lower) ? "pass" : "warning", detail: { mobile_390px: has390 } },
  ];
}

export interface PrdQualityMetrics {
  testabilityRatio: number;
  ambiguityIndex: number;
  nonGoalCoverage: boolean;
  executableChecksCount: number;
  readinessCoverage: number;
  qualityScore: number;
}

/** Hitung metrik kualitas AI-Ready PRD (Testability Ratio, Ambiguity Index, Non-Goal Coverage, Executable Checks). */
export function computePrdMetrics(md: string, lang: string): PrdQualityMetrics {
  const sections = parseSections(md);
  const crit = countCriteria(md, sections);
  const reqIds = checkReqIds(md);
  const testabilityRatio = reqIds > 0 ? Math.min(100, Math.round((crit.total / reqIds) * 100)) : crit.total > 0 ? 100 : 0;

  const words = md.trim().split(/\s+/).filter(Boolean);
  const opinionWords = lang === "en" ? OPINION_WORDS_EN : OPINION_WORDS;
  const opinionMatches = opinionWords.reduce((acc, w) => {
    const m = md.match(new RegExp(`\\b${w}\\b`, "gi"));
    return acc + (m ? m.length : 0);
  }, 0);
  const ambiguityIndex = words.length > 0 ? Number(((opinionMatches / words.length) * 100).toFixed(2)) : 0;

  const nonGoalSec = findSection(sections, /non-?goals|scope out|wajib tidak berubah|must not change/i);
  const nonGoalCoverage = Boolean(nonGoalSec && nonGoalSec.body.trim().length > 10);

  const cmdMatches = md.match(/`(?:npm|pnpm|yarn|bun|npx|pytest|go test|cargo test|playwright|vitest|jest)[^`\n]{1,80}`/gi) ?? [];
  const executableChecksCount = new Set(cmdMatches).size;

  const readiness = readinessCoverage(md);

  let score = 0;
  score += Math.round((testabilityRatio / 100) * 35);
  score += ambiguityIndex === 0 ? 20 : ambiguityIndex <= 0.2 ? 12 : 4;
  score += nonGoalCoverage ? 15 : 0;
  score += executableChecksCount >= 2 ? 15 : executableChecksCount === 1 ? 8 : 0;
  score += Math.round((readiness / 100) * 15);

  return {
    testabilityRatio,
    ambiguityIndex,
    nonGoalCoverage,
    executableChecksCount,
    readinessCoverage: readiness,
    qualityScore: Math.min(100, score),
  };
}
