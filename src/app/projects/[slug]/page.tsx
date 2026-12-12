"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import MarkdownPreview from "@/components/MarkdownPreview";
import { DESIGN_PRESETS, normalizeKind } from "@/lib/prompts";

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
  import: "import",
};

/** Jawaban dianggap isi bila ada teks selain placeholder "Lainnya:" kosong. */
function isAnswered(a: string | null): boolean {
  const t = (a ?? "").trim();
  return Boolean(t) && t !== "Lainnya:";
}

export default function Workspace() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [project, setProject] = useState<{
    id: string;
    name: string;
    status: string;
    output_language: string;
    slug: string;
    meta?: { targetUser?: string; platform?: string; contractNote?: string; kind?: "new" | "feature" | "change"; designPreset?: string };
    repo_path?: string | null;
    repo_context_at?: number | null;
    repo_context_stats?: { files?: number; chars?: number; truncated?: string[] } | null;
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
  const [tab, setTab] = useState<"preview" | "edit" | "design" | "versions" | "diff" | "think">("preview");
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
  // konteks kontrak repo — dikirim ke AI di tiap generate proyek ini (dan clone-nya)
  const [contractNote, setContractNote] = useState("");
  const [contractBusy, setContractBusy] = useState(false);
  const [repoPath, setRepoPath] = useState(() => (typeof window !== "undefined" ? localStorage.getItem("pf-repo-path") ?? "" : ""));
  // recon repo: context pack kondisi aktual (tree + git + file terpilih) — dipakai generate/klarifikasi
  const [reconBusy, setReconBusy] = useState(false);
  const [reconInfo, setReconInfo] = useState<{ path: string; at: number; stats: { files?: number; chars?: number; truncated?: string[] } } | null>(null);
  const [agentCount, setAgentCount] = useState<number | null>(null);

  // konfigurasi LLM efektif untuk streaming berjalan — dikirim server via SSE "meta",
  // diperbarui live kalau user mengubah Settings saat generate masih jalan
  const [llmMeta, setLlmMeta] = useState<{ model: string; effort: string; max_tokens: number } | null>(null);

  // toast: pemberitahuan penting (error/warn/ok) — auto-dismiss, error lebih lama
  const [toasts, setToasts] = useState<{ id: number; kind: "error" | "warn" | "ok"; text: string }[]>([]);
  const toastSeq = useRef(0);
  const pushToast = useCallback((kind: "error" | "warn" | "ok", text: string) => {
    const id = ++toastSeq.current;
    setToasts((t) => [...t.slice(-4), { id, kind, text }]);
    const ttl = kind === "error" ? 15000 : kind === "warn" ? 9000 : 5000;
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ttl);
  }, []);

  // live update badge konfigurasi saat Settings diubah di tab/halaman lain
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel("pf-settings");
      ch.onmessage = () => {
        fetch("/api/settings").then((r) => r.json()).then((d) => {
          const s = d.setting;
          if (s.model) setLlmMeta({ model: s.model, effort: s.reasoning_effort || "default", max_tokens: s.max_tokens ?? 179200 });
        });
      };
    } catch {}
    return () => { try { ch?.close(); } catch {} };
  }, []);
  const [agentPrompt, setAgentPrompt] = useState<string | null>(null);
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [designBusy, setDesignBusy] = useState(false);
  const [hasDesign, setHasDesign] = useState(false);
  const [designMd, setDesignMd] = useState("");
  const [savedDesignMd, setSavedDesignMd] = useState("");
  const [designView, setDesignView] = useState<"preview" | "edit">("preview");
  const [designPreset, setDesignPreset] = useState("auto");
  const [designValidations, setDesignValidations] = useState<{ key: string; status: "pass" | "warning" | "fail"; detail: Record<string, unknown> }[]>([]);
  const [parentDesignAvailable, setParentDesignAvailable] = useState(false);
  const [parentProjectName, setParentProjectName] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const thinkRef = useRef<HTMLDivElement>(null);

  // Pertanyaan Terbuka dari PRD aktif (section 15 untuk new, section 11 untuk feature, section 9 untuk change)
  const { openQs, openQSectionNo } = useMemo(() => {
    const lines = content.split(/\r?\n/);
    const matches = Array.from(content.matchAll(/^##\s+(?:(\d+)\.\s+)?(.+)$/gm));
    if (!matches.length) return { openQs: [], openQSectionNo: null as number | null };
    const targetMatch =
      matches.find((m) => /pertanyaan terbuka|open questions/i.test(m[2])) ?? matches[matches.length - 1];
    const headingText = targetMatch[2] ?? "";
    if (/asumsi|assumption/i.test(headingText) && !/pertanyaan terbuka|open questions/i.test(headingText)) {
      return { openQs: [], openQSectionNo: targetMatch[1] ? Number(targetMatch[1]) : null };
    }
    const secStartLine = lines.findIndex((l) => l.trim() === targetMatch[0].trim());
    if (secStartLine === -1) return { openQs: [], openQSectionNo: null as number | null };
    const secNo = targetMatch[1] ? Number(targetMatch[1]) : null;
    const isCombinedFeatureSec = secNo === 11 && /urutan|implementation/i.test(headingText);
    let collecting = !isCombinedFeatureSec;
    const qs: { no: number; text: string }[] = [];
    for (let i = secStartLine + 1; i < lines.length; i++) {
      if (/^#{1,2}\s/.test(lines[i])) break;
      if (!collecting && /pertanyaan terbuka|open questions/i.test(lines[i])) {
        collecting = true;
        continue;
      }
      if (!collecting && /^\s*\d+[.)]\s+.+\?/.test(lines[i])) {
        collecting = true;
      }
      if (collecting) {
        const m = lines[i].match(/^\s*(\d+)[.)]\s+(.+)/);
        if (m && !/tidak ada|none\b/i.test(m[2])) qs.push({ no: Number(m[1]), text: m[2].trim() });
      }
    }
    return { openQs: qs, openQSectionNo: secNo };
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
    setContractNote(data.project.meta?.contractNote ?? "");
    setReconInfo(
      data.project.repo_context_at
        ? {
            path: data.project.repo_path ?? "",
            at: data.project.repo_context_at,
            stats: data.project.repo_context_stats ?? {},
          }
        : null
    );
    setDesignPreset(data.project.meta?.designPreset ?? "auto");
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
    const ds = await fetch(`/api/projects/${slug}/design`).then((r) => r.json());
    if (ds.design_md) {
      setHasDesign(true);
      setDesignMd(ds.design_md);
      setSavedDesignMd(ds.design_md);
      setDesignValidations(ds.validations ?? []);
    }
    setParentDesignAvailable(Boolean(ds.parent_design_available));
    setParentProjectName(ds.parent_project_name ?? null);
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
        const msg = `Error: ${data.error ?? res.status}`;
        setStatus(msg);
        pushToast("error", data.error ? `Gagal: ${data.error}` : `Gagal: server merespons ${res.status}`);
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
              if (ev.type === "meta") {
                setLlmMeta({ model: ev.model ?? "", effort: ev.effort ?? "default", max_tokens: ev.max_tokens ?? 0 });
              }
              if (ev.type === "warn") { setStatus(ev.message); pushToast("warn", ev.message); }
              if (ev.type === "error") { setStatus(`Error: ${ev.message}`); pushToast("error", ev.message); }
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
                const fails = (ev.validations ?? []).filter((v: { status?: string }) => v.status === "fail").length;
                pushToast("ok", `PRD v${ev.version_no} tersimpan${fails ? ` — ${fails} validasi gagal (cek panel validasi)` : ""}`);
              }
            } catch {}
          }
        }
      }
      if (!done && acc) {
        setStatus("Stream terputus di tengah jalan — teks sejauh ini tetap tersimpan di editor (autosave). Jalankan lagi atau regen section yang hilang.");
        pushToast("error", "Koneksi stream terputus tanpa tanda selesai. Teks sejauh ini tetap ada — jalankan ulang generate atau regen section yang hilang.");
      }
      setSavedContent(acc);
      loadVersions();
      fetch(`/api/projects/${slug}`).then((r) => r.json()).then((d) => setProject(d.project));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(`Error: ${msg}`);
      pushToast("error", `Koneksi ke server gagal: ${msg}`);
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

  /** Generate DESIGN.md via LLM (dengan arah visual preset). */
  async function generateDesign(openAgentAfter = false) {
    setDesignBusy(true);
    setStatus("Menyusun DESIGN.md (arsitektur UI, token, blueprint, & aturan anti-slop)…");
    try {
      const res = await fetch(`/api/projects/${slug}/design`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset: designPreset }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setHasDesign(true);
      setDesignMd(data.design_md ?? "");
      setSavedDesignMd(data.design_md ?? "");
      setDesignValidations(data.validations ?? []);
      setStatus("DESIGN.md tersimpan — siap direview dan dipakai sebagai sumber kebenaran FE.");
      pushToast("ok", "DESIGN.md berhasil disusun dan divalidasi");
      if (openAgentAfter) await loadAgentPrompt();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(`Error: ${msg}`);
      pushToast("error", msg);
    } finally {
      setDesignBusy(false);
    }
  }

  /** Simpan edit manual DESIGN.md ke database. */
  async function saveDesign() {
    if (!designMd.trim()) return;
    setDesignBusy(true);
    try {
      const res = await fetch(`/api/projects/${slug}/design`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ design_md: designMd }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setHasDesign(true);
      setSavedDesignMd(designMd);
      setDesignValidations(data.validations ?? []);
      setStatus("DESIGN.md tersimpan");
      pushToast("ok", "Perubahan DESIGN.md tersimpan");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(`Error: ${msg}`);
      pushToast("error", msg);
    } finally {
      setDesignBusy(false);
    }
  }

  async function loadAgentPrompt() {
    setAgentLoading(true);
    try {
      const res = await fetch(`/api/projects/${slug}/agent-prompt`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setAgentPrompt(data.prompt);
      setAgentCount(data.char_count ?? null);
      setAgentOpen(true);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setAgentLoading(false);
    }
  }

  const dirty = content !== savedContent;
  const designDirty = designMd !== savedDesignMd;
  const projectKind = normalizeKind(project?.meta?.kind);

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
          {projectKind === "feature" && (
            <span className="pf-chip bg-[rgba(56,189,248,0.15)] text-sky-300 !border-0">fitur baru</span>
          )}
          {projectKind === "change" && (
            <span className="pf-chip bg-[rgba(245,158,11,0.12)] text-amber-300 !border-0">perubahan</span>
          )}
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
              ⎘ {projectKind === "new" ? "diadaptasi dari" : "induk:"} {source.name}
            </Link>
          )}
          <div className="ml-auto flex gap-2">
            {content && (
              <Link
                href={`/projects/clone?source=${project.id}&mode=feature`}
                className="pf-btn text-xs"
                title="Buat PRD fitur tambahan baru berdasarkan proyek ini"
              >
                + Tambah Fitur
              </Link>
            )}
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
              {llmMeta && (
                <span
                  className="ml-auto shrink-0 font-mono text-[10px] px-2 py-0.5 rounded"
                  style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                  title="Konfigurasi LLM efektif untuk stream ini — ikut berubah kalau Settings diubah saat streaming (berlaku di segmen berikutnya)"
                >
                  {llmMeta.model} · effort {llmMeta.effort} · max {llmMeta.max_tokens.toLocaleString("id-ID")}
                </span>
              )}
              {streaming && !llmMeta && <span className="ml-auto text-[color:var(--muted)]">jangan tutup tab</span>}
            </div>

            {/* toast: notifikasi error/warn/sukses */}
            <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
              {toasts.map((t) => (
                <div
                  key={t.id}
                  onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
                  className={`cursor-pointer rounded-lg px-4 py-3 text-xs shadow-lg border ${
                    t.kind === "error"
                      ? "bg-red-950/95 text-red-200 border-red-800"
                      : t.kind === "warn"
                        ? "bg-amber-950/95 text-amber-200 border-amber-800"
                        : "bg-emerald-950/95 text-emerald-200 border-emerald-800"
                  }`}
                  role="status"
                >
                  <span className="font-semibold mr-1">{t.kind === "error" ? "✕" : t.kind === "warn" ? "⚠" : "✓"}</span>
                  {t.text}
                </div>
              ))}
            </div>

            {/* tabs */}
            <div className="flex flex-wrap gap-1 border-b px-3 pt-2" style={{ borderColor: "var(--border)" }}>
              {([
                ["preview", "👁 Preview"],
                ["edit", "✎ Editor"],
                ["design", `🎨 DESIGN.md${hasDesign ? " ✓" : ""}`],
                ["versions", `🕘 Versi (${versions.length})`],
                ["diff", "⇄ Diff"],
                ...(thinkText ? [["think", `🧠 Thinking (${(thinkText.length / 1000).toFixed(1)}k)`] as const] : []),
              ] as const).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => {
                    setTab(k);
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
                <MarkdownPreview
                  content={content}
                  streaming={streaming}
                  emptyHtml={'<p style="color:var(--muted)">Belum ada PRD — klik <strong>✦ Generate PRD</strong>.</p>'}
                />
              )}
              {tab === "design" && (
                <div className="flex flex-col h-full">
                  <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                    <select
                      value={designPreset}
                      onChange={(e) => setDesignPreset(e.target.value)}
                      className="pf-input !w-auto !py-1.5 text-xs"
                      title="Arah visual FE untuk DESIGN.md"
                    >
                      {DESIGN_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                    <button
                      onClick={() => generateDesign(false)}
                      disabled={designBusy || streaming || !content}
                      className="pf-btn pf-btn-primary !py-1.5 text-xs"
                    >
                      {designBusy ? "⏳ Menyusun…" : hasDesign ? "↻ Regenerasi DESIGN.md" : "🎨 Generate DESIGN.md"}
                    </button>
                    {designMd && (
                      <>
                        <div className="pf-seg">
                          <button type="button" className={designView === "preview" ? "on" : ""} onClick={() => setDesignView("preview")}>Preview</button>
                          <button type="button" className={designView === "edit" ? "on" : ""} onClick={() => setDesignView("edit")}>Edit</button>
                        </div>
                        <button
                          onClick={saveDesign}
                          disabled={designBusy || !designDirty}
                          className="pf-btn !py-1.5 text-xs"
                        >
                          💾 Simpan
                        </button>
                        <button
                          onClick={() => {
                            const a = document.createElement("a");
                            a.href = `/api/projects/${slug}/design?download=1`;
                            a.download = "";
                            a.click();
                          }}
                          className="pf-btn !py-1.5 text-xs"
                        >
                          ⬇ Download
                        </button>
                      </>
                    )}
                  </div>
                  {projectKind !== "new" && parentDesignAvailable && !hasDesign && (
                    <div className="px-4 py-2 text-xs border-b" style={{ borderColor: "var(--border)", background: "rgba(16,185,129,0.08)", color: "#6ee7b7" }}>
                      Produk induk ({parentProjectName}) sudah punya <code>DESIGN.md</code> — Agent Prompt otomatis mewarisinya. Generate di sini jika fitur ini butuh token/komponen tambahan khusus.
                    </div>
                  )}
                  {designValidations.length > 0 && (
                    <div className="flex flex-wrap gap-3 px-4 py-2 border-b text-[11px]" style={{ borderColor: "var(--border)" }}>
                      {designValidations.map((v) => (
                        <span key={v.key} title={JSON.stringify(v.detail)} className={v.status === "pass" ? "text-[color:var(--green)]" : "text-[color:var(--amber)]"}>
                          {v.status === "pass" ? "✅" : "⚠️"} {v.key}
                        </span>
                      ))}
                    </div>
                  )}
                  {!designMd ? (
                    <div className="p-8 text-center text-sm text-[color:var(--muted)] space-y-2">
                      <p className="font-medium text-[color:var(--text)]">DESIGN.md belum dibuat untuk proyek ini</p>
                      <p className="text-xs max-w-md mx-auto leading-relaxed">
                        DESIGN.md mengunci arah visual, arsitektur layout, CSS tokens, blueprint halaman, 5 UI states, dan aturan anti-AI-slop sebelum frontend dibangun.
                      </p>
                    </div>
                  ) : designView === "preview" ? (
                    <MarkdownPreview content={designMd} />
                  ) : (
                    <textarea
                      value={designMd}
                      onChange={(e) => setDesignMd(e.target.value)}
                      spellCheck={false}
                      className="w-full flex-1 min-h-[55vh] bg-transparent p-5 font-mono text-xs outline-none resize-none"
                      style={{ lineHeight: 1.7 }}
                    />
                  )}
                </div>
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

            {/* agent prompt — PRD + DESIGN.md + aturan anti-slop untuk agentic coding AI */}
            {content && (
            <div className="pf-card p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-3">Konteks kontrak repo (untuk clone/generate)</h2>
              <p className="text-xs text-[color:var(--muted)] mb-2 leading-relaxed">
                Tempel kontrak yang harus dipatuhi PRD (mis. kontrak module repo target). Disimpan sekali di proyek ini — otomatis dikirim ke AI <b>setiap</b> generate, termasuk hasil clone dari proyek ini. Tidak perlu menulisnya di tiap ide.
              </p>
              <textarea
                value={contractNote}
                onChange={(e) => setContractNote(e.target.value)}
                rows={4}
                placeholder="mis. baris kontrak module KitForge (route /apps/..., permission v1, registry.ts, tanpa hotkey global)…"
                className="pf-input font-mono text-[11px]"
              />
              <div className="mt-2 space-y-2">
                <div>
                  <label className="text-[11px] text-[color:var(--muted)] block mb-1">Path repo di server atau URL repo (mis. E:\App\KitForge / https://github.com/user/repo)</label>
                  <div className="flex items-center gap-2">
                    <input
                      value={repoPath}
                      onChange={(e) => setRepoPath(e.target.value)}
                      placeholder="E:\App\KitForge atau https://github.com/user/repo"
                      className="pf-input font-mono text-[11px] flex-1 min-w-0"
                    />
                    <button
                      onClick={async () => {
                        setContractBusy(true);
                        try {
                          const res = await fetch(`/api/projects/${slug}/import-contract`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ repo_path: repoPath }),
                          });
                          const data = await res.json().catch(() => ({}));
                          if (res.ok) {
                            setContractNote(data.contract_note);
                            try {
                              localStorage.setItem("pf-repo-path", repoPath.trim());
                              const paths: string[] = JSON.parse(localStorage.getItem("pf-repo-paths") ?? "[]");
                              if (!paths.includes(repoPath.trim())) localStorage.setItem("pf-repo-paths", JSON.stringify([repoPath.trim(), ...paths].slice(0, 8)));
                            } catch {}
                            setStatus(`Kontrak diambil dari repo: ${data.files.join(", ")} (${(data.chars ?? 0).toLocaleString("id-ID")} kar)`);
                          } else {
                            setStatus(`Error: ${data.error ?? res.status}`);
                          }
                        } finally {
                          setContractBusy(false);
                        }
                      }}
                      disabled={contractBusy || !repoPath.trim()}
                      className="pf-btn text-xs whitespace-nowrap"
                      title="Baca AGENTS.md/CLAUDE.md + docs/*.md kontrak dari repo, isi kolom di atas otomatis"
                    >
                      ⬇ Ambil kontrak
                    </button>
                  </div>
                </div>
              </div>
              <button
                onClick={async () => {
                  setContractBusy(true);
                  try {
                    const res = await fetch(`/api/projects/${slug}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ meta: { ...(project?.meta ?? {}), contractNote } }),
                    });
                    if (res.ok) setStatus("Konteks kontrak tersimpan.");
                  } finally {
                    setContractBusy(false);
                  }
                }}
                disabled={contractBusy || (project?.meta?.contractNote ?? "") === contractNote}
                className="pf-btn text-xs mt-2"
              >
                {contractBusy ? "⏳ Menyimpan…" : "💾 Simpan Konteks"}
              </button>

              {/* Recon repo — context pack kondisi aktual untuk generate/klarifikasi */}
              <div className="mt-4 pt-3 border-t border-[color:var(--border)]">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-2">Recon repo (PRD feature/change)</h3>
                <p className="text-xs text-[color:var(--muted)] mb-2 leading-relaxed">
                  Scan repo: struktur + git log + file kunci, lalu AI memilih file relevan dengan ide ini —
                  hasilnya context pack kondisi <b>aktual</b> aplikasi, otomatis dikirim ke AI tiap generate & klarifikasi. Bukan dokumen basi.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      if (!repoPath.trim()) return setStatus("Isi path repo dulu di kolom path di atas.");
                      setReconBusy(true);
                      setStatus("Merecon repo (struktur → pemilihan file oleh AI → baca file)…");
                      try {
                        const res = await fetch(`/api/projects/${slug}/recon`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ repo_path: repoPath }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok) {
                          setReconInfo({ path: data.repo_path, at: data.at, stats: data.stats ?? {} });
                          try {
                            localStorage.setItem("pf-repo-path", repoPath.trim());
                            const paths: string[] = JSON.parse(localStorage.getItem("pf-repo-paths") ?? "[]");
                            if (!paths.includes(repoPath.trim())) localStorage.setItem("pf-repo-paths", JSON.stringify([repoPath.trim(), ...paths].slice(0, 8)));
                          } catch {}
                          setStatus(`Recon selesai: ${data.stats?.files ?? 0} file terpilih, ${(data.stats?.chars ?? 0).toLocaleString("id-ID")} kar${(data.stats?.truncated ?? []).length ? `, ${data.stats.truncated.length} dilewati/dipotong` : ""}`);
                        } else {
                          setStatus(`Error recon: ${data.error ?? res.status}`);
                        }
                      } finally {
                        setReconBusy(false);
                      }
                    }}
                    disabled={reconBusy || !repoPath.trim()}
                    className="pf-btn text-xs whitespace-nowrap"
                    title="Scan repo 2-pass: URL di-clone (shallow) atau path dibaca langsung; tree + git + file kunci, AI pilih file relevan, simpan context pack ke proyek"
                  >
                    {reconBusy ? "⏳ Merecon…" : "🔎 Recon Repo"}
                  </button>
                  {reconInfo && (
                    <span className="text-[11px] text-[color:var(--muted)] tabular-nums">
                      ✓ {reconInfo.path} — {new Date(reconInfo.at).toLocaleString("id-ID")} · {reconInfo.stats.files ?? 0} file · {(reconInfo.stats.chars ?? 0).toLocaleString("id-ID")} kar
                    </span>
                  )}
                </div>
                {(reconInfo?.stats?.truncated ?? []).length > 0 && (
                  <p className="text-[11px] text-[color:var(--amber)] mt-1">
                    Dilewati/dipotong: {reconInfo!.stats.truncated!.join(", ")}
                  </p>
                )}
              </div>
            </div>
            )}

            {content && (
              <div className="pf-card p-4">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-3">Agent Prompt</h2>
                <p className="text-xs text-[color:var(--muted)] mb-3 leading-relaxed">
                  Prompt implementasi siap-tempel untuk Claude Code / Cursor / agent coding —
                  aturan anti-slop{" "}
                  {hasDesign ? (
                    <span className="text-[color:var(--green)]">+ DESIGN.md terpasang ✓</span>
                  ) : parentDesignAvailable ? (
                    <span className="text-[color:var(--green)]">+ mewarisi DESIGN.md induk ✓</span>
                  ) : (
                    <span className="text-[color:var(--amber)]">(DESIGN.md belum digenerate — disarankan untuk anti-AI-slop)</span>
                  )}
                </p>
                {agentCount !== null && (
                  <p className="pf-hint mb-3">Total {(agentCount ?? 0).toLocaleString("id-ID")} karakter — terbesar biasanya isi PRD itu sendiri.</p>
                )}
                <div className="space-y-2">
                  <button
                    onClick={() => generateDesign(true)}
                    disabled={designBusy || streaming}
                    className={`pf-btn w-full text-xs ${hasDesign || parentDesignAvailable ? "" : "pf-btn-primary"}`}
                  >
                    {designBusy ? "⏳ Menyusun…" : hasDesign ? "↻ Regenerasi DESIGN.md" : "🎨 Generate DESIGN.md"}
                  </button>
                  <button onClick={loadAgentPrompt} disabled={agentLoading} className="pf-btn pf-btn-primary w-full text-xs">
                    {agentLoading ? "⏳ Menyusun…" : "🤖 Susun Prompt Agent"}
                  </button>
                </div>
                {agentOpen && agentPrompt && (
                  <div className="mt-3 space-y-2">
                    <p className="text-[11px] text-[color:var(--muted)] tabular-nums">
                      {agentPrompt.length.toLocaleString("id-ID")} karakter — tempel sebagai prompt pertama di agent.
                    </p>
                    <button
                      onClick={() => {
                        const a = document.createElement("a");
                        a.href = `/api/projects/${slug}/design?download=1`;
                        a.download = "";
                        a.click();
                      }}
                      disabled={!hasDesign}
                      className="pf-btn w-full text-xs"
                      title="Download DESIGN.md sebagai file — simpan di root repo target supaya prompt ringkas valid"
                    >
                      ⬇ DESIGN.md (file)
                    </button>
                    <button
                      onClick={async () => {
                        const res = await fetch(`/api/projects/${slug}/agent-prompt?embed=0&prd_file=${encodeURIComponent("docs/prd-" + slug + ".md")}`);
                        const data = await res.json().catch(() => ({}));
                        if (res.ok) {
                          navigator.clipboard.writeText(data.prompt).then(() => setStatus(`Prompt ringkas disalin (${(data.char_count ?? 0).toLocaleString("id-ID")} kar) — PRD dibaca agent dari file di repo`));
                        } else {
                          setStatus(`Error: ${data.error ?? res.status}`);
                        }
                      }}
                      className="pf-btn w-full text-xs"
                      title="Aturan + instruksi baca file PRD/AGENTS.md/DESIGN.md dari repo — tanpa embed isi (jauh lebih kecil)"
                    >
                      📋 Copy Prompt Ringkas (baca file dari repo)
                    </button>
                    <button
                      onClick={() => navigator.clipboard.writeText(agentPrompt).then(() => setStatus("Prompt agent disalin — tinggal tempel ke Claude Code / Cursor"))}
                      className="pf-btn w-full text-xs"
                    >
                      📋 Copy Prompt Agent
                    </button>
                    <button
                      onClick={async () => {
                        const a = document.createElement("a");
                        a.href = `/api/projects/${slug}/agent-prompt?mode=raw&embed=0&prd_file=${encodeURIComponent("docs/prd-" + slug + ".md")}`;
                        a.download = "";
                        a.click();
                      }}
                      className="pf-btn w-full text-xs"
                    >
                      ⬇ Download .txt
                    </button>
                    <details>
                      <summary className="text-xs text-[color:var(--muted)] cursor-pointer select-none">Preview</summary>
                      <pre className="mt-2 max-h-64 overflow-auto text-[11px] leading-relaxed whitespace-pre-wrap break-words rounded-lg p-2" style={{ background: "var(--surface-2)" }}>
                        {agentPrompt.slice(0, 4000)}{agentPrompt.length > 4000 ? "\n… (potong — copy untuk versi penuh)" : ""}
                      </pre>
                    </details>
                  </div>
                )}
              </div>
            )}

            {/* klarifikasi — ringkasan + tombol buka modal */}            <div className="pf-card p-4">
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
                  Dari section {openQSectionNo ?? 15} PRD aktif. Kosong = AI memutuskan sendiri dengan asumsi paling aman ([asumsi]).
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
