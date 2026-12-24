"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import PrototypePreview from "@/components/PrototypePreview";

interface ProjectInfo {
  id: string;
  name: string;
  slug: string;
  output_language: string;
  meta?: { platform?: string; kind?: string };
}

interface PrdInfo {
  version_no: number;
  language: string;
}

interface PrototypeItem {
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

function Banner({
  tone,
  children,
  action,
}: {
  tone: "error" | "ok" | "warn";
  children: ReactNode;
  action?: ReactNode;
}) {
  const palette =
    tone === "error"
      ? { background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.35)", color: "#fca5a5" }
      : tone === "warn"
        ? { background: "rgba(245,158,11,0.10)", border: "1px solid rgba(245,158,11,0.35)", color: "#fcd34d" }
        : { background: "rgba(16,185,129,0.10)", border: "1px solid rgba(16,185,129,0.35)", color: "#6ee7b7" };
  return (
    <div className="rounded-lg px-3 py-2 text-xs flex flex-wrap items-center gap-2" style={palette} role={tone === "error" ? "alert" : "status"}>
      <span className="min-w-0 break-words">{children}</span>
      {action}
    </div>
  );
}

export default function PrototypeWorkspacePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [prdInfo, setPrdInfo] = useState<PrdInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [pageLoading, setPageLoading] = useState(true);

  const [prototypes, setPrototypes] = useState<PrototypeItem[]>([]);
  const [activeKey, setActiveKey] = useState("");
  const [instruction, setInstruction] = useState("");
  const [viewportHint, setViewportHint] = useState<"mobile" | "desktop">("desktop");

  const [busy, setBusy] = useState(false);
  const [streamHtml, setStreamHtml] = useState("");
  const [progress, setProgress] = useState("");
  const [thinkText, setThinkText] = useState("");
  const [extractBusy, setExtractBusy] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addTitle, setAddTitle] = useState("");
  const [addRoute, setAddRoute] = useState("");
  const [addNotes, setAddNotes] = useState("");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastAction, setLastAction] = useState<{ type: "generate" | "extract"; pageKey?: string } | null>(null);

  const hasPrd = Boolean(prdInfo);
  const active = prototypes.find((p) => p.page_key === activeKey) ?? null;

  const loadAll = useCallback(async () => {
    setPageLoading(true);
    try {
      const pRes = await fetch(`/api/projects/${slug}`);
      const pData = await pRes.json().catch(() => ({}));
      if (!pRes.ok) {
        setLoadError(pData.error ?? `Proyek tidak ditemukan (${pRes.status})`);
        return;
      }
      setLoadError("");
      setProject(pData.project ?? null);
      setPrdInfo(
        pData.latest_prd?.content_md
          ? { version_no: pData.latest_prd.version_no, language: pData.latest_prd.language }
          : null
      );
      if (/mobile/i.test(pData.project?.meta?.platform ?? "")) setViewportHint("mobile");

      const protoRes = await fetch(`/api/projects/${slug}/prototypes`);
      const protoData = await protoRes.json().catch(() => ({}));
      if (!protoRes.ok) {
        setError(protoData.error ?? `Gagal memuat daftar halaman (${protoRes.status})`);
      } else {
        const list: PrototypeItem[] = protoData.prototypes ?? [];
        setPrototypes(list);
        setActiveKey((prev) => (prev && list.some((p) => p.page_key === prev) ? prev : list[0]?.page_key ?? ""));
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Gagal memuat halaman prototype");
    } finally {
      setPageLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function extractPrototypes() {
    if (!hasPrd) return;
    setExtractBusy(true);
    setError("");
    setNotice("");
    setLastAction({ type: "extract" });
    try {
      const res = await fetch(`/api/projects/${slug}/prototypes/extract`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      const list: PrototypeItem[] = data.prototypes ?? [];
      setPrototypes(list);
      setActiveKey((prev) => (prev && list.some((p) => p.page_key === prev) ? prev : list[0]?.page_key ?? ""));
      setNotice(`Ekstraksi selesai: ${data.added} halaman ditambah, ${data.kept} dipertahankan (${data.source}).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setExtractBusy(false);
    }
  }

  async function addPrototypePage() {
    if (!addTitle.trim()) return;
    setAddBusy(true);
    setError("");
    setNotice("");
    setLastAction(null);
    try {
      const res = await fetch(`/api/projects/${slug}/prototypes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: addTitle.trim(), route: addRoute.trim(), notes: addNotes.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      const created: PrototypeItem | undefined = data.prototype;
      if (created) {
        setPrototypes((prev) => [...prev, created]);
        setActiveKey(created.page_key);
      } else {
        const protoRes = await fetch(`/api/projects/${slug}/prototypes`);
        if (protoRes.ok) {
          const list: PrototypeItem[] = (await protoRes.json()).prototypes ?? [];
          setPrototypes(list);
        }
      }
      setAddTitle("");
      setAddRoute("");
      setAddNotes("");
      setAddOpen(false);
      setNotice("Halaman prototype ditambahkan.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setAddBusy(false);
    }
  }

  async function generatePrototype(pageKey: string) {
    if (!hasPrd || !pageKey) return;
    setBusy(true);
    setError("");
    setNotice("");
    setStreamHtml("");
    setThinkText("");
    setProgress("Menghubungkan…");
    setLastAction({ type: "generate", pageKey });
    try {
      const res = await fetch(`/api/projects/${slug}/prototypes/${encodeURIComponent(pageKey)}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instruction: instruction.trim(), viewport_hint: viewportHint }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let acc = "";
      let think = "";
      let hadError = false;
      let doneProto: PrototypeItem | null = null;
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
                setProgress("AI sedang berpikir…");
              } else if (ev.type === "content") {
                acc += ev.text;
                setStreamHtml(acc);
                setProgress("AI menulis HTML…");
              } else if (ev.type === "warn") {
                setProgress(ev.message);
              } else if (ev.type === "error") {
                hadError = true;
                setError(ev.message);
              } else if (ev.type === "done" && ev.prototype) {
                doneProto = ev.prototype as PrototypeItem;
              }
            } catch {}
          }
        }
      }
      if (doneProto) {
        const updated = doneProto;
        setStreamHtml("");
        setPrototypes((prev) => prev.map((p) => (p.page_key === pageKey ? updated : p)));
        setInstruction("");
        setNotice(`Prototype "${updated.title}" v${updated.version_no} tersimpan.`);
      } else if (!hadError) {
        setError(
          acc
            ? "Stream terputus di tengah — HTML sejauh ini tidak tersimpan (belum lengkap). Jalankan ulang generate."
            : "Tidak ada output dari model. Jalankan ulang generate."
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setBusy(false);
      setStreamHtml("");
      setProgress("");
      setThinkText("");
    }
  }

  function retryLastAction() {
    if (lastAction?.type === "generate" && lastAction.pageKey) {
      generatePrototype(lastAction.pageKey);
    } else if (lastAction?.type === "extract") {
      extractPrototypes();
    }
  }

  if (loadError) {
    return (
      <main className="min-h-screen p-6 flex flex-col items-center justify-center gap-3 text-center">
        <h1 className="text-sm font-semibold">Prototype workspace</h1>
        <p className="text-xs text-[color:var(--red)]">{loadError}</p>
        <div className="flex gap-2">
          <button onClick={loadAll} className="pf-btn text-xs">Coba Lagi</button>
          <Link href="/" className="pf-btn text-xs">← Dashboard</Link>
        </div>
      </main>
    );
  }

  const headerDisabled = !hasPrd || extractBusy || busy;
  const prdHint = "PRD belum ada — buka workspace proyek dan generate PRD dulu";
  const statusBadge =
    active && active.version_no > 0
      ? "bg-[rgba(16,185,129,0.15)] text-[color:var(--green)]"
      : "bg-[var(--surface-2)] text-[color:var(--muted)]";

  return (
    <main className="min-h-screen flex flex-col">
      {/* header */}
      <header
        className="sticky top-0 z-20 border-b backdrop-blur"
        style={{ borderColor: "var(--border)", background: "rgba(12,12,16,0.88)" }}
      >
        <div className="max-w-[1400px] mx-auto px-3 sm:px-4 py-3 flex flex-wrap items-center gap-2">
          <Link
            href={`/projects/${slug}`}
            className="pf-btn pf-btn-ghost px-2 text-sm shrink-0"
            title="Kembali ke workspace proyek"
          >
            ←
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold truncate">{project?.name ?? slug}</h1>
              <span className="pf-chip">Prototype</span>
              {prdInfo && <span className="pf-chip">PRD v{prdInfo.version_no} · {prdInfo.language}</span>}
            </div>
            <p className="text-[11px] text-[color:var(--muted)] truncate hidden sm:block">
              Mockup HTML/CSS statis per halaman — review layout visual cepat sebelum implementasi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={extractPrototypes}
              disabled={headerDisabled}
              className="pf-btn !py-1.5 text-xs"
              title={hasPrd ? "Ekstrak daftar halaman dari section Halaman & Alur UI PRD terbaru" : prdHint}
            >
              {extractBusy ? "⏳ Mengekstrak…" : "Ekstrak dari PRD"}
            </button>
            <button
              onClick={() => setAddOpen((v) => !v)}
              disabled={busy || addBusy}
              className="pf-btn !py-1.5 text-xs"
            >
              + Tambah Halaman
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-[1400px] w-full mx-auto px-3 sm:px-4 py-4 flex flex-col lg:flex-row gap-4 min-h-0">
        {/* sidebar */}
        <aside className="w-full lg:w-[300px] shrink-0 space-y-3 min-w-0">
          {addOpen && (
            <div className="pf-card p-3 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)]">Tambah Halaman</h2>
                <button onClick={() => setAddOpen(false)} className="text-[11px] text-[color:var(--muted)] hover:text-white">
                  Tutup
                </button>
              </div>
              <input
                value={addTitle}
                onChange={(e) => setAddTitle(e.target.value)}
                placeholder="Nama halaman (mis. Dashboard)"
                className="pf-input !py-1.5 !text-xs"
              />
              <input
                value={addRoute}
                onChange={(e) => setAddRoute(e.target.value)}
                placeholder="Route (mis. /dashboard)"
                className="pf-input !py-1.5 !text-xs"
              />
              <textarea
                value={addNotes}
                onChange={(e) => setAddNotes(e.target.value)}
                rows={2}
                placeholder="Catatan fungsi/komponen (opsional)"
                className="pf-input !py-1.5 !text-xs"
              />
              <button
                onClick={addPrototypePage}
                disabled={addBusy || !addTitle.trim()}
                className="pf-btn pf-btn-primary w-full !py-1.5 text-xs"
              >
                {addBusy ? "⏳ Menyimpan…" : "Simpan Halaman"}
              </button>
            </div>
          )}

          <div className="pf-card overflow-hidden">
            <div
              className="flex items-center justify-between gap-2 px-3 py-2.5 border-b"
              style={{ borderColor: "var(--border)" }}
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)]">Halaman</span>
              <span className="pf-chip">{prototypes.length}</span>
            </div>
            {!hasPrd && !pageLoading && (
              <p
                className="px-3 py-2 text-[11px] leading-relaxed border-b"
                style={{ borderColor: "var(--border)", color: "#fcd34d", background: "rgba(245,158,11,0.08)" }}
              >
                PRD belum ada — generate PRD dulu agar ekstraksi &amp; generate prototype aktif.{" "}
                <Link href={`/projects/${slug}`} className="underline">
                  Buka workspace
                </Link>
              </p>
            )}
            {pageLoading ? (
              <div className="p-2 space-y-1.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="animate-pulse rounded-lg" style={{ background: "var(--surface-2)", height: 52 }} />
                ))}
              </div>
            ) : prototypes.length === 0 ? (
              <p className="px-3 py-4 text-[11px] text-[color:var(--muted)] leading-relaxed">
                Belum ada halaman. Ekstrak dari PRD atau tambah halaman manual.
              </p>
            ) : (
              <div className="p-2 space-y-1 max-h-[calc(100vh-260px)] min-h-[96px] overflow-auto">
                {prototypes.map((p) => {
                  const isActive = active?.page_key === p.page_key;
                  return (
                    <button
                      key={p.page_key}
                      onClick={() => {
                        setActiveKey(p.page_key);
                        setError("");
                        setNotice("");
                      }}
                      className={`w-full text-left rounded-lg px-2.5 py-2 border transition-colors ${
                        isActive ? "bg-[#22222b]" : "hover:bg-[var(--surface-2)]"
                      }`}
                      style={{
                        borderColor: isActive ? "var(--accent)" : "var(--border)",
                        boxShadow: isActive ? "inset 3px 0 0 var(--accent)" : undefined,
                      }}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium truncate">{p.title}</span>
                        <span
                          className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                            p.version_no > 0 ? "bg-[rgba(16,185,129,0.15)] text-[color:var(--green)]" : ""
                          }`}
                          style={p.version_no > 0 ? undefined : { background: "var(--surface-2)", color: "var(--muted)" }}
                        >
                          {p.version_no > 0 ? `Tersedia v${p.version_no}` : "Belum dibuat"}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-[color:var(--muted)] truncate mt-0.5">
                        {p.route || "(tanpa route)"}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pf-card p-3 hidden lg:block">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-2">Alur kerja</h2>
            <ol className="space-y-1.5 text-[11px] leading-relaxed text-[color:var(--muted)] list-decimal pl-4">
              <li>Ekstrak daftar halaman dari PRD terbaru atau tambah manual.</li>
              <li>Pilih halaman, tambahkan instruksi bila perlu, lalu Generate Prototype.</li>
              <li>Review di viewport 390px / 1440px, iterasi, lalu Copy HTML atau Download .html.</li>
            </ol>
          </div>
        </aside>

        {/* main */}
        <section className="flex-1 min-w-0 space-y-3">
          {error && (
            <Banner
              tone="error"
              action={
                lastAction ? (
                  <button
                    onClick={retryLastAction}
                    disabled={busy || extractBusy}
                    className="pf-btn !py-1 text-xs ml-auto"
                  >
                    Coba Lagi
                  </button>
                ) : undefined
              }
            >
              ✕ {error}
            </Banner>
          )}
          {busy && progress && <Banner tone="warn">⏳ {progress}</Banner>}
          {notice && <Banner tone="ok">✓ {notice}</Banner>}

          {pageLoading ? (
            <div className="pf-card p-4 space-y-3" aria-busy="true">
              <div className="animate-pulse rounded-lg" style={{ background: "var(--surface-2)", height: 48 }} />
              <div className="animate-pulse rounded-lg" style={{ background: "var(--surface-2)", height: 56 }} />
              <div className="animate-pulse rounded-lg" style={{ background: "var(--surface-2)", height: 360 }} />
            </div>
          ) : prototypes.length === 0 ? (
            <div className="pf-card p-8 sm:p-12 text-center space-y-3">
              <div
                className="mx-auto w-11 h-11 rounded-xl flex items-center justify-center text-lg"
                style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
              >
                🧩
              </div>
              <h2 className="text-sm font-semibold">Belum ada halaman prototype</h2>
              <p className="text-xs text-[color:var(--muted)] max-w-md mx-auto leading-relaxed">
                Ekstrak daftar halaman dari section <em>Halaman &amp; Alur UI</em> PRD terbaru, lalu generate mockup
                HTML/CSS per halaman untuk review visual cepat sebelum masuk coding agent.
              </p>
              {!hasPrd && (
                <p className="text-xs text-[color:var(--amber)] max-w-md mx-auto leading-relaxed">
                  PRD belum ada —{" "}
                  <Link href={`/projects/${slug}`} className="underline">
                    buka workspace proyek
                  </Link>{" "}
                  untuk generate PRD terlebih dahulu.
                </p>
              )}
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  onClick={extractPrototypes}
                  disabled={headerDisabled}
                  className="pf-btn pf-btn-primary text-xs"
                  title={hasPrd ? "" : prdHint}
                >
                  {extractBusy ? "⏳ Mengekstrak…" : "Ekstrak Halaman dari PRD"}
                </button>
                <button onClick={() => setAddOpen(true)} disabled={busy} className="pf-btn text-xs">
                  + Tambah Manual
                </button>
              </div>
            </div>
          ) : active ? (
            <>
              <div className="pf-card p-3 sm:p-4 flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold truncate">{active.title}</h2>
                    <span className="pf-chip font-mono normal-case">{active.route || "(tanpa route)"}</span>
                    <span className={`pf-chip !border-0 ${statusBadge}`}>
                      {active.version_no > 0 ? `Tersedia v${active.version_no}` : "Belum dibuat"}
                    </span>
                  </div>
                  {active.summary && (
                    <p className="text-xs text-[color:var(--muted)] leading-relaxed mt-1">{active.summary}</p>
                  )}
                </div>
                <div className="text-[10px] text-[color:var(--muted)] font-mono truncate max-w-[240px] hidden sm:block">
                  {active.page_key}
                </div>
              </div>

              <div className="pf-card overflow-hidden">
                <PrototypePreview
                  html={busy && streamHtml ? streamHtml : active.html_content}
                  projectSlug={slug}
                  pageKey={active.page_key}
                  title={active.title}
                  versionNo={active.version_no}
                  model={active.model}
                  loading={busy}
                  thinkText={busy ? thinkText : ""}
                  onViewportChange={setViewportHint}
                />
              </div>

              <div className="pf-card p-3 sm:p-4 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <label className="text-[11px] text-[color:var(--muted)] block mb-1">
                      Instruksi iterasi (opsional)
                    </label>
                    <textarea
                      value={instruction}
                      onChange={(e) => setInstruction(e.target.value)}
                      rows={2}
                      disabled={busy || !hasPrd}
                      placeholder="Contoh: buat sidebar lebih ringkas, tambahkan empty state di tabel utama"
                      className="pf-input !py-1.5 !text-xs"
                    />
                  </div>
                  <button
                    onClick={() => generatePrototype(active.page_key)}
                    disabled={!hasPrd || busy || extractBusy}
                    title={hasPrd ? "" : prdHint}
                    className="pf-btn pf-btn-primary text-xs whitespace-nowrap"
                  >
                    {busy
                      ? "⏳ Menyusun HTML…"
                      : active.version_no > 0
                        ? "Iterasi Ulang"
                        : "Generate Prototype"}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[color:var(--muted)]">
                  <span>
                    Viewport hint: <strong className="text-[color:var(--text)]">{viewportHint}</strong>
                  </span>
                  {active.version_no > 0 && active.last_instruction && (
                    <span className="truncate max-w-full">· Instruksi terakhir: {active.last_instruction}</span>
                  )}
                  {!hasPrd && (
                    <span className="text-[color:var(--amber)]">
                      · PRD belum ada —{" "}
                      <Link href={`/projects/${slug}`} className="underline">
                        generate PRD dulu
                      </Link>
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="pf-card p-8 text-center text-xs text-[color:var(--muted)]">
              Pilih halaman di sidebar untuk mulai.
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
