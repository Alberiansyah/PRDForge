import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ideaRaw: text("idea_raw").notNull(),
  meta: text("meta", { mode: "json" }).$type<{ targetUser?: string; platform?: string; notes?: string; contractNote?: string; kind?: "new" | "feature" | "change"; designPreset?: string }>().default({}),
  outputLanguage: text("output_language").notNull().default("id"), // id | en
  status: text("status").notNull().default("ide"), // ide | klarifikasi | draft | final
  sourceProjectId: text("source_project_id"),
  cloneOptions: text("clone_options", { mode: "json" }).$type<{
    structure?: boolean; stack?: boolean; apiPatterns?: boolean; criteriaStyle?: boolean;
  } | null>(),
  exportCountPaste: integer("export_count_paste").notNull().default(0),
  exportCountCommit: integer("export_count_commit").notNull().default(0),
  designMd: text("design_md"), // DESIGN.md per proyek — token & aturan anti-slop, disusun LLM
  designMdModel: text("design_md_model"),
  designMdAt: integer("design_md_at"),
  repoPath: text("repo_path"), // path absolut repo target yang sudah direcon
  repoContextMd: text("repo_context_md"), // context pack hasil recon repo (tree + git log + file terpilih)
  repoContextAt: integer("repo_context_at"),
  repoContextStats: text("repo_context_stats", { mode: "json" }).$type<{ files?: number; chars?: number; truncated?: string[] } | null>(),
  createdAt: integer("created_at").notNull().$defaultFn(() => Date.now()),
  updatedAt: integer("updated_at").notNull().$defaultFn(() => Date.now()),
}, (t) => ({
  statusIdx: index("projects_status_idx").on(t.status),
  updatedIdx: index("projects_updated_idx").on(t.updatedAt),
  sourceIdx: index("projects_source_idx").on(t.sourceProjectId),
}));

export const clarifications = sqliteTable("clarifications", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  orderNo: integer("order_no").notNull(),
  question: text("question").notNull(),
  contextNote: text("context_note"),
  type: text("type").notNull().default("text"), // choice | multi | text
  options: text("options", { mode: "json" }).$type<{ label: string; recommended: boolean }[]>().default([]),
  answer: text("answer"),
  answeredAt: integer("answered_at"),
}, (t) => ({
  projectIdx: index("clarifications_project_idx").on(t.projectId),
}));

export const prdVersions = sqliteTable("prd_versions", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  versionNo: integer("version_no").notNull(),
  contentMd: text("content_md").notNull(),
  language: text("language").notNull().default("id"),
  trigger: text("trigger").notNull(), // generate | regenerate_section | translate | clone_adapt | manual_save | restore | revise
  triggerDetail: text("trigger_detail"),
  model: text("model"),
  masterPromptSnapshot: text("master_prompt_snapshot"),
  promptTokens: integer("prompt_tokens"),
  completionTokens: integer("completion_tokens"),
  createdAt: integer("created_at").notNull().$defaultFn(() => Date.now()),
}, (t) => ({
  projectVerIdx: index("prd_versions_project_ver_idx").on(t.projectId, t.versionNo),
}));

export const validationResults = sqliteTable("validation_results", {
  id: text("id").primaryKey(),
  prdVersionId: text("prd_version_id").notNull().references(() => prdVersions.id, { onDelete: "cascade" }),
  checkKey: text("check_key").notNull(), // sections_complete | criteria_present | no_empty_sections | questions_max5 | opinion_words | source_leakage
  status: text("status").notNull(), // pass | warning | fail
  detail: text("detail", { mode: "json" }).$type<Record<string, unknown>>().default({}),
}, (t) => ({
  versionIdx: index("validation_results_version_idx").on(t.prdVersionId),
}));

export const pagePrototypes = sqliteTable("page_prototypes", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  pageKey: text("page_key").notNull(),
  title: text("title").notNull(),
  route: text("route").default(""),
  summary: text("summary").default(""),
  htmlContent: text("html_content").default(""),
  lastInstruction: text("last_instruction"),
  versionNo: integer("version_no").notNull().default(0),
  model: text("model"),
  createdAt: integer("created_at").notNull().$defaultFn(() => Date.now()),
  updatedAt: integer("updated_at").notNull().$defaultFn(() => Date.now()),
}, (t) => ({
  projectKeyUq: uniqueIndex("page_prototypes_project_key_uq").on(t.projectId, t.pageKey),
  projectIdx: index("page_prototypes_project_idx").on(t.projectId),
}));

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  provider: text("provider").notNull().default("openai-compatible"), // openai-compatible (OmniRoute/official) | anthropic
  baseUrl: text("base_url"),
  apiKeyEncrypted: text("api_key_encrypted"),
  model: text("model").notNull().default("cmd/deepseek/deepseek-v4.1-flash"),
  reasoningEffort: text("reasoning_effort").notNull().default(""), // "" = default model | low | medium | high
  maxTokens: integer("max_tokens"), // null = default 179200 (175k biner); batas token respons streaming
  defaultOutputLanguage: text("default_output_language").notNull().default("id"),
  masterPromptOverride: text("master_prompt_override"),
  updatedAt: integer("updated_at").notNull().default(sql`(0)`),
});
