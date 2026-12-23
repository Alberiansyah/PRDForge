import type { PrdKind } from "./prompts";
import { parseSections } from "./validate";

export const PROTOTYPE_MIN_CHARS = 150;
export const PROTOTYPE_MAX_CHARS = 250000;

export interface ExtractedPage {
  pageKey: string;
  title: string;
  route: string;
  summary: string;
}

export interface PrototypeRecord {
  id: string;
  projectId: string;
  pageKey: string;
  title: string;
  route: string | null;
  summary: string | null;
  htmlContent: string | null;
  lastInstruction: string | null;
  versionNo: number;
  model: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PrototypeJson {
  id: string;
  page_key: string;
  title: string;
  route: string;
  summary: string;
  html_content: string;
  last_instruction: string | null;
  version_no: number;
  model: string | null;
  created_at: number;
  updated_at: number;
}

/** Serialisasi record DB ke kontrak JSON API (snake_case). */
export function prototypeToJson(p: PrototypeRecord): PrototypeJson {
  return {
    id: p.id,
    page_key: p.pageKey,
    title: p.title,
    route: p.route ?? "",
    summary: p.summary ?? "",
    html_content: p.htmlContent ?? "",
    last_instruction: p.lastInstruction ?? null,
    version_no: p.versionNo,
    model: p.model ?? null,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
  };
}

/** Slug lowercase kebab-case untuk page_key. */
export function slugifyPageKey(input: string): string {
  const base = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "page";
}

/** Validasi format page_key dari URL (huruf kecil, angka, dash). */
export function isValidPageKey(key: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(key);
}

function cleanText(s: string): string {
  return s
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanRoute(r: string): string {
  let out = r.trim().replace(/[.,;:)]+$/, "");
  if (!out.startsWith("/")) out = `/${out}`;
  return out.slice(0, 160);
}

function normalizeRoute(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  return cleanRoute(t);
}

function extractRoute(text: string): string | null {
  const t = text.replace(/`/g, "");
  const labeled = t.match(/\b(?:route|rute|path|url|endpoint)\s*[:\-–—=]\s*(\/(?:[A-Za-z0-9\-_/:.[\]]*)?)/i);
  if (labeled) return cleanRoute(labeled[1]);
  const backticked = text.match(/`(\/(?:[^`\s]*)?)`/);
  if (backticked) return cleanRoute(backticked[1]);
  const paren = t.match(/(?:^|[\s(])(\/[A-Za-z0-9][A-Za-z0-9\-_/:.[\]]*)/);
  if (paren) return cleanRoute(paren[1]);
  return null;
}

function isPageRoute(route: string): boolean {
  if (!route.startsWith("/")) return false;
  if (/^\/api(?:\/|$)/i.test(route)) return false;
  if (/^\/_next(?:\/|$)/i.test(route)) return false;
  if (/^\/\d+$/.test(route)) return false;
  if (/\.(?:js|css|png|jpg|jpeg|svg|ico|json|md)$/i.test(route)) return false;
  if (route.includes("*")) return false;
  return true;
}

const FIELD_LABEL_RE =
  /^(?:route|rute|path|url|tujuan|purpose|goal|komponen|components?|aksi|action|cta|primary cta|state|states|empty|loading|error|success|disabled|deskripsi|description|ringkasan|summary|catatan|notes?|data|api|layout|perilaku|behavior|interaksi|interaction|navigasi|navigation)$/i;

function isFieldLabel(title: string): boolean {
  return FIELD_LABEL_RE.test(title.replace(/[:：]\s*$/, "").trim());
}

function titleFromLine(line: string): string {
  let s = line.replace(/^\s*(?:#{1,6}|[-*+]|\d+[.)])\s+/, "").replace(/^[\s*]+/, "");
  const bold = s.match(/^\*\*(.+?)\*\*/);
  if (bold) return cleanText(bold[1]).slice(0, 80);
  const route = extractRoute(s);
  if (route) s = s.split(route).join(" ");
  s = s.split(/[—–]|:\s/)[0];
  return cleanText(s).slice(0, 80);
}

function dedupePages(pages: ExtractedPage[]): ExtractedPage[] {
  const out: ExtractedPage[] = [];
  const seen = new Set<string>();
  for (const p of pages) {
    if (!p.title) continue;
    let key = p.pageKey || slugifyPageKey(p.title);
    let suffix = 2;
    while (seen.has(key)) key = `${p.pageKey}-${suffix++}`;
    seen.add(key);
    out.push({ ...p, pageKey: key });
  }
  return out;
}

function parseUiBody(body: string): ExtractedPage[] {
  const lines = body.split(/\r?\n/);
  const blocks: { title: string; lines: string[] }[] = [];
  const tablePages: ExtractedPage[] = [];
  let current: { title: string; lines: string[] } | null = null;
  let inFence = false;

  const pushLine = (line: string) => {
    if (current) current.lines.push(line);
  };
  const startBlock = (title: string, lines: string[] = []) => {
    const block = { title, lines };
    blocks.push(block);
    return block;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (!line) continue;

    // Baris tabel markdown
    if (line.startsWith("|")) {
      if (/^\|?[\s:|-]+\|?$/.test(line)) continue;
      const cells = line
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((c) => cleanText(c));
      const joined = cells.join(" | ");
      const route = extractRoute(joined);
      if (!route || !isPageRoute(route)) continue;
      const titleCell = cells.find((c) => c && !extractRoute(c)) ?? cells[0] ?? "";
      const title = cleanText(titleCell);
      if (!title || isFieldLabel(title)) continue;
      const summary = cleanText(
        cells
          .filter((c) => c && c !== titleCell && !extractRoute(c))
          .join(" · ")
      ).slice(0, 240);
      tablePages.push({
        pageKey: slugifyPageKey(title),
        title,
        route,
        summary,
      });
      continue;
    }

    const heading = line.match(/^#{3,6}\s+(.+)$/);
    const boldBullet = line.match(/^\s*(?:[-*+]|\d+[.)])\s+\*\*([^*]+)\*\*\s*(.*)$/);
    const boldLine = line.match(/^\*\*([^*]+)\*\*\s*(.*)$/);
    const bulletWithRoute = /^\s*[-*+]\s+\S/.test(line) && extractRoute(line);

    if (heading) {
      current = startBlock(cleanText(heading[1]));
    } else if (boldBullet) {
      const title = cleanText(boldBullet[1]);
      const rest = (boldBullet[2] ?? "").trim();
      if (isFieldLabel(title) && current) {
        pushLine(line);
      } else if (isFieldLabel(title) && !current) {
        continue;
      } else {
        current = startBlock(title, rest ? [rest] : []);
      }
    } else if (boldLine) {
      const title = cleanText(boldLine[1]);
      const rest = (boldLine[2] ?? "").trim();
      if (isFieldLabel(title)) {
        if (current) pushLine(line);
      } else if (title.length >= 2) {
        current = startBlock(title, rest ? [rest] : []);
      }
    } else if (bulletWithRoute) {
      if (current && !extractRoute(current.title + "\n" + current.lines.join("\n"))) {
        pushLine(line);
      } else {
        current = startBlock(titleFromLine(line), [line]);
      }
    } else {
      pushLine(line);
    }
  }

  const fromBlocks: ExtractedPage[] = [];
  for (const b of blocks) {
    const combined = `${b.title}\n${b.lines.join("\n")}`;
    const route = extractRoute(combined);
    if (!route || !isPageRoute(route)) continue;
    const title = cleanText(b.title);
    if (!title || title.length < 2 || isFieldLabel(title)) continue;
    let summary = b.lines
      .join(" ")
      .replace(/\*\*/g, "")
      .replace(/`/g, "")
      .split(route)
      .join(" ")
      .replace(/^\s*(?:[-*+]|\d+[.)])?\s*/, "");
    summary = cleanText(summary).slice(0, 240);
    fromBlocks.push({
      pageKey: slugifyPageKey(title),
      title,
      route,
      summary,
    });
  }

  return dedupePages([...tablePages, ...fromBlocks]);
}

/** Ekstrak daftar halaman dari PRD aktif secara deterministik. */
export function extractPagesFromPrd(prd: string, kind: PrdKind = "new"): ExtractedPage[] {
  const sections = parseSections(prd);
  let body = "";
  if (kind === "new") {
    const sec =
      sections.find((s) => s.number === 11) ??
      sections.find((s) => /halaman|pages|alur ui|ui flow/i.test(s.heading));
    body = sec?.body ?? "";
  } else if (kind === "feature") {
    const sec =
      sections.find((s) => s.number === 9) ??
      sections.find((s) => /alur ui|ui flow|integrasi halaman|page integration/i.test(s.heading));
    body = sec?.body ?? "";
  } else {
    body = sections
      .filter((s) => s.number !== null && s.number >= 1 && s.number <= 6)
      .map((s) => s.body)
      .join("\n\n");
  }

  let pages = parseUiBody(body);
  if (!pages.length && !body.trim()) pages = parseUiBody(prd);
  return pages.slice(0, 16);
}

/** Parse JSON hasil fallback LLM menjadi daftar halaman tervalidasi. */
export function parseExtractedPagesJson(raw: string): ExtractedPage[] {
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.indexOf("[");
  const end = s.lastIndexOf("]");
  if (start >= 0 && end > start) s = s.slice(start, end + 1);
  let parsed: unknown;
  try {
    parsed = JSON.parse(s);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: ExtractedPage[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const title = cleanText(String(obj.title ?? obj.name ?? ""));
    if (!title) continue;
    const keySource = String(obj.page_key ?? obj.pageKey ?? obj.key ?? title);
    const routeRaw = typeof obj.route === "string" ? obj.route.trim() : "";
    const route = routeRaw ? extractRoute(routeRaw) ?? normalizeRoute(routeRaw) : "";
    const summary = cleanText(String(obj.summary ?? obj.notes ?? "")).slice(0, 240);
    out.push({
      pageKey: slugifyPageKey(keySource || title),
      title: title.slice(0, 120),
      route: isPageRoute(route) || route === "" ? route : "",
      summary,
    });
  }
  return dedupePages(out).slice(0, 16);
}

/** Buang pembungkus markdown code fence & teks pengantar, ambil rentang HTML5. */
export function stripPrototypeHtmlOutput(raw: string): string {
  let s = raw.trim();
  const fence = s.match(/```(?:html)?\s*\r?\n([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const startDoc = s.search(/<!doctype\s+html/i);
  const startHtml = s.search(/<html\b/i);
  const start = startDoc >= 0 ? startDoc : startHtml >= 0 ? startHtml : -1;
  if (start > 0) s = s.slice(start);
  const lower = s.toLowerCase();
  const end = lower.lastIndexOf("</html>");
  if (end >= 0) s = s.slice(0, end + "</html>".length);
  if (!/^<!doctype\s+html/i.test(s) && /<html\b/i.test(s)) s = `<!doctype html>\n${s}`;
  return sanitizePrototypeHtml(s);
}

/** Buang script, event handler inline, URL javascript:, serta elemen embed berbahaya. */
export function sanitizePrototypeHtml(input: string): string {
  let html = input;
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
  html = html.replace(/<script\b[^>]*\/?>/gi, "");
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  html = html.replace(/\b(?:javascript|vbscript)\s*:/gi, "blocked:");
  html = html.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, "");
  html = html.replace(/<iframe\b[^>]*\/?>/gi, "");
  html = html.replace(/<(?:object|embed|base)\b[^>]*>[\s\S]*?<\/(?:object|embed|base)\s*>/gi, "");
  html = html.replace(/<(?:object|embed|base)\b[^>]*\/?>/gi, "");
  html = html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, "");
  return html.trim();
}

/** Cek output LLM memadai sebagai HTML5 self-contained. */
export function isValidPrototypeHtml(html: string): boolean {
  if (html.length < PROTOTYPE_MIN_CHARS || html.length > PROTOTYPE_MAX_CHARS) return false;
  if (!/<html\b/i.test(html)) return false;
  if (!/<\/html>/i.test(html)) return false;
  return true;
}

/** Konteks token CSS netral bila DESIGN.md belum tersedia. */
export const FALLBACK_DESIGN_CONTEXT = `DESIGN.md belum tersedia — gunakan token CSS netral yang bersih dan konsisten:
:root {
  --bg: #ffffff; --surface-1: #f8fafc; --surface-2: #f1f5f9;
  --border: #e2e8f0; --border-strong: #cbd5e1;
  --text-primary: #0f172a; --text-muted: #64748b;
  --accent: #2563eb; --accent-hover: #1d4ed8; --accent-fg: #ffffff;
  --success: #059669; --warning: #d97706; --danger: #dc2626;
  --focus-ring: rgba(37, 99, 235, 0.35);
  --radius-sm: 4px; --radius-md: 8px; --radius-lg: 12px;
}
Tipografi sistem: ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif; monospace untuk angka/ID.
Grid spacing 4px/8px, border 1px tipis, satu aksen utama dipakai hemat, kontras teks WCAG AA, tanpa gradient dekoratif.`;
