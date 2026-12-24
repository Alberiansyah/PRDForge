"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface PrototypePreviewProps {
  html: string;
  projectSlug: string;
  pageKey: string;
  title?: string;
  versionNo?: number;
  model?: string | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Teks reasoning model (streamed) — tampil sebagai panel collapsible saat generate. */
  thinkText?: string;
  onViewportChange?: (viewport: "mobile" | "desktop") => void;
}

const CANVAS_BG =
  "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.08) 1px, transparent 0) 0 0 / 24px 24px, #0a0a0e";
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3;

export default function PrototypePreview({
  html,
  projectSlug,
  pageKey,
  title,
  versionNo,
  model,
  loading,
  error,
  onRetry,
  thinkText,
  onViewportChange,
}: PrototypePreviewProps) {
  const [viewport, setViewport] = useState<"mobile" | "desktop">("desktop");
  const [view, setView] = useState<"preview" | "code">("preview");
  const [copied, setCopied] = useState(false);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [tool, setTool] = useState<"pan" | "interact">("pan");
  const [spaceDown, setSpaceDown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [cam, setCam] = useState({ zoom: 1, x: 0, y: 0 });
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const camRef = useRef(cam);
  camRef.current = cam;
  const measuredRef = useRef(false);

  const downloadHref = `/api/projects/${encodeURIComponent(projectSlug)}/prototypes/${encodeURIComponent(pageKey)}/download`;
  const frameWidth = viewport === "mobile" ? 390 : 1440;
  const baseFrameHeight = viewport === "mobile" ? 844 : 900;
  const frameHeight = canvasOpen ? Math.max(contentHeight ?? baseFrameHeight, 120) : baseFrameHeight;
  const frameHeightRef = useRef(frameHeight);
  frameHeightRef.current = frameHeight;
  const hasHtml = Boolean(html && html.trim());
  const hasThink = Boolean(thinkText && thinkText.trim());
  const [thinkOpen, setThinkOpen] = useState(false);
  const thinkRef = useRef<HTMLPreElement | null>(null);
  // Auto-buka saat reasoning mengalir (belum ada HTML), auto-tutup begitu konten mulai ditulis
  useEffect(() => {
    if (loading && hasThink && !hasHtml) setThinkOpen(true);
  }, [loading, hasThink, hasHtml]);
  useEffect(() => {
    if (loading && hasHtml) setThinkOpen(false);
  }, [loading, hasHtml]);
  useEffect(() => {
    if (thinkOpen && thinkRef.current) thinkRef.current.scrollTop = thinkRef.current.scrollHeight;
  }, [thinkText, thinkOpen]);
  const panningActive = tool === "pan" || spaceDown;

  function selectViewport(next: "mobile" | "desktop") {
    setViewport(next);
    onViewportChange?.(next);
  }

  const fitView = useCallback(
    (mode: "all" | "width" = "all") => {
      const el = canvasRef.current;
      if (!el) return;
      const w = viewport === "mobile" ? 390 : 1440;
      const h = frameHeightRef.current;
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      const fitAll = Math.min(1, (cw - 96) / w, (ch - 96) / h);
      const z = Math.max(MIN_ZOOM, mode === "all" ? fitAll : Math.min(1, (cw - 96) / w));
      const x = (cw - w * z) / 2;
      const y = mode === "all" || h * z + 96 <= ch ? (ch - h * z) / 2 : 48;
      setCam({ zoom: z, x, y });
    },
    [viewport]
  );

  function zoomBy(factor: number) {
    const el = canvasRef.current;
    if (!el) return;
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    setCam((c) => {
      const nz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, c.zoom * factor));
      if (nz === c.zoom) return c;
      const wx = (cx - c.x) / c.zoom;
      const wy = (cy - c.y) / c.zoom;
      return { zoom: nz, x: cx - wx * nz, y: cy - wy * nz };
    });
  }

  function zoomTo(target: number) {
    const el = canvasRef.current;
    if (!el) return;
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    setCam((c) => {
      const nz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, target));
      if (nz === c.zoom) return c;
      const wx = (cx - c.x) / c.zoom;
      const wy = (cy - c.y) / c.zoom;
      return { zoom: nz, x: cx - wx * nz, y: cy - wy * nz };
    });
  }

  const handleWheelAt = useCallback((clientX: number, clientY: number, deltaY: number) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    const factor = Math.exp(-deltaY * 0.0015);
    setCam((c) => {
      const nz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, c.zoom * factor));
      if (nz === c.zoom) return c;
      const wx = (cx - c.x) / c.zoom;
      const wy = (cy - c.y) / c.zoom;
      return { zoom: nz, x: cx - wx * nz, y: cy - wy * nz };
    });
  }, []);

  // Siapkan iframe canvas: sembunyikan scrollbar internal, zoom via wheel di dalam iframe,
  // dan ukur tinggi konten penuh supaya frame tidak punya scroll sendiri.
  const prepareCanvasFrame = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      const win = iframe.contentWindow;
      if (!doc || !win) return;

      if (!doc.querySelector("style[data-forge-canvas]")) {
        const style = doc.createElement("style");
        style.setAttribute("data-forge-canvas", "true");
        style.textContent =
          "html{scrollbar-width:none;-ms-overflow-style:none}html::-webkit-scrollbar,body::-webkit-scrollbar{display:none}";
        (doc.head ?? doc.documentElement).appendChild(style);
      }

      const boundWin = win as Window & { __forgeCanvasBound?: boolean };
      if (!boundWin.__forgeCanvasBound) {
        boundWin.__forgeCanvasBound = true;
        win.scrollTo(0, 0);
        win.addEventListener(
          "wheel",
          (ev: WheelEvent) => {
            ev.preventDefault();
            const rect = iframe.getBoundingClientRect();
            const scale = camRef.current.zoom || 1;
            handleWheelAt(rect.left + ev.clientX * scale, rect.top + ev.clientY * scale, ev.deltaY);
          },
          { passive: false }
        );
      }

      if (!measuredRef.current) {
        const h = Math.max(doc.documentElement.scrollHeight, doc.body ? doc.body.scrollHeight : 0);
        if (h > 0) {
          measuredRef.current = true;
          setContentHeight(Math.ceil(h));
        }
      }
    } catch {
      // Dokumen iframe tidak dapat diakses — pakai tinggi default
    }
  }, [handleWheelAt]);

  // Reset pengukuran + muat ulang tinggi saat canvas dibuka / viewport / HTML berubah
  useEffect(() => {
    if (!canvasOpen) return;
    measuredRef.current = false;
    setContentHeight(null);
    const raf = requestAnimationFrame(() => prepareCanvasFrame());
    const timer = window.setTimeout(() => prepareCanvasFrame(), 250);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [canvasOpen, viewport, html, prepareCanvasFrame]);

  // Fit full-width saat canvas dibuka atau viewport diganti
  useEffect(() => {
    if (!canvasOpen) return;
    const raf = requestAnimationFrame(() => fitView("width"));
    return () => cancelAnimationFrame(raf);
  }, [canvasOpen, viewport, fitView]);

  // Kunci scroll body + shortcut keyboard saat canvas fullscreen aktif
  useEffect(() => {
    if (!canvasOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const isEditable = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      const tag = el?.tagName ?? "";
      return /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || el?.isContentEditable === true;
    };

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setCanvasOpen(false);
        return;
      }
      if (e.code === "Space" && !isEditable(e.target)) {
        e.preventDefault();
        setSpaceDown(true);
        return;
      }
      if ((e.key === "+" || e.key === "=" || e.key === "-") && !isEditable(e.target)) {
        e.preventDefault();
        const el = canvasRef.current;
        if (!el) return;
        const sign = e.key === "-" ? -1 : 1;
        const cx = el.clientWidth / 2;
        const cy = el.clientHeight / 2;
        setCam((c) => {
          const nz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, c.zoom * (sign > 0 ? 1.15 : 0.87)));
          const wx = (cx - c.x) / c.zoom;
          const wy = (cy - c.y) / c.zoom;
          return { zoom: nz, x: cx - wx * nz, y: cy - wy * nz };
        });
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === "Space") setSpaceDown(false);
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      setSpaceDown(false);
      dragRef.current = null;
      setDragging(false);
    };
  }, [canvasOpen]);

  // Wheel zoom (non-passive) — zoom ke arah kursor
  useEffect(() => {
    if (!canvasOpen) return;
    const el = canvasRef.current;
    if (!el) return;
    const canvasEl: HTMLDivElement = el;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      handleWheelAt(e.clientX, e.clientY, e.deltaY);
    }
    canvasEl.addEventListener("wheel", onWheel, { passive: false });
    return () => canvasEl.removeEventListener("wheel", onWheel);
  }, [canvasOpen, handleWheelAt]);

  function onCanvasPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button === 1 || (e.button === 0 && panningActive)) {
      e.preventDefault();
      dragRef.current = { sx: e.clientX, sy: e.clientY, ox: cam.x, oy: cam.y };
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    }
  }

  function onCanvasPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d) return;
    setCam((c) => ({ zoom: c.zoom, x: d.ox + (e.clientX - d.sx), y: d.oy + (e.clientY - d.sy) }));
  }

  function endCanvasDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // pointer sudah dilepas
    }
  }

  async function copyHtml() {
    try {
      await navigator.clipboard.writeText(html);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <div className="flex flex-col min-w-0">
        {/* toolbar */}
        <div
          className="flex flex-wrap items-center gap-2 px-3 py-2 border-b"
          style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
        >
          <div className="pf-seg" role="group" aria-label="Viewport preview">
            <button type="button" className={viewport === "mobile" ? "on" : ""} onClick={() => selectViewport("mobile")}>
              Mobile 390px
            </button>
            <button type="button" className={viewport === "desktop" ? "on" : ""} onClick={() => selectViewport("desktop")}>
              Desktop 1440px
            </button>
          </div>
          <div className="pf-seg" role="group" aria-label="Mode tampilan">
            <button type="button" className={view === "preview" ? "on" : ""} onClick={() => setView("preview")}>
              Preview
            </button>
            <button type="button" className={view === "code" ? "on" : ""} onClick={() => setView("code")}>
              Kode HTML
            </button>
          </div>
          <div className="flex items-center gap-1.5 ml-auto">
            {versionNo != null && versionNo > 0 && <span className="pf-chip">v{versionNo}</span>}
            {model && (
              <span
                className="hidden sm:inline-block font-mono text-[10px] px-2 py-0.5 rounded truncate max-w-[180px]"
                style={{ background: "var(--surface)", color: "var(--muted)" }}
                title={model}
              >
                {model}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setView("preview");
                setCanvasOpen(true);
              }}
              disabled={!hasHtml || loading}
              className="pf-btn !py-1.5 text-xs"
              title="Buka canvas fullscreen — pan & zoom bebas"
            >
              ⛶ Fullscreen
            </button>
            <button type="button" onClick={copyHtml} disabled={!hasHtml} className="pf-btn !py-1.5 text-xs">
              {copied ? "✓ Tersalin" : "Copy HTML"}
            </button>
            <a
              href={downloadHref}
              download
              className={`pf-btn !py-1.5 text-xs ${hasHtml ? "" : "pointer-events-none opacity-45"}`}
              aria-disabled={!hasHtml}
            >
              Download .html
            </a>
          </div>
        </div>

        {/* error banner + recovery */}
        {error && (
          <div
            className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs border-b"
            style={{ borderColor: "var(--border)", background: "rgba(239,68,68,0.12)", color: "#fca5a5" }}
            role="alert"
          >
            <span className="min-w-0 break-words">✕ {error}</span>
            {onRetry && (
              <button type="button" onClick={onRetry} disabled={loading} className="pf-btn !py-1 text-xs ml-auto">
                Coba Lagi
              </button>
            )}
          </div>
        )}

        {/* reasoning panel (streamed thinking) */}
        {hasThink && (loading || thinkOpen) && (
          <div className="border-b" style={{ borderColor: "var(--border)" }}>
            <button
              type="button"
              onClick={() => setThinkOpen((v) => !v)}
              className="w-full flex items-center gap-2 px-3 py-2 text-[11px] text-[color:var(--muted)] hover:text-white transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-[color:var(--accent)] animate-pulse shrink-0" />
              <span className="font-medium">Reasoning model</span>
              <span className="ml-auto">{thinkOpen ? "Tutup ▴" : "Lihat ▾"}</span>
            </button>
            {thinkOpen && (
              <pre
                ref={thinkRef}
                className="px-3 pb-2 text-[10px] leading-relaxed font-mono whitespace-pre-wrap break-words overflow-auto"
                style={{ color: "var(--muted)", maxHeight: "220px" }}
              >
                {thinkText}
              </pre>
            )}
          </div>
        )}

        {/* loading skeleton — hanya saat belum ada HTML; begitu stream mengalir, tampilkan preview live */}
        {loading && !hasHtml ? (
          <div className="p-4 space-y-3" aria-busy="true" aria-label="Sedang membuat prototype">
            <div className="flex items-center gap-2 text-xs text-[color:var(--muted)]">
              <span className="w-2 h-2 rounded-full bg-[color:var(--accent)] animate-pulse" />
              <span>AI sedang menyusun HTML/CSS prototype…</span>
            </div>
            <div className="animate-pulse rounded-lg" style={{ background: "var(--surface-2)", height: "56px" }} />
            <div className="animate-pulse rounded-lg" style={{ background: "var(--surface-2)", height: "180px" }} />
            <div className="grid grid-cols-2 gap-3">
              <div className="animate-pulse rounded-lg" style={{ background: "var(--surface-2)", height: "90px" }} />
              <div className="animate-pulse rounded-lg" style={{ background: "var(--surface-2)", height: "90px" }} />
            </div>
          </div>
        ) : !hasHtml ? (
          <div className="p-8 text-center text-xs text-[color:var(--muted)]">
            Belum ada HTML prototype untuk halaman ini — klik <strong>Generate Prototype</strong>.
          </div>
        ) : view === "preview" ? (
          <div className="overflow-x-auto p-3 sm:p-4" style={{ background: "#0a0a0e", maxWidth: "100%" }}>
            <div
              className="mx-auto rounded-lg overflow-hidden shadow-2xl"
              style={{
                width: frameWidth,
                maxWidth: "none",
                boxShadow: "0 18px 50px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.08)",
              }}
            >
              <iframe
                title={`Prototype ${title ?? pageKey}`}
                srcDoc={html}
                sandbox=""
                className="block border-0 bg-white"
                style={{ width: frameWidth, height: "64vh", minHeight: 440 }}
              />
            </div>
          </div>
        ) : (
          <pre
            className="p-4 text-[11px] leading-relaxed font-mono whitespace-pre-wrap break-all overflow-auto rounded-b-lg"
            style={{ background: "#101014", color: "var(--text)", maxHeight: "68vh" }}
          >
            <code>{html}</code>
          </pre>
        )}
      </div>

      {/* fullscreen free-roam canvas */}
      {canvasOpen && (
        <div
          className="fixed inset-0 z-[60] flex flex-col"
          style={{ background: "#0a0a0e" }}
          role="dialog"
          aria-modal="true"
          aria-label={`Canvas fullscreen ${title ?? pageKey}`}
        >
          <div
            className="flex flex-wrap items-center gap-2 px-3 py-2 border-b shrink-0"
            style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-semibold truncate">{title ?? pageKey}</h2>
                {versionNo != null && versionNo > 0 && <span className="pf-chip">v{versionNo}</span>}
              </div>
              <p className="text-[10px] text-[color:var(--muted)] hidden lg:block">
                Canvas free-roam: scroll untuk zoom ke kursor, drag untuk geser, tahan Spasi untuk geser sementara, Esc keluar.
              </p>
            </div>

            <div className="pf-seg" role="group" aria-label="Viewport canvas">
              <button
                type="button"
                className={viewport === "mobile" ? "on" : ""}
                onClick={() => selectViewport("mobile")}
              >
                Mobile 390px
              </button>
              <button
                type="button"
                className={viewport === "desktop" ? "on" : ""}
                onClick={() => selectViewport("desktop")}
              >
                Desktop 1440px
              </button>
            </div>

            <div className="pf-seg" role="group" aria-label="Mode interaksi canvas">
              <button
                type="button"
                className={tool === "pan" ? "on" : ""}
                onClick={() => setTool("pan")}
                title="Drag di mana saja untuk menggeser canvas"
              >
                ✋ Geser
              </button>
              <button
                type="button"
                className={tool === "interact" ? "on" : ""}
                onClick={() => setTool("interact")}
                title="Klik & scroll langsung di dalam prototype"
              >
                👆 Interaksi
              </button>
            </div>

            <div className="flex items-center gap-1 ml-auto">
              <button
                type="button"
                onClick={() => zoomBy(0.87)}
                className="pf-btn !py-1.5 text-xs px-2"
                aria-label="Zoom out"
                title="Zoom out (−)"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => zoomTo(1)}
                className="pf-btn !py-1.5 text-xs min-w-[54px] tabular-nums"
                title="Reset zoom ke 100%"
              >
                {Math.round(cam.zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomBy(1.15)}
                className="pf-btn !py-1.5 text-xs px-2"
                aria-label="Zoom in"
                title="Zoom in (+)"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => fitView("all")}
                className="pf-btn !py-1.5 text-xs"
                title="Muat seluruh halaman ke layar"
              >
                Fit
              </button>
              <button
                type="button"
                onClick={() => setCanvasOpen(false)}
                className="pf-btn !py-1.5 text-xs"
                title="Keluar fullscreen (Esc)"
              >
                ✕ Keluar
              </button>
            </div>
          </div>

          <div
            ref={canvasRef}
            className="relative flex-1 overflow-hidden select-none"
            style={{
              background: CANVAS_BG,
              cursor: panningActive ? (dragging ? "grabbing" : "grab") : "default",
              touchAction: "none",
            }}
            onPointerDown={onCanvasPointerDown}
            onPointerMove={onCanvasPointerMove}
            onPointerUp={endCanvasDrag}
            onPointerCancel={endCanvasDrag}
          >
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: frameWidth,
                height: frameHeight,
                transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.zoom})`,
                transformOrigin: "0 0",
                willChange: "transform",
              }}
            >
              <div
                className="rounded-lg overflow-hidden"
                style={{
                  width: frameWidth,
                  height: frameHeight,
                  boxShadow: "0 24px 70px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.10)",
                }}
              >
                <iframe
                  ref={iframeRef}
                  title={`Prototype ${title ?? pageKey}`}
                  srcDoc={html}
                  sandbox="allow-same-origin"
                  onLoad={() => {
                    measuredRef.current = false;
                    prepareCanvasFrame();
                  }}
                  className="block border-0 bg-white"
                  style={{ width: frameWidth, height: frameHeight, overflow: "hidden" }}
                />
              </div>
              <div
                aria-hidden
                className="absolute inset-0"
                style={{
                  cursor: panningActive ? (dragging ? "grabbing" : "grab") : "default",
                  pointerEvents: panningActive ? "auto" : "none",
                }}
              />
            </div>

            <div className="pointer-events-none absolute left-3 bottom-3 flex flex-wrap items-center gap-2 text-[10px] text-[color:var(--muted)]">
              <span className="pf-chip">Zoom {Math.round(cam.zoom * 100)}%</span>
              <span className="pf-chip">
                {panningActive ? "Mode geser" : "Mode interaksi"}
                {spaceDown ? " · Spasi ditahan" : ""}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
