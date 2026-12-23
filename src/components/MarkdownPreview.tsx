"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inlineHtml(s: string): string {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(
      /\[(asumsi|assumption)\]/gi,
      '<mark style="background:rgba(245,158,11,0.25);color:var(--amber);border-radius:3px;padding:0 4px">[$1]</mark>'
    )
    .replace(
      /\b((?:F|US|AC|REQ)-\d{1,3})\b/g,
      '<span style="font-family:ui-monospace,monospace;font-size:0.8em;background:rgba(99,102,241,0.18);color:#a5b4fc;border:1px solid rgba(99,102,241,0.35);border-radius:4px;padding:0 4px">$1</span>'
    )
    .replace(
      /\b(P0|P1|P2)\b/g,
      (_m, p) =>
        `<span style="font-size:0.75em;font-weight:700;border-radius:4px;padding:1px 5px;background:${
          p === "P0" ? "rgba(239,68,68,0.2)" : p === "P1" ? "rgba(245,158,11,0.18)" : "rgba(139,139,152,0.2)"
        };color:${p === "P0" ? "#fca5a5" : p === "P1" ? "#fcd34d" : "#c4c4d0"}">${p}</span>`
    );
}

type Segment = { kind: "html"; html: string } | { kind: "mermaid"; code: string; id: number };

function parseMarkdownSegments(src: string): Segment[] {
  const lines = src.split(/\r?\n/);
  const segments: Segment[] = [];
  let htmlBuf: string[] = [];
  let mermaidSeq = 0;

  const flushHtml = () => {
    if (htmlBuf.length) {
      segments.push({ kind: "html", html: htmlBuf.join("\n") });
      htmlBuf = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (/^#{1,4}\s/.test(t)) {
      const lvl = Math.min(4, t.match(/^#+/)![0].length);
      htmlBuf.push(`<h${lvl}>${inlineHtml(t.replace(/^#+\s*/, ""))}</h${lvl}>`);
      i++;
      continue;
    }
    if (/^```/.test(t)) {
      const lang = t.slice(3).trim().toLowerCase();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      i++;
      if (lang === "mermaid") {
        flushHtml();
        segments.push({ kind: "mermaid", code: code.join("\n"), id: ++mermaidSeq });
      } else {
        htmlBuf.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
      }
      continue;
    }
    if (/^>\s?/.test(t)) {
      htmlBuf.push(`<blockquote>${inlineHtml(t.replace(/^>\s?/, ""))}</blockquote>`);
      i++;
      continue;
    }
    if (/^\s*[-*]\s/.test(lines[i])) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s/.test(lines[i])) {
        const c = lines[i].trim().replace(/^[-*]\s+/, "");
        const task = c.match(/^\[([ xX])\]\s*(.*)$/);
        items.push(
          task
            ? `<li class="task"><input type="checkbox" disabled ${task[1] !== " " ? "checked" : ""}><span>${inlineHtml(task[2])}</span></li>`
            : `<li>${inlineHtml(c)}</li>`
        );
        i++;
      }
      htmlBuf.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    if (/^\s*\d+[.)]\s/.test(lines[i])) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s/.test(lines[i])) {
        const c = lines[i].trim().replace(/^\d+[.)]\s+/, "");
        items.push(`<li>${inlineHtml(c)}</li>`);
        i++;
      }
      htmlBuf.push(`<ol>${items.join("")}</ol>`);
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
      htmlBuf.push(
        `<table><thead><tr>${head.map((h) => `<th>${inlineHtml(h)}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inlineHtml(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`
      );
      continue;
    }
    if (!t) {
      i++;
      continue;
    }
    htmlBuf.push(`<p>${inlineHtml(t)}</p>`);
    i++;
  }
  flushHtml();
  return segments;
}

/**
 * Parser Mermaid `flowchart` menolak tanda kurung / karakter khusus di label node
 * tanpa tanda kutip (mis. `M[Simpan (deque)]`). LLM kerap menghasilkannya, jadi
 * label berisiko dibungkus kutip ganda sebelum dirender agar diagram tidak gagal.
 */
function normalizeMermaidSource(src: string): string {
  const trimmed = src.trim();
  const firstLine = trimmed.split(/\r?\n/, 1)[0]?.trim().toLowerCase() ?? "";
  if (!/^(flowchart|graph)\b/.test(firstLine)) return trimmed;
  const risky = /[()[\]{}<>]/;
  const quote = (label: string) => `"${label.replace(/"/g, "&quot;")}"`;
  return trimmed
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*%%/.test(line)) return line;
      let out = line.replace(/(\b[A-Za-z][\w-]*)\[([^\[\]\n]+)\]/g, (m, id: string, label: string) => {
        if (label.startsWith('"') && label.endsWith('"')) return m;
        return risky.test(label) ? `${id}[${quote(label)}]` : m;
      });
      out = out.replace(/(\b[A-Za-z][\w-]*)\{([^{}\n]+)\}/g, (m, id: string, label: string) => {
        if (label.startsWith('"') && label.endsWith('"')) return m;
        return risky.test(label) ? `${id}{${quote(label)}}` : m;
      });
      return out;
    })
    .join("\n");
}

function MermaidDiagram({ code, streaming }: { code: string; streaming?: boolean }) {
  const [svg, setSvg] = useState<string>("");
  const [err, setErr] = useState<string>("");
  const [showRaw, setShowRaw] = useState(false);
  const idRef = useRef(`mmd-${Math.random().toString(36).slice(2, 9)}`);

  useEffect(() => {
    if (streaming || !code.trim()) return;
    let cancelled = false;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          theme: "dark",
          securityLevel: "strict",
          suppressErrorRendering: true,
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
        });
        const renderId = `${idRef.current}-${Date.now()}`;
        const res = await mermaid.render(renderId, normalizeMermaidSource(code));
        if (!cancelled) {
          setSvg(res.svg);
          setErr("");
        }
      } catch (e) {
        if (!cancelled) {
          setSvg("");
          const msg = e instanceof Error ? e.message : "Mermaid parse error";
          setErr(msg.split(/\r?\n/)[0]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, streaming]);

  if (streaming || showRaw || !svg) {
    return (
      <div className="my-3 rounded-lg border overflow-hidden" style={{ borderColor: "var(--border)", background: "#101014" }}>
        <div className="flex items-center justify-between px-3 py-1.5 border-b text-[11px]" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
          <span>
            {err ? `Mermaid gagal dirender — kode mentah ditampilkan · ${err}` : streaming ? "Mermaid (menunggu output selesai)" : "Mermaid (kode mentah)"}
          </span>
          {svg && !streaming && (
            <button type="button" onClick={() => setShowRaw(false)} className="text-indigo-400 hover:underline">
              Lihat Diagram
            </button>
          )}
        </div>
        <pre className="!my-0 !border-0 !rounded-none"><code>{code}</code></pre>
      </div>
    );
  }

  return (
    <div className="my-3 rounded-lg border overflow-hidden" style={{ borderColor: "var(--border)", background: "#101014" }}>
      <div className="flex items-center justify-between px-3 py-1.5 border-b text-[11px]" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
        <span>Diagram Mermaid</span>
        <button type="button" onClick={() => setShowRaw(true)} className="hover:text-white">
          Lihat Kode
        </button>
      </div>
      <div className="p-4 overflow-x-auto flex justify-center" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}

export default function MarkdownPreview({
  content,
  emptyHtml,
  streaming,
}: {
  content: string;
  emptyHtml?: string;
  streaming?: boolean;
}) {
  const segments = useMemo(() => (content.trim() ? parseMarkdownSegments(content) : []), [content]);

  if (!content.trim()) {
    return (
      <div
        className="md p-6 max-w-none min-w-0 overflow-x-hidden"
        dangerouslySetInnerHTML={{ __html: emptyHtml ?? '<p style="color:var(--muted)">Kosong.</p>' }}
      />
    );
  }

  return (
    <div className="md p-6 max-w-none min-w-0 overflow-x-hidden">
      {segments.map((seg, idx) =>
        seg.kind === "html" ? (
          <div key={idx} dangerouslySetInnerHTML={{ __html: seg.html }} />
        ) : (
          <MermaidDiagram key={`${idx}-${seg.id}`} code={seg.code} streaming={streaming} />
        )
      )}
    </div>
  );
}
