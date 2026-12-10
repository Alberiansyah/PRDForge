import "server-only";
import { db } from "@/lib/db";
import { prdVersions, validationResults } from "@/lib/db/schema";
import { getLlmConfig, llmComplete } from "@/lib/llm";
import { masterPrompt, revisePrompt, sectionRegenPrompt, translatePrompt, HEADING_MAP, SECTIONS, SECTIONS_EN } from "@/lib/prompts";
import { validatePrd } from "@/lib/validate";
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

async function nextVersionNo(projectId: string): Promise<number> {
  const last = await latestVersion(projectId);
  return (last?.versionNo ?? 0) + 1;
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
  /** pra-hitung validasi (mis. PRD perubahan pakai validateChangePrd) — bila diabaikan, validatePrd dipakai */
  checks?: { key: string; status: string; detail: Record<string, unknown> }[];
}) {
  const versionNo = await nextVersionNo(opts.projectId);
  const id = uuid();
  db.insert(prdVersions)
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
  const checks = opts.checks ?? validatePrd(opts.contentMd, opts.language, opts.sourceProjectName ?? null);
  for (const c of checks) {
    db.insert(validationResults)
      .values({ id: uuid(), prdVersionId: id, checkKey: c.key, status: c.status, detail: c.detail })
      .run();
  }
  return { id, versionNo, checks };
}

export function masterPromptFor(lang: string, override?: string | null) {
  return masterPrompt(lang, override);
}

export { llmComplete, getLlmConfig, revisePrompt, sectionRegenPrompt, translatePrompt, HEADING_MAP, SECTIONS, SECTIONS_EN };
