import { parseSections } from "@/lib/validate";

/**
 * Ekstrak tasks.md berurutan (Spec-Driven Development) secara deterministik dari PRD aktif
 * agar siap dipakai oleh Cursor, Claude Code, atau GitHub Spec Kit.
 */
export function generateTasksMd(opts: {
  projectName: string;
  slug: string;
  versionNo: number;
  language: string;
  prdMd: string;
}): string {
  const en = opts.language === "en";
  const sections = parseSections(opts.prdMd);

  const find = (re: RegExp) => sections.find((s) => re.test(s.heading));
  const dataSec = find(/struktur data|data structure|perubahan struktur data/i);
  const apiSec = find(/api|kontrak/i);
  const uiSec = find(/halaman|alur ui|pages|ui flow/i);
  const featSec = find(/fitur|feature|kebutuhan fungsional|functional requirement|user stories/i);
  const mileSec = find(/milestone|urutan/i);

  const reqLines: string[] = [];
  if (featSec) {
    for (const line of featSec.body.split(/\r?\n/)) {
      const m = line.match(/\b((?:F|REQ|US|AC)-\d{1,3})\b([^\n]*)/);
      if (m) {
        const clean = line.replace(/^[-*#\s]+/, "").replace(/\*\*/g, "").trim();
        if (clean.length > 5 && !reqLines.includes(clean)) reqLines.push(clean);
      }
    }
  }

  const cmds = Array.from(
    new Set(
      opts.prdMd.match(/`(?:npm|pnpm|yarn|bun|npx|pytest|go test|cargo test|playwright|vitest|jest)[^`\n]{1,80}`/gi) ?? []
    )
  );

  let seq = 1;
  const tId = () => `T-${String(seq++).padStart(2, "0")}`;

  const lines: string[] = [
    `# tasks.md — ${opts.projectName}`,
    ``,
    `> ${en ? "Generated from" : "Dibuat dari"} \`prd-${opts.slug}.md\` (v${opts.versionNo}). ${
      en
        ? "Execute tasks sequentially; check each box only after verification passes."
        : "Eksekusi berurutan; centang hanya setelah verifikasi lulus."
    }`,
    ``,
    `## Phase 1: ${en ? "Foundation, Data Schema & Contracts" : "Fondasi, Skema Data & Kontrak"}`,
    `- [ ] **${tId()}** ${en ? "Read repo contracts (`AGENTS.md` / `CLAUDE.md` / `DESIGN.md`) and lock scope boundaries." : "Baca kontrak repo (`AGENTS.md` / `CLAUDE.md` / `DESIGN.md`) dan kunci batas scope (`Non-Goals` / `Wajib Tidak Berubah`)."}`,
    ...(dataSec
      ? [`- [ ] **${tId()}** ${en ? `Implement data schema & migrations from section "${dataSec.heading}".` : `Implementasikan skema data & migrasi dari section "${dataSec.heading}".`}`]
      : []),
    ...(apiSec
      ? [`- [ ] **${tId()}** ${en ? `Implement API routes / contracts & error codes from section "${apiSec.heading}".` : `Implementasikan endpoint API / kontrak & error codes dari section "${apiSec.heading}".`}`]
      : []),
    ``,
    `## Phase 2: ${en ? "Core Features & UI Flows" : "Fitur Inti & Alur UI"}`,
    ...(uiSec
      ? [`- [ ] **${tId()}** ${en ? `Build UI pages & 5 states (empty, loading, error, success, disabled) per "${uiSec.heading}".` : `Bangun halaman UI & 5 state (empty, loading, error, success, disabled) sesuai "${uiSec.heading}".`}`]
      : []),
    ...(reqLines.length
      ? reqLines.slice(0, 25).map((r) => `- [ ] **${tId()}** ${r}`)
      : [`- [ ] **${tId()}** ${en ? "Implement all P0 functional requirements and acceptance criteria." : "Implementasikan seluruh requirement P0 dan acceptance criteria."}`]),
    ``,
    `## Phase 3: ${en ? "Milestones & Executable Verification" : "Milestone & Verifikasi Executable"}`,
    ...(mileSec
      ? [`- [ ] **${tId()}** ${en ? `Verify milestone order & edge cases from "${mileSec.heading}".` : `Verifikasi urutan milestone & edge cases dari "${mileSec.heading}".`}`]
      : []),
    ...(cmds.length
      ? cmds.map((c) => `- [ ] **${tId()}** ${en ? `Run verification command:` : `Jalankan perintah verifikasi:`} ${c}`)
      : [
          `- [ ] **${tId()}** ${en ? "Run typecheck, linter, and build (`npx tsc --noEmit`, `npm run lint`, `npm run build`)." : "Jalankan typecheck, linter, dan build (`npx tsc --noEmit`, `npm run lint`, `npm run build`)."}`,
        ]),
    ``,
  ];

  return lines.join("\n");
}
