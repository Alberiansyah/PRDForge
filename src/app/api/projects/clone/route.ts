import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { uuid } from "@/lib/crypto";
import { eq } from "drizzle-orm";

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 48) || "proyek";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const sourceId = String(body.source_project_id ?? "");
  const idea = String(body.idea_raw ?? "").trim();
  if (idea.length < 20) {
    return NextResponse.json({ error: "Ide baru minimal 20 karakter" }, { status: 400 });
  }
  const src = db.select().from(projects).where(eq(projects.id, sourceId)).get();
  if (!src) return NextResponse.json({ error: "Proyek sumber tidak ditemukan" }, { status: 404 });

  const name = String(body.name ?? "").trim() || idea.split(/\s+/).slice(0, 8).join(" ");
  let slug = slugify(name);
  let i = 2;
  while (db.select().from(projects).where(eq(projects.slug, slug)).all().length) slug = `${slugify(name)}-${i++}`;

  const incomingMeta = (body.meta && typeof body.meta === "object" ? body.meta : {}) as Record<string, unknown>;
  const kind: "new" | "feature" | "change" =
    incomingMeta.kind === "change" || incomingMeta.kind === "feature" ? incomingMeta.kind : "new";
  const meta = {
    ...(typeof incomingMeta.targetUser === "string" ? { targetUser: incomingMeta.targetUser } : {}),
    ...(typeof incomingMeta.platform === "string" ? { platform: incomingMeta.platform } : {}),
    ...(typeof incomingMeta.notes === "string" ? { notes: incomingMeta.notes } : {}),
    ...(typeof incomingMeta.contractNote === "string" ? { contractNote: incomingMeta.contractNote } : {}),
    kind,
    ...(typeof incomingMeta.designPreset === "string"
      ? { designPreset: incomingMeta.designPreset }
      : kind !== "new" && src.meta?.designPreset
        ? { designPreset: src.meta.designPreset }
        : {}),
  };

  const id = uuid();
  db.insert(projects)
    .values({
      id,
      name,
      slug,
      ideaRaw: idea,
      meta,
      outputLanguage: body.output_language === "en" ? "en" : "id",
      sourceProjectId: src.id,
      cloneOptions:
        kind === "new"
          ? {
              structure: body.clone_options?.structure !== false,
              stack: body.clone_options?.stack !== false,
              apiPatterns: body.clone_options?.api_patterns !== false,
              criteriaStyle: body.clone_options?.criteria_style !== false,
            }
          : null,
    })
    .run();
  return NextResponse.json({ id, slug, name, status: "ide", source_project_id: src.id }, { status: 201 });
}
