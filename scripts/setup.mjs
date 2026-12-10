/**
 * Setup otomatis sekali-jalan (idempoten) — dipanggil oleh `predev`/`prestart`
 * dan bisa dijalankan manual via `npm run setup`.
 *
 * 1. Buat .env.local dari .env.example kalau belum ada (ENCRYPTION_KEY digenerate acak).
 * 2. Verifikasi native module better-sqlite3 bisa dimuat; rebuild kalau gagal
 *    (npm dengan kebijakan allowScripts melewatkan install script-nya).
 * 3. Terapkan skema DB (drizzle-kit push) — aman diulang, hanya membuat tabel yang kurang.
 *
 * Exit code non-zero jika ada langkah gagal.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const root = process.cwd();

// ── 1. .env.local ────────────────────────────────────────────────────────────
const envPath = path.join(root, ".env.local");
if (!fs.existsSync(envPath)) {
  const key = crypto.randomBytes(32).toString("hex");
  const lines = [
    "# Dibuat otomatis oleh `npm run setup`. Ubah nilai sesuai kebutuhan.",
    `ENCRYPTION_KEY=${key}`,
    "APP_PASSWORD=admin",
    "# Opsional — bisa juga diisi lewat halaman Settings di dalam app:",
    "# LLM_BASE_URL=http://localhost:20128/v1",
    "# LLM_API_KEY=sk-...",
    "# LLM_MODEL=nama-model",
    "",
  ];
  fs.writeFileSync(envPath, lines.join("\n"), "utf8");
  console.log("[setup] .env.local dibuat (ENCRYPTION_KEY acak, APP_PASSWORD=admin).");
}

// ── 2. better-sqlite3 native binding ────────────────────────────────────────
try {
  const require = createRequire(import.meta.url);
  const Database = require("better-sqlite3");
  const probe = new Database(":memory:");
  probe.exec("CREATE TABLE probe(x)");
  probe.close();
} catch (err) {
  console.log("[setup] better-sqlite3 gagal dimuat, menjalankan npm rebuild …");
  const res = spawnSync("npm", ["rebuild", "better-sqlite3"], { stdio: "inherit" });
  if (res.status !== 0) {
    console.error("[setup] npm rebuild better-sqlite3 gagal. Pastikan build tools tersedia atau jalankan manual: npm rebuild better-sqlite3");
    process.exit(res.status ?? 1);
  }
}

// ── 3. skema database ───────────────────────────────────────────────────────
// drizzle-kit push tidak membuat direktori db-nya sendiri → pastikan ada dulu.
const dataDir = path.join(root, "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

// Jalankan lewat CLI node_modules langsung (bukan npx): spawn "npx" gagal ENOENT
// di Windows tanpa shell, dan shell:true merusak propagasi exit code.
const drizzleBin = path.join(root, "node_modules", "drizzle-kit", "bin.cjs");
const push = spawnSync(process.execPath, [drizzleBin, "push"], { stdio: "inherit", cwd: root });
if (push.status !== 0 || push.error) {
  console.error("[setup] drizzle-kit push gagal — cek drizzle.config.ts / koneksi db.");
  process.exit(push.status ?? 1);
}
console.log("[setup] selesai.");
