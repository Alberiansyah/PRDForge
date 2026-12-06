"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

interface Validation {
  check_key: string;
  status: "pass" | "warning" | "fail";
  detail: Record<string, unknown>;
}
interface VersionItem {
  version_no: number;
  language: string;
  trigger: string;
  trigger_detail: string | null;
  created_at: number;
  char_count: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
}
interface ClarItem {
  order_no: number;
  question: string;
  context_note: string | null;
  type: "choice" | "multi" | "text";
  options: { label: string; recommended: boolean }[];
  answer: string | null;
}

interface OpenQItem {
  no: number;
  question: string;
  type: "choice" | "multi" | "text";
  context_note: string | null;
  options: { label: string; recommended: boolean }[];
  answer: string | null;
}

const TRIGGER_LABEL: Record<string, string> = {
  generate: "generate",
  regenerate_section: "regen section",
  translate: "translate",
  clone_adapt: "clone adapt",
  manual_save: "simpan manual",
  restore: "restore",
  revise: "revisi jawaban",
};

/** Jawaban diangapi isi bila ada teks selain placeholder "Lainnya:" kosong. */
function isAnswered(a: string | null): boolean {
  const t = (a ?? "").trim();
  return Boolean(t) && t !== "Lainnya:";
}

/** Render markdown minimal: heading, list, checkbox, tabel, code, blockquote, [asumsi] highlight. */
function renderMarkdown(src: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const inline = (s: string) =>
    esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[asumsi\]/gi, '<mark style="background:rgba(245,158,11,0.25);color:var(--amber);border-radius:3px;padding:0 3px">[asumsi]</mark>');
  const lines = src.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (/^#{1,3}\s/.test(t)) {
      const lvl = t.match(/^#+/)![0].length;
      out.push(`<h${lvl}>${inline(t.replace(/^#+\s*/, ""))}</h${lvl}>`);
      i++;
      continue;
    }
    if (/^```/.test(t)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (/^>\s?/.test(t)) {
      out.push(`<blockquote>${inline(t.replace(/^>\s?/, ""))}</blockquote>`);
      i++;
      continue;
    }
    if (/^\s*[-*]\s/.test(t)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s/.test(lines[i])) {
        const c = lines[i].trim().replace(/^[-*]\s+/, "");
        const task = c.match(/^\[([ xX])\]\s*(.*)$/);
        items.push(
          task
            ? `<li class="task"><input type="checkbox" disabled ${task[1] !== " " ? "checked" : ""}><span>${inline(task[2])}</span></li>`
            : `<li>${inline(c)}</li>`
        );
        i++;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    if (/^\s*\|/.test(t) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|/.test(lines[i + 1])) {
      const head = t.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
        i++;
      }
      out.push(
        `<table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`
      );
      continue;
    }
    if (!t) {
      i++;
      continue;
    }
    out.push(`<p>${inline(t)}</p>`);
    i++;
  }
  return out.join("\n");
}

export default function Workspace() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [project, setProject] = useState<{
    name: string;
    status: string;
    output_language: string;
    slug: string;
  } | null>(null);
  const [source, setSource] = useState<{ slug: string; name: string } | null>(null);
  const [content, setContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [prdVersion, setPrdVersion] = useState<number | null>(null);
  const [prdLang, setPrdLang] = useState<string>("id");
  const [validations, setValidations] = useState<Validation[]>([]);
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [clarifications, setClarifications] = useState<ClarItem[]>([]);
  const [status, setStatus] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [tab, setTab] = useState<"preview" | "edit" | "versions" | "diff" | "think">("preview");
  const [diffSel, setDiffSel] = useState<{ v1: number; v2: number }>({ v1: 1, v2: 2 });
  const [diffResult, setDiffResult] = useState<{ line: string; type: string }[] | null>(null);
  const [regenSection, setRegenSection] = useState("");
  const [regenInstruction, setRegenInstruction] = useState("");
  const [useClar, setUseClar] = useState(true);
  const [clarOpen, setClarOpen] = useState(false);
  const [clarSaving, setClarSaving] = useState(false);
  const [openQOpen, setOpenQOpen] = useState(false);
  const [openQItems, setOpenQItems] = useState<OpenQItem[] | null>(null); // null = belum dimuat
  const [openQLoading, setOpenQLoading] = useState(false);
  const [openQError, setOpenQError] = useState("");
  const [thinkText, setThinkText] = useState("");
  const [thinkOpen, setThinkOpen] = useState(false); // panel thinking terbuka manual
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const thinkRef = useRef<HTMLDivElement>(null);

  // section 15 "Pertanyaan Terbuka" dari PRD aktif — dihitung ulang otomatis saat dokumen berubah
  const openQs = useMemo(() => {
    const lines = content.split("\n");
    const idx = lines.findIndex((l) => /^##\s+15\.\s/.test(l));
    if (idx === -1) return [];
    const qs: { no: number; text: string }[] = [];
    for (let i = idx + 1; i < lines.length; i++) {
      if (/^#{1,2}\s/.test(lines[i])) break;
      const m = lines[i].match(/^(\d+)\.\s+(.+)/);
      if (m && !/tidak ada/i.test(m[2])) qs.push({ no: Number(m[1]), text: m[2].trim() });
    }
    return qs;
  }, [content]);

  // buka modal pertanyaan terbuka: ambil/buat opsi (★ rekomendasi pra-pilih seperti klarifikasi)
  async function openOpenQ() {
    setOpenQOpen(true);
    setOpenQError("");
    // pertanyaan PRD berubah sejak load terakhir → muat ulang
    const stale =
      openQItems &&
      (openQItems.length !== openQs.length ||
        openQItems.some((it, i) => openQs[i] && openQs[i].text !== it.question));
    if (!openQItems || stale) {
      setOpenQItems(null);
      setOpenQLoading(true);
      try {
        const res = await fetch(`/api/projects/${slug}/open-questions/options`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questions: openQs.map((q) => ({ no: q.no, text: q.text })) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        // pra-pilih rekomendasi sebagai jawaban awal
        setOpenQItems(
          (data.items ?? []).map((it: OpenQItem) => ({
            ...it,
            answer: it.options.filter((o) => o.recommended).map((o) => o.label).join(" | ") || null,
          }))
        );
      } catch (err) {
        setOpenQError(err instanceof Error ? err.message : String(err));
        // fallback: mode teks bebas supaya user tetap bisa menjawab
        setOpenQItems(openQs.map((q) => ({ no: q.no, question: q.text, type: "text" as const, context_note: null, options: [], answer: null })));
      } finally {
        setOpenQLoading(false);
      }
    }
  }

  const loadVersions = useCallback(async () => {
    const res = await fetch(`/api/projects/${slug}/versions`);
    const data = await res.json();
    setVersions(data.items ?? []);
  }, [slug]);

  const loadProject = useCallback(async () => {
    const res = await fetch(`/api/projects/${slug}`);
    if (!res.ok) return;
    const data = await res.json();
    setProject(data.project);
    setSource(data.source_project);
    if (data.latest_prd) {
      setContent(data.latest_prd.content_md);
      setSavedContent(data.latest_prd.content_md);
      setPrdVersion(data.latest_prd.version_no);
      setPrdLang(data.latest_prd.language);
      setValidations(data.latest_prd.validations ?? []);
    }
    const cl = await fetch(`/api/projects/${slug}/clarifications`).then((r) => r.json());
    setClarifications(cl.items ?? []);
    loadVersions();
  }, [slug, loadVersions]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  // autosave debounce 5 detik
  useEffect(() => {
    if (content === savedContent || streaming) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const res = await fetch(`/api/projects/${slug}/prd`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content_md: content, make_version: false }),
      });
      if (res.ok) {
        setSavedContent(content);
        const data = await res.json();
        if (data.revalidated) loadVersions();
      }
    }, 5000);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  // Esc menutup modal klarifikasi & modal pertanyaan terbuka
  useEffect(() => {
    if (!clarOpen && !openQOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setClarOpen(false);
        setOpenQOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clarOpen, openQOpen]);

  async function streamSSE(endpoint: string, body: object) {
    setStreaming(true);
    setStatus("Menghubungkan…");
    setContent("");
    setSavedContent("");
    setThinkText("");
    setThinkOpen(false);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setStatus(`Error: ${data.error ?? res.status}`);
        setStreaming(false);
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let acc = "";
      let think = "";
      let done = false;
      while (true) {
        const { done: d, value } = await reader.read();
        if (d) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const raw = buf.slice(0, i);
          buf = buf.slice(i + 2);
          for (const line of raw.split("\n")) {
            if (!line.startsWith("data:")) continue;
            try {
              const ev = JSON.parse(line.slice(5));
              if (ev.type === "thinking") {
                think += ev.text;
                setThinkText(think);
                if (thinkRef.current) thinkRef.current.scrollTop = thinkRef.current.scrollHeight;
                setStatus("AI sedang berpikir…");
              }
              if (ev.type === "thinking") {
                think += ev.text;
                setThinkText(think);
                if (thinkRef.current) thinkRef.current.scrollTop = thinkRef.current.scrollHeight;
                setStatus("AI sedang berpikir…");
                // auto-switch: tab think saat reasoning mengalir (kecuali user membuka panel manual)
                setTab((prev) => (prev === "preview" && !acc ? "think" : prev));
              }
              if (ev.type === "content") {
                acc += ev.text;
                setContent(acc);
                if (previewRef.current) previewRef.current.scrollTop = previewRef.current.scrollHeight;
                setStatus("AI menulis…");
                // jawaban mulai mengalir → kembali ke preview bila masih di think
                setTab((prev) => (prev === "think" && !thinkOpen ? "preview" : prev));
              }
              if (ev.type === "warn") setStatus(ev.message);
              if (ev.type === "error") setStatus(`Error: ${ev.message}`);
              if (ev.type === "done") {
                done = true;
                setPrdVersion(ev.version_no);
                setPrdLang(ev.language ?? "id");
                // SSE mengirim {key,...}, API GET mengirim {check_key,...} — normalisasi
                setValidations(
                  (ev.validations ?? []).map((v: { key?: string; check_key?: string; status: "pass" | "warning" | "fail"; detail?: Record<string, unknown> }) => ({
                    check_key: v.check_key ?? v.key ?? "",
                    status: v.status,
                    detail: v.detail ?? {},
                  }))
                );
                setStatus(`Selesai — v${ev.version_no} tersimpan`);
              }
            } catch {}
          }
        }
      }
      if (!done && acc) setStatus("Selesai (stream terputus sebelum final)");
      setSavedContent(acc);
      loadVersions();
      fetch(`/api/projects/${slug}`).then((r) => r.json()).then((d) => setProject(d.project));
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
    setStreaming(false);
  }

  async function generate() {
    await streamSSE(`/api/projects/${slug}/generate`, { use_clarifications: useClar });
  }

  async function translate() {
    const target = prdLang === "en" ? "id" : "en";
    await streamSSE(`/api/projects/${slug}/translate`, { target_language: target });
  }

  async function regenerateSection() {
    if (!regenSection || !regenInstruction.trim()) return;
    await streamSSE(`/api/projects/${slug}/sections/regenerate`, {
      section_heading: regenSection,
      instruction: regenInstruction,
    });
    setRegenSection("");
    setRegenInstruction("");
  }

  async function saveVersionManual() {
    const res = await fetch(`/api/projects/${slug}/prd`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content_md: content, make_version: true }),
    });
    if (res.ok) {
      const data = await res.json();
      setStatus(`Versi manual v${data.version_no} tersimpan`);
      loadVersions();
    }
  }

  async function generateClarifications() {
    setStreaming(true);
    setStatus("Menyiapkan pertanyaan klarifikasi…");
    const res = await fetch(`/api/projects/${slug}/clarifications/generate`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setStreaming(false);
    if (res.ok) {
      setClarifications(data.questions);
      setStatus("5 pertanyaan siap — jawab lalu generate");
    } else {
      setStatus(`Error: ${data.error ?? res.status}`);
    }
  }

  async function saveAnswers() {
    setClarSaving(true);
    await fetch(`/api/projects/${slug}/clarifications`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        answers: clarifications.map((c) => ({ order_no: c.order_no, answer: c.answer })),
      }),
    });
    setClarSaving(false);
  }

  /** Kirim jawaban Pertanyaan Terbuka (section 15) → AI merevisi PRD penuh. */
  async function submitOpenAnswers() {
    if (!openQItems || openQItems.length === 0) return;
    const answers = openQItems.map((q) => ({ no: q.no, question: q.question, answer: q.answer ?? "" }));
    setOpenQOpen(false);
    await streamSSE(`/api/projects/${slug}/revise`, { answers });
    setOpenQItems(null);
  }

  async function runDiff() {
    const res = await fetch(`/api/projects/${slug}/versions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "diff", v1: diffSel.v1, v2: diffSel.v2 }),
    });
    const data = await res.json();
    if (!res.ok) return setStatus(`Error: ${data.error}`);
    setDiffResult(data.diff);
  }

  async function restore(v: number) {
    const res = await fetch(`/api/projects/${slug}/versions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore", version_no: v }),
    });
    if (res.ok) {
      setStatus(`v${v} dipulihkan sebagai versi baru`);
      loadVersions();
      loadProject();
    }
  }

  async function markFinal() {
    const next = project?.status === "final" ? "draft" : "final";
    await fetch(`/api/projects/${slug}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    setProject((prev) => (prev ? { ...prev, status: next } : prev));
    setStatus(next === "final" ? "PRD ditandai Final (edit manual terkunci)" : "Status kembali ke Draft");
  }

  async function exportCommit(filenamePRD: boolean) {
    const a = document.createElement("a");
    a.href = `/api/projects/${slug}/export?mode=commit${filenamePRD ? "&filename=PRD" : ""}`;
    a.download = filenamePRD ? "PRD.md" : "";
    a.click();
  }

  const dirty = content !== savedContent;

  if (!project)
    return (
      <main className="min-h-screen p-6 text-[color:var(--muted)] text-sm">Memuat…</main>
    );

  const sections = Array.from(content.matchAll(/^##\s+\d+\.\s+(.+)$/gm)).map((m) => m[1]);
  const answered = clarifications.filter((c) => isAnswered(c.answer)).length;

  return (
    <main className="min-h-screen">
      <div className="max-w-7xl mx-auto p-4">
        {/* header */}
        <header className="flex flex-wrap items-center gap-2 mb-4">
          <Link href="/" className="pf-btn pf-btn-ghost px-2 text-sm" title="Dashboard">←</Link>
          <h1 className="text-base font-bold">{project.name}</h1>
          <span className="pf-chip">{project.output_language}</span>
          <span
            className={`pf-chip !border-0 ${
              project.status === "final"
                ? "bg-[rgba(16,185,129,0.15)] text-[color:var(--green)]"
                : project.status === "klarifikasi"
                  ? "bg-[rgba(245,158,11,0.15)] text-[color:var(--amber)]"
                  : "bg-[rgba(99,102,241,0.15)] text-indigo-300"
            }`}
          >
            {project.status}
          </span>
          {prdVersion && <span className="pf-chip">v{prdVersion}</span>}
          {source && (
            <Link
              href={`/projects/${source.slug}`}
              className="text-[11px] text-purple-300 bg-[rgba(168,85,247,0.12)] rounded-full px-2 py-0.5 hover:bg-[rgba(168,85,247,0.25)] transition-colors"
            >
              ⎘ diadaptasi dari {source.name}
            </Link>
          )}
          <div className="ml-auto flex gap-2">
            <button onClick={markFinal} className={`pf-btn text-xs ${project.status === "final" ? "!text-[color:var(--green)]" : ""}`}>
              {project.status === "final" ? "🔓 Buka Kunci" : "🔒 Tandai Final"}
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-4 items-start">
          {/* kolom utama */}
          <section className="pf-card flex flex-col min-w-0" style={{ minHeight: "75vh" }}>
            {/* toolbar */}
            <div className="flex flex-wrap items-center gap-2 border-b p-3" style={{ borderColor: "var(--border)" }}>
              <button onClick={generate} disabled={streaming} className="pf-btn pf-btn-primary text-xs">
                {streaming ? "⏳ Streaming…" : content ? "↻ Regenerasi PRD" : "✦ Generate PRD"}
              </button>
              <button onClick={generateClarifications} disabled={streaming} className="pf-btn text-xs">
                ❓ Klarifikasi
              </button>
              {content && (
                <>
                  <button onClick={translate} disabled={streaming} className="pf-btn text-xs">
                    🌐 {prdLang === "en" ? "→ ID" : "→ EN"}
                  </button>
                  <button onClick={saveVersionManual} disabled={streaming || !dirty} className="pf-btn text-xs" title="Snapshot versi baru">
                    💾 Simpan Versi
                  </button>
                </>
              )}
              <label className="flex items-center gap-1.5 text-xs text-[color:var(--muted)] ml-auto cursor-pointer">
                <input type="checkbox" checked={useClar} onChange={(e) => setUseClar(e.target.checked)} className="accent-[color:var(--accent)]" />
                pakai jawaban klarifikasi
              </label>
            </div>

            {/* status bar */}
            <div className="flex items-center gap-2 px-3 py-2 text-xs border-b" style={{ borderColor: "var(--border)" }}>
              {streaming && <span className="w-2 h-2 rounded-full bg-[color:var(--accent)] animate-pulse shrink-0" />}
              <span className={streaming ? "text-indigo-300" : dirty ? "text-[color:var(--amber)]" : "text-[color:var(--muted)]"}>
                {status || (dirty ? "Belum tersimpan (autosave 5 detik)…" : "Siap")}
              </span>
              {streaming && <span className="ml-auto text-[color:var(--muted)]">jangan tutup tab</span>}
            </div>

            {/* tabs */}
            <div className="flex gap-1 border-b px-3 pt-2" style={{ borderColor: "var(--border)" }}>
              {([["preview", "👁 Preview"], ["edit", "✎ Editor"], ["versions", `🕘 Versi (${versions.length})`], ["diff", "⇄ Diff"], ...(thinkText ? [["think", `🧠 Thinking (${(thinkText.length / 1000).toFixed(1)}k)`] as const] : [])] as const).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => {
                    setTab(k);
                    // klik manual tab Thinking mengunci tampilan — auto-switch tidak menimpanya
                    if (k === "think") setThinkOpen(true);
                  }}
                  className={`px-3 py-1.5 text-xs rounded-t-lg transition-colors ${
                    tab === k ? "bg-[#2b2b38] text-white" : "text-[color:var(--muted)] hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* isi tab */}
            <div className="flex-1 min-h-0 overflow-auto" ref={previewRef}>
              {tab === "think" && (
                <div className="p-6 min-w-0">
                  {thinkText ? (
                    <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[color:var(--muted)] font-mono">{thinkText}</pre>
                  ) : (
                    <p className="text-xs text-[color:var(--muted)]">Belum ada thinking — muncul saat AI menjalankan generate/revisi/translate.</p>
                  )}
                </div>
              )}
              {tab === "preview" && (
                <div
                  className="md p-6 max-w-none min-w-0 overflow-x-hidden"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(content) || '<p style="color:var(--muted)">Belum ada PRD — klik <strong>✦ Generate PRD</strong>.</p>' }}
                />
              )}
              {tab === "edit" && (
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  disabled={project.status === "final" && !streaming}
                  spellCheck={false}
                  className="w-full h-full min-h-[60vh] bg-transparent p-5 font-mono text-xs outline-none resize-none disabled:opacity-60"
                  style={{ lineHeight: 1.7 }}
                />
              )}
              {tab === "versions" && (
                <div className="p-3 space-y-1.5">
                  {versions.length === 0 && (
                    <p className="text-xs text-[color:var(--muted)] p-4 text-center">Belum ada versi — generate dulu.</p>
                  )}
                  {versions.map((v) => (
                    <div
                      key={v.version_no}
                      className="flex flex-wrap items-center gap-2 text-xs rounded-lg px-3 py-2 border"
                      style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    >
                      <span className="font-bold w-9">v{v.version_no}</span>
                      <span className="pf-chip">{v.language}</span>
                      <span className="text-[color:var(--muted)]">
                        {TRIGGER_LABEL[v.trigger] ?? v.trigger}
                        {v.trigger_detail ? ` · ${v.trigger_detail}` : ""}
                      </span>
                      <span className="text-[color:var(--muted)] opacity-70 tabular-nums">
                        {new Date(v.created_at).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <span className="text-[color:var(--muted)] opacity-70 tabular-nums">{(v.char_count / 1000).toFixed(1)}k char</span>
                      {v.completion_tokens != null && (
                        <span className="text-[color:var(--muted)] opacity-70 tabular-nums">
                          {v.prompt_tokens ?? "?"}+{v.completion_tokens} tok
                        </span>
                      )}
                      <button onClick={() => restore(v.version_no)} className="ml-auto text-indigo-400 hover:text-indigo-300 font-medium">
                        Pulihkan
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {tab === "diff" && (
                <div className="p-3">
                  <div className="flex gap-2 items-center mb-3 text-xs">
                    <select value={diffSel.v1} onChange={(e) => setDiffSel({ ...diffSel, v1: Number(e.target.value) })} className="pf-input !w-auto py-1">
                      {versions.map((v) => (
                        <option key={v.version_no} value={v.version_no}>v{v.version_no}</option>
                      ))}
                    </select>
                    <span className="text-[color:var(--muted)]">→</span>
                    <select value={diffSel.v2} onChange={(e) => setDiffSel({ ...diffSel, v2: Number(e.target.value) })} className="pf-input !w-auto py-1">
                      {versions.map((v) => (
                        <option key={v.version_no} value={v.version_no}>v{v.version_no}</option>
                      ))}
                    </select>
                    <button onClick={runDiff} className="pf-btn pf-btn-primary !py-1 text-xs">Bandingkan</button>
                  </div>
                  {diffResult && (
                    <div className="font-mono text-[11px] rounded-lg overflow-hidden border" style={{ borderColor: "var(--border)" }}>
                      {diffResult.map((d, i) => (
                        <div
                          key={i}
                          style={
                            d.type === "add"
                              ? { background: "rgba(16,185,129,0.1)", color: "#6ee7b7" }
                              : d.type === "del"
                                ? { background: "rgba(239,68,68,0.1)", color: "#fca5a5" }
                                : { color: "var(--muted)" }
                          }
                          className="px-2 whitespace-pre-wrap break-all"
                        >
                          {d.type === "add" ? "+ " : d.type === "del" ? "- " : "  "}
                          {d.line || " "}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* sidebar */}
          <aside className="space-y-4">
            {/* export */}
            <div className="pf-card p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-3">Export</h2>
              <div className="space-y-2">
                <button
                  onClick={() => navigator.clipboard.writeText(content).then(() => setStatus("Markdown lengkap disalin — tinggal tempel ke agent"))}
                  disabled={!content}
                  className="pf-btn w-full text-xs"
                >
                  📋 Copy Semua
                </button>
                <button onClick={() => exportCommit(false)} disabled={!content} className="pf-btn w-full text-xs">
                  ⬇ {project.slug}-prd-v{prdVersion ?? 1}.md
                </button>
                <button onClick={() => exportCommit(true)} disabled={!content} className="pf-btn pf-btn-primary w-full text-xs">
                  ⬇ PRD.md (siap-commit + frontmatter)
                </button>
              </div>
              {sections.length > 0 && (
                <details className="mt-3">
                  <summary className="text-xs text-[color:var(--muted)] cursor-pointer select-none">Copy per section</summary>
                  <div className="mt-2 max-h-48 overflow-auto space-y-0.5">
                    {sections.map((s) => (
                      <button
                        key={s}
                        onClick={() => {
                          const re = new RegExp(`^##\\s+\\d+\\.\\s+${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m");
                          const idx = content.search(re);
                          const nextMatch = content.slice(idx + 1).search(/^##\s+\d+\./m);
                          const chunk = nextMatch === -1 ? content.slice(idx) : content.slice(idx, idx + 1 + nextMatch);
                          navigator.clipboard.writeText(chunk).then(() => setStatus(`Section "${s}" disalin`));
                        }}
                        className="block w-full text-left text-[11px] text-[color:var(--muted)] hover:text-indigo-300 truncate px-1 py-0.5 rounded hover:bg-[var(--surface-2)] transition-colors"
                      >
                        · {s}
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </div>

            {/* klarifikasi — ringkasan + tombol buka modal */}
            <div className="pf-card p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-3">Klarifikasi</h2>
              {clarifications.length === 0 ? (
                <p className="text-xs text-[color:var(--muted)]">
                  Belum ada pertanyaan. Klik <button onClick={generateClarifications} disabled={streaming} className="text-[color:var(--accent-hover)] hover:underline">❓ Klarifikasi</button> — opsional, boleh langsung generate.
                </p>
              ) : (
                <>
                  <div className="pf-bar mb-3" title={`${answered} dari ${clarifications.length} pertanyaan terjawab`}>
                    <div style={{ width: `${(answered / clarifications.length) * 100}%` }} />
                  </div>
                  <p className="text-sm mb-1">
                    <span className="font-bold">{answered}</span>
                    <span className="text-[color:var(--muted)]"> / {clarifications.length} terjawab</span>
                  </p>
                  <p className="text-xs text-[color:var(--muted)] mb-3">
                    {answered === clarifications.length
                      ? "Semua terjawab — AI tidak perlu menebak."
                      : `Kosongi yang mau dilempar ke AI sebagai [asumsi].`}
                  </p>
                  <button onClick={() => setClarOpen(true)} className="pf-btn pf-btn-primary w-full text-sm">
                    Jawab Pertanyaan ({clarifications.length - answered} lagi)
                  </button>
                </>
              )}
            </div>

            {/* pertanyaan terbuka — hasil section 15 PRD aktif */}
            {openQs.length > 0 && (
              <div className="pf-card p-4 border-l-2" style={{ borderLeftColor: "var(--amber)" }}>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-2">
                  Pertanyaan Terbuka <span className="pf-chip ml-1 normal-case">dari PRD v{prdVersion}</span>
                </h2>
                <p className="text-xs text-[color:var(--muted)] mb-3 leading-relaxed">
                  {openQs.length} keputusan belum terkunci di dalam PRD. Jawab → AI merevisi seluruh PRD dan pertanyaannya menyusut.
                </p>
                <ul className="space-y-1.5 mb-3">
                  {openQs.slice(0, 3).map((q) => (
                    <li key={q.no} className="text-xs leading-relaxed text-[color:var(--text)] line-clamp-2">
                      <span className="font-bold text-[color:var(--amber)] mr-1">{q.no}.</span>
                      {q.text}
                    </li>
                  ))}
                </ul>
                {openQs.length > 3 && (
                  <p className="text-[11px] text-[color:var(--muted)] mb-3">+{openQs.length - 3} lainnya…</p>
                )}
                <button onClick={openOpenQ} disabled={streaming} className="pf-btn pf-btn-primary w-full text-sm">
                  Jawab & Revisi PRD ({openQs.length})
                </button>
              </div>
            )}

            {/* validasi */}
            {validations.length > 0 && (
              <div className="pf-card p-4">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-3">Validasi Kualitas</h2>
                <div className="space-y-1.5">
                  {validations.map((v) => (
                    <div key={v.check_key} className="flex items-start gap-2 text-xs" title={JSON.stringify(v.detail)}>
                      <span>{v.status === "pass" ? "✅" : v.status === "warning" ? "⚠️" : "❌"}</span>
                      <span className={v.status === "pass" ? "text-[color:var(--muted)]" : "text-[color:var(--text)]"}>{v.check_key}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* regen section */}
            {content && (
              <div className="pf-card p-4">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-3">Regenerasi per-Section</h2>
                <select value={regenSection} onChange={(e) => setRegenSection(e.target.value)} className="pf-input !text-xs mb-2">
                  <option value="">— pilih section —</option>
                  {sections.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <textarea
                  value={regenInstruction}
                  onChange={(e) => setRegenInstruction(e.target.value)}
                  rows={3}
                  placeholder="mis. Tambahkan target retensi 30 hari 40%…"
                  className="pf-input !text-xs mb-2"
                />
                <button
                  onClick={regenerateSection}
                  disabled={streaming || !regenSection || !regenInstruction.trim()}
                  className="pf-btn pf-btn-primary w-full text-xs"
                >
                  ↻ Regenerasi Section Ini
                </button>
                <p className="pf-hint">Hanya section terpilih yang berubah — section lain tetap byte-identik.</p>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* ===== modal pertanyaan terbuka ===== */}
      {openQOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpenQOpen(false);
          }}
        >
          <div className="pf-card w-full max-w-3xl flex flex-col overflow-hidden" style={{ maxHeight: "92vh", boxShadow: "0 24px 80px rgba(0,0,0,0.6)" }}>
            <div className="flex items-center gap-3 px-6 py-4 border-b shrink-0" style={{ borderColor: "var(--border)" }}>
              <div>
                <h2 className="text-base font-bold">Jawab Pertanyaan Terbuka</h2>
                <p className="text-xs text-[color:var(--muted)]">
                  Dari section 15 PRD aktif. Kosong = AI memutuskan sendiri dengan asumsi paling aman ([asumsi]).
                </p>
              </div>
              <button onClick={() => setOpenQOpen(false)} className="pf-btn pf-btn-ghost ml-auto px-2 text-lg" title="Tutup (Esc)">✕</button>
            </div>
            <div className="flex-1 min-h-0 overflow-auto px-6 py-4 space-y-5">
              {openQLoading && (
                <div className="flex flex-col items-center justify-center py-12 gap-3 text-[color:var(--muted)]">
                  <span className="animate-spin text-2xl">◌</span>
                  <p className="text-sm">AI menyiapkan pilihan jawaban…</p>
                </div>
              )}
              {!openQLoading && openQError && (
                <p className="text-xs rounded-lg px-3 py-2 mb-1" style={{ background: "rgba(239,68,68,0.08)", color: "var(--amber)" }}>
                  {openQError} — lanjutkan dengan jawaban manual di bawah.
                </p>
              )}
              {!openQLoading &&
                (openQItems ?? []).map((q) => {
                  const setAnswer = (v: string | null) =>
                    setOpenQItems((prev) => prev ? prev.map((x) => (x.no === q.no ? { ...x, answer: v } : x)) : prev);
                  const isOther = q.answer !== null && q.answer !== "" && !q.options.some((o) => o.label === q.answer);
                  const selectedMulti = (q.answer ?? "").split(" | ").filter(Boolean);
                  const done = isAnswered(q.answer);
                  return (
                    <div
                      key={q.no}
                      className="rounded-xl p-4 border transition-colors"
                      style={{
                        background: done ? "rgba(16,185,129,0.04)" : "var(--surface-2)",
                        borderColor: done ? "rgba(16,185,129,0.25)" : "var(--border)",
                      }}
                    >
                      <div className="flex items-start gap-3 mb-1">
                        <span
                          className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mt-0.5"
                          style={{ background: done ? "var(--green)" : "#2b2b38", color: done ? "#fff" : "var(--muted)" }}
                        >
                          {done ? "✓" : q.no}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-relaxed">{q.question}</p>
                          {q.context_note && <p className="text-xs text-[color:var(--muted)] mt-1 leading-relaxed">{q.context_note}</p>}
                        </div>
                        {q.type !== "text" && (
                          <span className="pf-chip shrink-0 ml-auto" title={q.type === "choice" ? "Pilih satu" : "Boleh pilih beberapa"}>
                            {q.type === "choice" ? "pilih 1" : "pilih beberapa"}
                          </span>
                        )}
                      </div>

                      {q.options.length > 0 && (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((o) => {
                            const checked = q.type === "multi" ? selectedMulti.includes(o.label) : q.answer === o.label;
                            return (
                              <button
                                key={o.label}
                                type="button"
                                onClick={() => {
                                  if (q.type === "multi") {
                                    const next = checked ? selectedMulti.filter((x) => x !== o.label) : [...selectedMulti, o.label];
                                    setAnswer(next.join(" | "));
                                  } else {
                                    setAnswer(checked ? "" : o.label);
                                  }
                                }}
                                className="text-left rounded-lg px-3 py-2.5 border text-sm transition-all flex items-start gap-2"
                                style={{
                                  borderColor: checked ? "var(--accent)" : "var(--border)",
                                  background: checked ? "rgba(99,102,241,0.12)" : "var(--surface)",
                                  boxShadow: checked ? "0 0 0 1px var(--accent)" : "none",
                                }}
                              >
                                <span className="shrink-0 mt-0.5 w-4 flex justify-center" style={{ color: checked ? "var(--accent-hover)" : "var(--muted)" }}>
                                  {q.type === "multi" ? (checked ? "☑" : "☐") : checked ? "●" : "○"}
                                </span>
                                <span className="min-w-0">
                                  {o.recommended && (
                                    <span className="text-[color:var(--amber)] mr-1" title="Rekomendasi AI — pilihan paling aman">★</span>
                                  )}
                                  {o.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {q.options.length > 0 && (
                        <div className="mt-2">
                          <button
                            type="button"
                            onClick={() => setAnswer(isOther ? "" : "Lainnya: ")}
                            className="text-xs rounded-lg px-3 py-2 border border-dashed transition-colors flex items-center gap-2"
                            style={{
                              borderColor: isOther ? "var(--accent)" : "var(--border)",
                              color: isOther ? "var(--text)" : "var(--muted)",
                              background: isOther ? "rgba(99,102,241,0.08)" : "transparent",
                            }}
                          >
                            <span style={{ color: isOther ? "var(--accent-hover)" : "var(--muted)" }}>{isOther ? "●" : "○"}</span>
                            ✎ Lainnya — tulis sendiri
                          </button>
                          {isOther && (
                            <input
                              value={(q.answer ?? "").replace(/^Lainnya:\s*/, "")}
                              onChange={(e) => setAnswer(`Lainnya: ${e.target.value}`)}
                              autoFocus
                              placeholder="mis. hybrid — web dulu, mobile menyusul…"
                              className="pf-input mt-2"
                            />
                          )}
                        </div>
                      )}

                      {q.options.length === 0 && (
                        <textarea
                          value={q.answer ?? ""}
                          onChange={(e) => setAnswer(e.target.value)}
                          rows={2}
                          placeholder="Ketik jawaban — kosong = AI memakai [asumsi]"
                          className="pf-input mt-3"
                        />
                      )}
                    </div>
                  );
                })}
            </div>
            <div className="flex items-center gap-3 px-6 py-4 border-t shrink-0" style={{ borderColor: "var(--border)" }}>
              <p className="text-xs text-[color:var(--muted)]">★ = rekomendasi AI · kosong = [asumsi]</p>
              <div className="ml-auto flex gap-2">
                <button onClick={() => setOpenQOpen(false)} className="pf-btn text-sm">Tutup</button>
                <button onClick={submitOpenAnswers} disabled={streaming || openQLoading} className="pf-btn pf-btn-primary text-sm">
                  {streaming ? "Sedang revisi…" : `Revisi PRD (${(openQItems ?? []).length} jawaban)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== modal klarifikasi ===== */}
      {clarOpen && (
        <ClarificationModal
          items={clarifications}
          saving={clarSaving}
          onChange={(items) => setClarifications(items)}
          onClose={() => setClarOpen(false)}
          onSave={async () => {
            await saveAnswers();
            setClarOpen(false);
            setStatus("Jawaban klarifikasi tersimpan");
          }}
        />
      )}
    </main>
  );
}

/* ================= Modal Klarifikasi ================= */

function ClarificationModal({
  items,
  saving,
  onChange,
  onClose,
  onSave,
}: {
  items: ClarItem[];
  saving: boolean;
  onChange: (items: ClarItem[]) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const answered = items.filter((c) => isAnswered(c.answer)).length;
  const setAnswer = (orderNo: number, v: string) =>
    onChange(items.map((x) => (x.order_no === orderNo ? { ...x, answer: v } : x)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="pf-card w-full max-w-3xl flex flex-col overflow-hidden"
        style={{ maxHeight: "92vh", boxShadow: "0 24px 80px rgba(0,0,0,0.6)" }}
      >
        {/* header */}
        <div className="flex items-center gap-3 px-6 py-4 border-b shrink-0" style={{ borderColor: "var(--border)" }}>
          <div>
            <h2 className="text-base font-bold">Klarifikasi Sebelum Generate</h2>
            <p className="text-xs text-[color:var(--muted)]">
              Jawab yang tahu — sisanya kosongkan, AI akan pakai [asumsi] dan menandainya di PRD.
            </p>
          </div>
          <button onClick={onClose} className="pf-btn pf-btn-ghost ml-auto px-2 text-lg" title="Tutup (Esc)">✕</button>
        </div>

        {/* progress */}
        <div className="px-6 pt-4 shrink-0">
          <div className="flex items-center gap-3 mb-2">
            <div className="pf-bar flex-1">
              <div style={{ width: `${items.length ? (answered / items.length) * 100 : 0}%` }} />
            </div>
            <span className="text-xs text-[color:var(--muted)] tabular-nums shrink-0">
              {answered}/{items.length} terjawab
            </span>
          </div>
        </div>

        {/* daftar pertanyaan */}
        <div className="flex-1 min-h-0 overflow-auto px-6 py-2 space-y-5">
          {items.map((c) => {
            const isOther = c.answer !== null && c.answer !== "" && !c.options.some((o) => o.label === c.answer);
            const selectedMulti = (c.answer ?? "").split(" | ").filter(Boolean);
            const done = isAnswered(c.answer);
            return (
              <div
                key={c.order_no}
                className="rounded-xl p-4 border transition-colors"
                style={{
                  background: done ? "rgba(16,185,129,0.04)" : "var(--surface-2)",
                  borderColor: done ? "rgba(16,185,129,0.25)" : "var(--border)",
                }}
              >
                <div className="flex items-start gap-3 mb-1">
                  <span
                    className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mt-0.5"
                    style={{ background: done ? "var(--green)" : "#2b2b38", color: done ? "#fff" : "var(--muted)" }}
                  >
                    {done ? "✓" : c.order_no}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-relaxed">{c.question}</p>
                    {c.context_note && <p className="text-xs text-[color:var(--muted)] mt-1 leading-relaxed">{c.context_note}</p>}
                  </div>
                  {c.type !== "text" && (
                    <span className="pf-chip shrink-0 ml-auto" title={c.type === "choice" ? "Pilih satu" : "Boleh pilih beberapa"}>
                      {c.type === "choice" ? "pilih 1" : "pilih beberapa"}
                    </span>
                  )}
                </div>

                {c.options.length > 0 && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {c.options.map((o) => {
                      const checked = c.type === "multi" ? selectedMulti.includes(o.label) : c.answer === o.label;
                      return (
                        <button
                          key={o.label}
                          type="button"
                          onClick={() => {
                            if (c.type === "multi") {
                              const next = checked ? selectedMulti.filter((x) => x !== o.label) : [...selectedMulti, o.label];
                              setAnswer(c.order_no, next.join(" | "));
                            } else {
                              setAnswer(c.order_no, checked ? "" : o.label);
                            }
                          }}
                          className="text-left rounded-lg px-3 py-2.5 border text-sm transition-all flex items-start gap-2"
                          style={{
                            borderColor: checked ? "var(--accent)" : "var(--border)",
                            background: checked ? "rgba(99,102,241,0.12)" : "var(--surface)",
                            boxShadow: checked ? "0 0 0 1px var(--accent)" : "none",
                          }}
                        >
                          <span
                            className="shrink-0 mt-0.5 w-4 flex justify-center"
                            style={{ color: checked ? "var(--accent-hover)" : "var(--muted)" }}
                          >
                            {c.type === "multi" ? (checked ? "☑" : "☐") : checked ? "●" : "○"}
                          </span>
                          <span className="min-w-0">
                            {o.recommended && (
                              <span className="text-[color:var(--amber)] mr-1" title="Rekomendasi AI — pilihan paling aman">
                                ★
                              </span>
                            )}
                            {o.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Lainnya + jawaban manual */}
                {c.options.length > 0 && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => setAnswer(c.order_no, isOther ? "" : "Lainnya: ")}
                      className="text-xs rounded-lg px-3 py-2 border border-dashed transition-colors flex items-center gap-2"
                      style={{
                        borderColor: isOther ? "var(--accent)" : "var(--border)",
                        color: isOther ? "var(--text)" : "var(--muted)",
                        background: isOther ? "rgba(99,102,241,0.08)" : "transparent",
                      }}
                    >
                      <span style={{ color: isOther ? "var(--accent-hover)" : "var(--muted)" }}>{isOther ? "●" : "○"}</span>
                      ✎ Lainnya — tulis sendiri
                    </button>
                    {isOther && (
                      <input
                        value={(c.answer ?? "").replace(/^Lainnya:\s*/, "")}
                        onChange={(e) => setAnswer(c.order_no, `Lainnya: ${e.target.value}`)}
                        autoFocus
                        placeholder="mis. hybrid — web dulu, mobile menyusul…"
                        className="pf-input mt-2"
                      />
                    )}
                  </div>
                )}

                {c.options.length === 0 && (
                  <textarea
                    value={c.answer ?? ""}
                    onChange={(e) => setAnswer(c.order_no, e.target.value)}
                    rows={2}
                    placeholder="Ketik jawaban — kosong = AI memakai [asumsi]"
                    className="pf-input mt-3"
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* footer */}
        <div className="flex items-center gap-3 px-6 py-4 border-t shrink-0" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs text-[color:var(--muted)]">
            ★ = rekomendasi AI · kosong = [asumsi] bertanda di PRD
          </p>
          <div className="ml-auto flex gap-2">
            <button onClick={onClose} className="pf-btn text-sm">Tutup</button>
            <button onClick={onSave} disabled={saving} className="pf-btn pf-btn-primary text-sm">
              {saving ? "Menyimpan…" : `Simpan & Tutup (${answered}/${items.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
