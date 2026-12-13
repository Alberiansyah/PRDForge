import "server-only";
import { db } from "@/lib/db";
import { projects, prdVersions, validationResults } from "@/lib/db/schema";
import { getLlmConfig, llmComplete } from "@/lib/llm";
import {
  masterPrompt,
  revisePrompt,
  sectionRegenPrompt,
  translatePrompt,
  HEADING_MAP,
  SECTIONS,
  SECTIONS_EN,
  normalizeKind,
} from "@/lib/prompts";
import { validateByKind, Check } from "@/lib/validate";
import { uuid } from "@/lib/crypto";
import { eq, desc } from "drizzle-orm";

export type Trigger = "generate" | "regenerate_section" | "translate" | "clone_adapt" | "manual_save" | "restore" | "revise" | "import";

export interface VersionRow {
  id: string;
  versionNo: number;
  language: string;
}

export async function latestVersion(projectId: string) {
  const rows = db
    .select()
    .from(prdVersions)
    .where(eq(prdVersions.projectId, projectId))
    .orderBy(desc(prdVersions.versionNo))
    .limit(1)
    .all();
  return rows[0] ?? null;
}

export async function saveVersion(opts: {
  projectId: string;
  contentMd: string;
  language: string;
  trigger: Trigger;
  triggerDetail?: string | null;
  model?: string | null;
  masterPromptSnapshot?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  sourceProjectName?: string | null;
  kind?: string | null;
  /** pra-hitung validasi (opsional) — bila diabaikan, otomatis pakai validateByKind sesuai kind proyek */
  checks?: Check[];
}) {
  const checksInput = opts.checks;
  return db.transaction((tx) => {
    const last = tx
      .select({ versionNo: prdVersions.versionNo })
      .from(prdVersions)
      .where(eq(prdVersions.projectId, opts.projectId))
      .orderBy(desc(prdVersions.versionNo))
      .limit(1)
      .get();
    const versionNo = (last?.versionNo ?? 0) + 1;
    const id = uuid();
    tx.insert(prdVersions)
      .values({
        id,
        projectId: opts.projectId,
        versionNo,
        contentMd: opts.contentMd,
        language: opts.language,
        trigger: opts.trigger,
        triggerDetail: opts.triggerDetail ?? null,
        model: opts.model ?? null,
        masterPromptSnapshot: opts.masterPromptSnapshot ?? null,
        promptTokens: opts.promptTokens ?? null,
        completionTokens: opts.completionTokens ?? null,
      })
      .run();

    let checks = checksInput;
    if (!checks) {
      const proj = tx
        .select({ meta: projects.meta, sourceProjectId: projects.sourceProjectId })
        .from(projects)
        .where(eq(projects.id, opts.projectId))
        .get();
      const kind = normalizeKind(opts.kind ?? proj?.meta?.kind);
      let srcName = opts.sourceProjectName ?? null;
      if (!srcName && kind === "new" && proj?.sourceProjectId) {
        srcName = tx.select({ name: projects.name }).from(projects).where(eq(projects.id, proj.sourceProjectId)).get()?.name ?? null;
      }
      checks = validateByKind(opts.contentMd, opts.language, kind, srcName);
    }

    for (const c of checks) {
      tx.insert(validationResults)
        .values({ id: uuid(), prdVersionId: id, checkKey: c.key, status: c.status, detail: c.detail })
        .run();
    }
    return { id, versionNo, checks };
  });
}

export function masterPromptFor(lang: string, override?: string | null) {
  return masterPrompt(lang, override);
}

export { llmComplete, getLlmConfig, revisePrompt, sectionRegenPrompt, translatePrompt, HEADING_MAP, SECTIONS, SECTIONS_EN };
