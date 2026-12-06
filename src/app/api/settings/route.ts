import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { settings } from "@/lib/db/schema";
import { encrypt } from "@/lib/crypto";
import { eq } from "drizzle-orm";
import { getLlmConfig, llmComplete } from "@/lib/llm";

function ensureRow() {
  const rows = db.select().from(settings).where(eq(settings.id, 1)).all();
  if (!rows.length) {
    db.insert(settings).values({ id: 1 }).run();
  }
  return db.select().from(settings).where(eq(settings.id, 1)).get()!;
}

export async function GET() {
  const s = ensureRow();
  return NextResponse.json({
    setting: {
      provider: s.provider,
      base_url: s.baseUrl,
      api_key_set: Boolean(s.apiKeyEncrypted),
      model: s.model,
      default_output_language: s.defaultOutputLanguage,
      master_prompt_override: s.masterPromptOverride ?? "",
    },
  });
}

export async function PUT(req: NextRequest) {
  ensureRow();
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = { updatedAt: Date.now() };
  if (body.provider !== undefined) patch.provider = String(body.provider);
  if (body.base_url !== undefined) patch.baseUrl = String(body.base_url);
  if (body.api_key) patch.apiKeyEncrypted = encrypt(String(body.api_key)); // kosong = tidak diubah
  if (body.model !== undefined) patch.model = String(body.model);
  if (body.default_output_language !== undefined) patch.defaultOutputLanguage = body.default_output_language === "en" ? "en" : "id";
  if (body.master_prompt_override !== undefined) patch.masterPromptOverride = String(body.master_prompt_override || "") || null;
  db.update(settings).set(patch).where(eq(settings.id, 1)).run();
  const s = db.select().from(settings).where(eq(settings.id, 1)).get()!;
  return NextResponse.json({
    setting: {
      provider: s.provider,
      base_url: s.baseUrl,
      api_key_set: Boolean(s.apiKeyEncrypted),
      model: s.model,
      default_output_language: s.defaultOutputLanguage,
      master_prompt_override: s.masterPromptOverride ?? "",
    },
  });
}

export async function POST() {
  // test koneksi: 1 panggilan minimal
  try {
    const cfg = getLlmConfig();
    const reply = await llmComplete(cfg, "Balas tepat satu kata: OK", "ping", 16);
    return NextResponse.json({ ok: true, model: cfg.model, reply: reply.trim().slice(0, 40) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 422 });
  }
}
