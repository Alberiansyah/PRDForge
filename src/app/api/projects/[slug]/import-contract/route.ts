import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

/**
 * Ambil kontrak repo target otomatis: baca AGENTS.md / CLAUDE.md / docs/*.md
 * dari path repo, gabungkan jadi konteks kontrak, simpan ke meta.contractNote.
 * Urutan: AGENTS.md, CLAUDE.md, lalu docs/ berisi kata kunci kontrak/contract/module/adding.
 */
const MAX_TOTAL = 120_000; // ~30k token — jangan banjiri prompt

const KEY_FILES = ["AGENTS.md", "CLAUDE.md"];
const DOC_KEYWORDS = [/kontrak/i, /contract/i, /module/i, /adding/i, /architecture/i, /convention/i];
const MAX_FILE = 300_000; // skip file raksasa

export async function POST(req: NextRequest, ctx: { params: { slug: string } }) {
  const project = db.select().from(projects).where(eq(projects.slug, ctx.params.slug)).get();
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));

  // Mode pilih-folder (File System Access API): konten file sudah dibaca client — tidak perlu path
  const clientFiles = Array.isArray(body.files) ? body.files : null;
  if (clientFiles) {
    const valid: { file: string; content: string }[] = clientFiles
      .filter((f: { name?: unknown; content?: unknown }) => typeof f?.name === "string" && typeof f?.content === "string" && (f.content as string).length <= MAX_FILE)
      .map((f: { name: string; content: string }) => ({ file: f.name, content: f.content }));
    const picked: { file: string; content: string }[] = [];
    for (const f of valid) {
      if (picked.some((p) => p.file === f.file)) continue;
      const total = picked.reduce((t, p) => t + p.content.length, 0);
      if (total >= MAX_TOTAL) break;
      const content = f.content.length > MAX_TOTAL - total ? f.content.slice(0, MAX_TOTAL - total) + "\n\n… (terpotong)" : f.content;
      picked.push({ file: f.file, content });
    }
    if (!picked.length) return NextResponse.json({ error: "Tidak ada file kontrak terbaca dari folder" }, { status: 404 });
    const note = picked.map((p) => `--- Sumber: ${p.file} ---\n\n${p.content}`).join("\n\n");
    db.update(projects).set({ meta: { ...(project.meta ?? {}), contractNote: note }, updatedAt: Date.now() }).where(eq(projects.id, project.id)).run();
    return NextResponse.json({ files: picked.map((p) => p.file), chars: note.length, contract_note: note });
  }

  const repoPath = String(body.repo_path ?? "").trim();
  if (!repoPath) return NextResponse.json({ error: "repo_path wajib diisi" }, { status: 400 });

  let stat;
  try {
    stat = await fs.stat(repoPath);
  } catch {
    return NextResponse.json({ error: `Path tidak ditemukan: ${repoPath}` }, { status: 400 });
  }
  if (!stat.isDirectory()) return NextResponse.json({ error: "repo_path harus direktori repo" }, { status: 400 });

  const picked: { file: string; content: string }[] = [];
  let total = 0;
  const push = (file: string, abs: string) => {
    if (picked.some((p) => p.file === file)) return;
    return fs.readFile(abs, "utf8").then((c) => {
      if (total >= MAX_TOTAL) return;
      const content = c.length > MAX_TOTAL - total ? c.slice(0, MAX_TOTAL - total) + "\n\n… (terpotong)" : c;
      total += content.length;
      picked.push({ file, content });
    }).catch(() => {});
  };

  // 1. file kontrak utama di root
  for (const f of KEY_FILES) await push(f, path.join(repoPath, f));
  // 2. docs/*.md yang namanya cocok kata kunci kontrak
  try {
    const docsDir = path.join(repoPath, "docs");
    const entries = (await fs.readdir(docsDir)).filter((e) => e.endsWith(".md") && DOC_KEYWORDS.some((k) => k.test(e)));
    entries.sort();
    for (const e of entries) await push(`docs/${e}`, path.join(docsDir, e));
  } catch {}

  if (!picked.length) {
    return NextResponse.json({ error: `Tidak ada AGENTS.md/CLAUDE.md/docs kontrak di ${repoPath}` }, { status: 404 });
  }

  const note = picked.map((p) => `--- Sumber: ${p.file} ---\n\n${p.content}`).join("\n\n");
  db.update(projects).set({ meta: { ...(project.meta ?? {}), contractNote: note }, updatedAt: Date.now() }).where(eq(projects.id, project.id)).run();

  return NextResponse.json({
    files: picked.map((p) => p.file),
    chars: note.length,
    contract_note: note,
  });
}
