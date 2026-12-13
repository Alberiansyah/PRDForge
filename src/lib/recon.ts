import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { execFile } from "child_process";
import { createHash } from "crypto";
import { getLlmConfig, llmComplete, type LlmConfig } from "./llm";

/**
 * Recon repo deterministik 2-pass (BUKAN agentic — tidak ada loop/tool-use):
 * Pass A: struktur direktori + file kunci root + git log → LLM memilih file relevan (JSON list).
 * Pass B: server baca file terpilih (dengan cap) → susun context pack Markdown.
 * LLM hanya penerima konteks dan pemilih path; semua IO di sisi server.
 */

const IGNORE_DIRS = new Set([
  "node_modules", ".git", ".next", "dist", "build", "out", "coverage",
  "__pycache__", ".venv", "venv", ".cache", ".turbo", ".svelte-kit",
  "vendor", "target", "bin", "obj", ".idea", ".vscode", "data",
]);

const BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svgz", ".ico", ".bmp", ".tiff",
  ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".zip", ".gz", ".tar", ".rar", ".7z", ".exe", ".dll", ".so", ".dylib",
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".db", ".sqlite", ".sqlite3", ".jar", ".class", ".wasm", ".node",
  ".mp3", ".mp4", ".mov", ".avi", ".mkv", ".wav", ".flac",
]);

const KEY_ROOT_FILES = [
  "README.md", "AGENTS.md", "CLAUDE.md", "DESIGN.md", "CHANGELOG.md",
  "package.json", "pyproject.toml", "requirements.txt", "go.mod", "Cargo.toml",
  "composer.json", "Gemfile", "pom.xml", "build.gradle", "tsconfig.json", "drizzle.config.ts",
];

function isSensitiveFile(relPath: string): boolean {
  const base = path.basename(relPath).toLowerCase();
  if (base === ".env" || base.startsWith(".env.")) return true;
  if (/\.(pem|key|p12|pfx|jks|keystore)$/i.test(base)) return true;
  if (/^(id_rsa|id_ed25519|id_ecdsa|id_dsa)(\.pub)?$/i.test(base)) return true;
  if (/(^|[._-])(credentials|secrets?)([._-]|$)/i.test(base)) return true;
  return false;
}

const MAX_TREE_ENTRIES = 600;
const TREE_DEPTH = 3;
const KEY_FILE_CAP = 6000;      // per file kunci root (chars)
const FILE_CAP = 12000;         // per file terpilih (chars)
const TOTAL_CAP = 90000;        // total isi file terpilih (chars)
const MAX_SELECTED = 20;

export interface ReconResult {
  repoPath: string;
  /** sumber yang diinput user (path atau URL) */
  source: string;
  pack: string;
  selectedFiles: string[];
  stats: { files: number; chars: number; truncated: string[] };
}

function normalizePath(p: string): string {
  return p.trim().replace(/^["']|["']$/g, "");
}

function isRepoUrl(p: string): boolean {
  return /^https?:\/\/\S+$/i.test(p);
}

interface GitRun {
  ok: boolean;
  out: string;
}

function runGit(args: string[], timeoutMs = 120000): Promise<GitRun> {
  return new Promise((resolve) => {
    execFile("git", args, { timeout: timeoutMs, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: err ? `${String(stderr || err.message)}`.slice(0, 500) : String(stdout) });
    });
  });
}

/**
 * Repo URL → shallow clone ke cache lokal data/repos/<hash>, lalu update saat direcon ulang.
 * Cache adalah artefak yang bisa dibangun ulang — reset/fetch di dalamnya aman.
 * Repo privat mengikuti kredensial git di mesin server (credential manager / deploy key).
 */
async function ensureCloned(url: string): Promise<string> {
  const hash = createHash("sha1").update(url).digest("hex").slice(0, 12);
  const dest = path.join(process.cwd(), "data", "repos", hash);
  await fs.mkdir(dest, { recursive: true });

  const hasGit = await fs
    .access(path.join(dest, ".git"))
    .then(() => true, () => false);

  if (!hasGit) {
    const clone = await runGit(["clone", "--depth", "1", url, dest], 180000);
    if (!clone.ok) {
      await fs.rm(dest, { recursive: true, force: true });
      throw new Error(`git clone gagal: ${clone.out}`);
    }
    return dest;
  }

  // sudah pernah di-clone → update ke HEAD terbaru
  let upd = await runGit(["-C", dest, "fetch", "--depth", "1", "origin"]);
  if (upd.ok) {
    upd = await runGit(["-C", dest, "reset", "--hard", "origin/HEAD"], 60000);
    if (upd.ok) return dest;
  }
  // update gagal (mis. branch default berubah) → clone ulang bersih
  await fs.rm(dest, { recursive: true, force: true });
  const reclone = await runGit(["clone", "--depth", "1", url, dest], 180000);
  if (!reclone.ok) {
    await fs.rm(dest, { recursive: true, force: true });
    throw new Error(`git clone gagal: ${reclone.out}`);
  }
  return dest;
}

const ROUTE_FILE_RE = /(?:^|\/)(?:route\.(?:ts|js)|urls\.py|routes?\.(?:ts|js|py|go)|.*controller\.(?:ts|js|py))$/i;
const SCHEMA_FILE_RE = /(?:^|\/)(?:schema\.(?:ts|js|prisma|sql)|models?\.(?:ts|js|py)|migrations?\/.*)$/i;

/** Tree teks dengan kedalaman terbatas + deteksi deterministik file route & schema. */
async function buildTree(root: string): Promise<{ tree: string; routes: string[]; schemas: string[] }> {
  const lines: string[] = [];
  const routes: string[] = [];
  const schemas: string[] = [];
  let count = 0;

  async function walk(dir: string, prefix: string, relDir: string, depth: number): Promise<void> {
    if (depth > TREE_DEPTH || count >= MAX_TREE_ENTRIES) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
    for (const e of entries) {
      if (count >= MAX_TREE_ENTRIES) { lines.push(`${prefix}… (dipotong)`); return; }
      const rel = relDir ? `${relDir}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (IGNORE_DIRS.has(e.name)) continue;
        lines.push(`${prefix}${e.name}/`);
        count++;
        await walk(path.join(dir, e.name), `${prefix}  `, rel, depth + 1);
      } else if (e.isFile()) {
        if (BINARY_EXTS.has(path.extname(e.name).toLowerCase())) continue;
        lines.push(`${prefix}${e.name}`);
        count++;
        if (ROUTE_FILE_RE.test(rel) && routes.length < 40) routes.push(rel);
        if (SCHEMA_FILE_RE.test(rel) && schemas.length < 25) schemas.push(rel);
      }
    }
  }

  lines.push(`${path.basename(root)}/`);
  await walk(root, "  ", "", 1);
  return { tree: lines.join("\n"), routes, schemas };
}

/** Jalankan git command, abaikan error (repo mungkin bukan git). */
function gitRun(args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile("git", args, { timeout: 15000, maxBuffer: 1 << 20 }, (err, stdout) => {
      resolve(err ? "" : String(stdout));
    });
  });
}

async function readCapped(file: string, cap: number): Promise<string> {
  if (isSensitiveFile(file)) return "";
  try {
    const st = await fs.stat(file);
    if (!st.isFile() || st.size > 1_000_000) return "";
    const buf = await fs.readFile(file, "utf8");
    return buf.length > cap ? buf.slice(0, cap) + "\n… (terpotong)" : buf;
  } catch {
    return "";
  }
}

/** Pass A: kirim tree + file kunci → minta LLM pilih path file relevan. */
async function selectFiles(
  cfg: LlmConfig,
  tree: string,
  keyFiles: string,
  idea: string
): Promise<string[]> {
  const system = `Kamu engineering recon assistant. Diberikan struktur direktori sebuah repo + file kunci root + deskripsi fitur/perubahan yang ingin ditulis PRD-nya.
Tugas: pilih HANYA path file (relatif terhadap root repo) yang paling relevan untuk memahami kondisi aktual sistem di area yang disentuh fitur tersebut — mis. routing, schema DB, kontrak API, komponen UI, konfigurasi.
Aturan:
- Maksimal ${MAX_SELECTED} path, urut dari paling penting.
- Hanya file teks/source (jangan binary, jangan node_modules/dist/build).
- Keluarkan HANYA array JSON string, tanpa teks lain: ["src/lib/x.ts", ...]
- Bila struktur tidak cukup jelas, pilih file yang paling mungkin mengungkap arsitektur (index/route/config/schema).`;

  const user = `Deskripsi fitur/perubahan:\n${idea.slice(0, 4000)}\n\nStruktur repo:\n${tree}\n\nFile kunci root:\n${keyFiles}\n\nKeluarkan array JSON path file.`;

  const raw = await llmComplete(cfg, system, user, Math.min(cfg.maxTokens, 4096));
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  try {
    const arr = JSON.parse(raw.slice(start, end + 1));
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x): x is string => typeof x === "string")
      .map((p) => p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, ""))
      .filter((p) => p && !p.includes("..") && !isSensitiveFile(p) && !BINARY_EXTS.has(path.extname(p).toLowerCase()))
      .slice(0, MAX_SELECTED);
  } catch {
    return [];
  }
}

/** Recon lengkap: validasi path → tree → git → pass A → pass B → pack. */
export async function reconRepo(repoPathInput: string, idea: string): Promise<ReconResult> {
  let repoPath = normalizePath(repoPathInput);
  if (!repoPath) throw new Error("Path repo kosong");
  let source: string = repoPath;
  if (isRepoUrl(repoPath)) {
    repoPath = await ensureCloned(repoPath);
    source = repoPathInput.trim();
  }
  let st;
  try {
    st = await fs.stat(repoPath);
  } catch {
    throw new Error(`Path tidak bisa diakses: ${repoPath}`);
  }
  if (!st.isDirectory()) throw new Error(`Bukan direktori: ${repoPath}`);

  const [treeRes, log, status] = await Promise.all([
    buildTree(repoPath),
    gitRun(["-C", repoPath, "log", "--oneline", "-15"]),
    gitRun(["-C", repoPath, "status", "--short"]),
  ]);
  const { tree, routes, schemas } = treeRes;

  // file kunci root
  const keyParts: string[] = [];
  for (const name of KEY_ROOT_FILES) {
    const content = await readCapped(path.join(repoPath, name), KEY_FILE_CAP);
    if (content.trim()) keyParts.push(`#### ${name}\n\`\`\`\n${content}\n\`\`\``);
  }
  const keyFiles = keyParts.join("\n\n") || "(tidak ada)";

  // Pass A — LLM pilih file relevan
  let selected: string[] = [];
  try {
    selected = await selectFiles(getLlmConfig(), tree, keyFiles, idea);
  } catch {
    selected = []; // fallback: pack tetap dibuat tanpa file terpilih
  }

  // Pass B — baca file terpilih dengan cap total
  const truncated: string[] = [];
  const fileBlocks: string[] = [];
  let total = 0;
  for (const rel of selected) {
    if (total >= TOTAL_CAP) { truncated.push(`${rel} (budget habis)`); continue; }
    const remaining = TOTAL_CAP - total;
    const cap = Math.min(FILE_CAP, remaining);
    const content = await readCapped(path.join(repoPath, rel), cap);
    if (!content.trim()) { truncated.push(rel); continue; }
    total += content.length;
    fileBlocks.push(`#### ${rel}\n\`\`\`\n${content}\n\`\`\``);
  }

  const gitSection = log || status
    ? `${log ? `Log 15 commit terakhir:\n${log}` : ""}${status ? `\n\nStatus working tree (uncommitted):\n${status.slice(0, 2000)}` : ""}`
    : "(bukan repo git / git tidak tersedia)";

  const archSummary =
    routes.length || schemas.length
      ? [
          `## Ringkasan Arsitektur Deterministik (Routes & Schema)`,
          routes.length ? `Routes / Entrypoints terdeteksi (${routes.length}):\n${routes.map((r) => `- \`${r}\``).join("\n")}` : "",
          schemas.length ? `Schema / Models terdeteksi (${schemas.length}):\n${schemas.map((s) => `- \`${s}\``).join("\n")}` : "",
        ].filter(Boolean)
      : [];

  const pack = [
    `# Konteks Repo Aktual — hasil recon otomatis`,
    `Sumber: ${source}`,
    `Path lokal: ${repoPath}`,
    `Direcon: ${new Date().toISOString()}`,
    ``,
    `## Struktur Direktori`,
    "```",
    tree,
    "```",
    ...(archSummary.length ? [``, ...archSummary] : []),
    ``,
    `## Git`,
    gitSection,
    ``,
    `## File Kunci Root`,
    keyFiles,
    ...(fileBlocks.length
      ? [``, `## File Terpilih (relevan dengan kebutuhan ini)`, fileBlocks.join("\n\n")]
      : [``, `## File Terpilih`, "(tidak ada — LLM tidak mengembalikan pilihan atau budget habis)"]),
  ].join("\n");

  return {
    repoPath,
    source,
    pack,
    selectedFiles: selected,
    stats: { files: fileBlocks.length, chars: pack.length, truncated },
  };
}
