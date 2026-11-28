"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type GNode = { id: string; name: string; kind: string; units: number };
export type GEdge = { source: string; target: string; shared: number; examples: string[] };

const W = 1000;
const H = 640;
const KIND_ORDER = ["project", "person", "organization", "institution", "tool", "place", "other"];

/** Deterministic PRNG so the layout is identical on server and client and between visits. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function radiusFor(units: number, max: number) {
  return 5 + 13 * Math.sqrt(units / Math.max(max, 1));
}

/** Fixed-iteration force-directed layout (repulsion + spring + gravity, cooling). Returns positions in [0,W]x[0,H]. */
export function layout(nodes: GNode[], edges: GEdge[]) {
  const n = nodes.length;
  const idx = new Map(nodes.map((nd, i) => [nd.id, i]));
  const rnd = mulberry32(1337 + n);
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const ang = (i / Math.max(n, 1)) * Math.PI * 2;
    const r = 120 + rnd() * 160;
    px[i] = Math.cos(ang) * r;
    py[i] = Math.sin(ang) * r * 0.7;
  }
  const es = edges
    .map((e) => ({ a: idx.get(e.source), b: idx.get(e.target), w: e.shared }))
    .filter((e): e is { a: number; b: number; w: number } => e.a !== undefined && e.b !== undefined);
  const k = Math.sqrt((W * H) / Math.max(n, 1)) * 0.9;
  const iters = n > 100 ? 220 : 320;
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  for (let it = 0; it < iters; it++) {
    const temp = (1 - it / iters) * 40 + 0.5;
    dx.fill(0);
    dy.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let vx = px[i] - px[j];
        let vy = py[i] - py[j];
        let d2 = vx * vx + vy * vy;
        if (d2 < 0.01) { vx = rnd() - 0.5; vy = rnd() - 0.5; d2 = vx * vx + vy * vy + 0.01; }
        const d = Math.sqrt(d2);
        const f = (k * k) / d / d;
        dx[i] += vx * f; dy[i] += vy * f;
        dx[j] -= vx * f; dy[j] -= vy * f;
      }
    }
    for (const e of es) {
      const vx = px[e.a] - px[e.b];
      const vy = py[e.a] - py[e.b];
      const d = Math.sqrt(vx * vx + vy * vy) + 0.01;
      const mag = ((d * d) / k) * (1 + Math.log(e.w) * 0.3) * 0.6;
      dx[e.a] -= (vx / d) * mag; dy[e.a] -= (vy / d) * mag;
      dx[e.b] += (vx / d) * mag; dy[e.b] += (vy / d) * mag;
    }
    for (let i = 0; i < n; i++) {
      dx[i] -= px[i] * 0.12;
      dy[i] -= py[i] * 0.18;
      const len = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]) + 0.0001;
      const step = Math.min(len, temp);
      px[i] += (dx[i] / len) * step;
      py[i] += (dy[i] / len) * step;
    }
  }
  // fit into the view box with margin
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]);
    minY = Math.min(minY, py[i]); maxY = Math.max(maxY, py[i]);
  }
  const m = 60;
  const sx = (W - 2 * m) / Math.max(maxX - minX, 1);
  const sy = (H - 2 * m) / Math.max(maxY - minY, 1);
  const s = Math.min(sx, sy, 1.3);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const maxU = Math.max(1, ...nodes.map((nd) => nd.units));
  const rad = nodes.map((nd) => radiusFor(nd.units, maxU) + 5);
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    fx[i] = W / 2 + (px[i] - cx) * s;
    fy[i] = H / 2 + (py[i] - cy) * s;
  }
  // Collision pass: push overlapping nodes apart (fixed number of sweeps).
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let vx = fx[i] - fx[j];
        let vy = fy[i] - fy[j];
        let d = Math.sqrt(vx * vx + vy * vy);
        const min = rad[i] + rad[j];
        if (d >= min) continue;
        if (d < 0.01) { vx = rnd() - 0.5; vy = rnd() - 0.5; d = Math.sqrt(vx * vx + vy * vy) + 0.001; }
        const push = (min - d) / 2;
        fx[i] += (vx / d) * push; fy[i] += (vy / d) * push;
        fx[j] -= (vx / d) * push; fy[j] -= (vy / d) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return nodes.map((nd, i) => ({
    id: nd.id,
    x: Math.round(fx[i] * 10) / 10,
    y: Math.round(fy[i] * 10) / 10,
  }));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function GraphCanvas({ nodes, edges, focusId }: { nodes: GNode[]; edges: GEdge[]; focusId?: string }) {
  const router = useRouter();
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [hoverNode, setHoverNode] = useState<string | null>(null);
  const [hoverEdge, setHoverEdge] = useState<{ i: number; x: number; y: number } | null>(null);
  const drag = useRef<{ sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null);

  const pos = useMemo(() => new Map(layout(nodes, edges).map((p) => [p.id, p])), [nodes, edges]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  // Frame the main cluster: fit the 5th–95th percentile of node positions into the canvas.
  const fit = useMemo(() => {
    const ps = [...pos.values()];
    if (!ps.length) return { x: 0, y: 0, k: 1 };
    const q = (arr: number[], f: number) => { const a = [...arr].sort((m, n) => m - n); return a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))]; };
    const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
    const lo = ps.length > 10 ? 0.05 : 0, hi = ps.length > 10 ? 0.95 : 1;
    const x0 = q(xs, lo) - 60, x1 = q(xs, hi) + 60, y0 = q(ys, lo) - 50, y1 = q(ys, hi) + 50;
    const k = Math.min(W / Math.max(x1 - x0, 1), H / Math.max(y1 - y0, 1), 1.8);
    return { k, x: (W - (x1 - x0) * k) / 2 - x0 * k, y: (H - (y1 - y0) * k) / 2 - y0 * k };
  }, [pos]);
  const maxUnits = useMemo(() => Math.max(1, ...nodes.map((n) => n.units)), [nodes]);
  const neighbours = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of edges) {
      if (!m.has(e.source)) m.set(e.source, new Set());
      if (!m.has(e.target)) m.set(e.target, new Set());
      m.get(e.source)!.add(e.target);
      m.get(e.target)!.add(e.source);
    }
    return m;
  }, [edges]);
  const maxShared = useMemo(() => Math.max(1, ...edges.map((e) => e.shared)), [edges]);
  const kindsPresent = useMemo(() => KIND_ORDER.filter((k) => nodes.some((n) => n.kind === k)), [nodes]);
  const labelled = useMemo(() => new Set([...nodes].sort((a, b) => b.units - a.units).slice(0, 7).map((n) => n.id).concat(focusId ? [focusId] : [])), [nodes, focusId]);

  const zoomBy = useCallback((f: number, cx = W / 2, cy = H / 2) => {
    setView((v) => {
      const k = clamp(v.k * f, 0.4, 5);
      const r = k / v.k;
      return { k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r };
    });
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * W;
      const cy = ((e.clientY - rect.top) / rect.height) * H;
      zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, cx, cy);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  const open = (n: GNode) => router.push(n.kind === "project" ? `/projects/${n.id}` : `/entities/${n.id}`);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest("[data-node]")) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sc = W / rect.width;
    d.moved = true;
    setView((v) => ({ ...v, x: d.vx + (e.clientX - d.sx) * sc, y: d.vy + (e.clientY - d.sy) * sc }));
  };
  const onPointerUp = () => { drag.current = null; };

  const active = hoverNode;
  const activeSet = active ? new Set([active, ...(neighbours.get(active) ?? [])]) : null;
  const activeNode = active ? byId.get(active) : null;

  const edgeTip = hoverEdge ? edges[hoverEdge.i] : null;

  return (
    <div className="gc relative overflow-hidden rounded-lg border border-line bg-panel">
      <style>{`
        .gc{--k-project:#2f5bd3;--k-person:#b4543a;--k-organization:#2f7d4f;--k-institution:#7a5bb5;--k-tool:#a15c07;--k-place:#0f7f8c;--k-other:#6b6b66}
        @media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .gc{--k-project:#8aa6f5;--k-person:#e8896d;--k-organization:#6cc391;--k-institution:#b49bea;--k-tool:#e0a24a;--k-place:#58c4d0;--k-other:#a3a39d}}
        :root[data-theme="dark"] .gc{--k-project:#8aa6f5;--k-person:#e8896d;--k-organization:#6cc391;--k-institution:#b49bea;--k-tool:#e0a24a;--k-place:#58c4d0;--k-other:#a3a39d}
        .gc [data-node]{outline:none;cursor:pointer}
        .gc [data-node]:focus-visible circle.ring{stroke:var(--accent);stroke-width:3;opacity:1}
        .gc circle.ring{opacity:0;fill:none}
      `}</style>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label={`Relationship graph with ${nodes.length} entities and ${edges.length} connections. A full list of connections follows below.`}
        className="block h-[420px] w-full cursor-grab touch-none select-none active:cursor-grabbing sm:h-[560px]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
        <g transform={`translate(${fit.x} ${fit.y}) scale(${fit.k})`}>
          {edges.map((e, i) => {
            const a = pos.get(e.source), b = pos.get(e.target);
            if (!a || !b) return null;
            const dim = activeSet ? !(activeSet.has(e.source) && activeSet.has(e.target) && (e.source === active || e.target === active)) : false;
            const sw = 1 + (e.shared / maxShared) * 3.5;
            return (
              <g key={i}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--faint)" strokeWidth={sw / view.k ** 0.3} opacity={dim ? 0.1 : active ? 0.9 : 0.4} />
                <line
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={12 / view.k}
                  onPointerEnter={(ev) => { const r = svgRef.current!.parentElement!.getBoundingClientRect(); setHoverEdge({ i, x: ev.clientX - r.left, y: ev.clientY - r.top }); }}
                  onPointerMove={(ev) => { const r = svgRef.current!.parentElement!.getBoundingClientRect(); setHoverEdge({ i, x: ev.clientX - r.left, y: ev.clientY - r.top }); }}
                  onPointerLeave={() => setHoverEdge(null)}
                />
              </g>
            );
          })}
          {nodes.map((n) => {
            const p = pos.get(n.id);
            if (!p) return null;
            const r = radiusFor(n.units, maxUnits);
            const dim = activeSet ? !activeSet.has(n.id) : false;
            const showLabel = labelled.has(n.id) || (activeSet?.has(n.id) ?? false);
            return (
              <g
                key={n.id}
                data-node
                tabIndex={0}
                role="link"
                aria-label={`${n.name}, ${n.kind}, ${n.units} unit${n.units === 1 ? "" : "s"}. Press Enter to open.`}
                transform={`translate(${p.x} ${p.y})`}
                opacity={dim ? 0.25 : 1}
                onPointerEnter={() => setHoverNode(n.id)}
                onPointerLeave={() => setHoverNode((h) => (h === n.id ? null : h))}
                onFocus={() => setHoverNode(n.id)}
                onBlur={() => setHoverNode((h) => (h === n.id ? null : h))}
                onClick={() => open(n)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(n); } }}
              >
                <circle className="ring" r={r + 4} />
                <circle r={r} fill={`var(--k-${KIND_ORDER.includes(n.kind) ? n.kind : "other"})`} stroke="var(--panel)" strokeWidth={n.id === focusId ? 3 : 1.5} />
                {n.id === focusId ? <circle r={r + 5} fill="none" stroke="var(--text)" strokeWidth={1.5} /> : null}
                {showLabel ? (
                  <text y={r + 13} textAnchor="middle" fontSize={12 / Math.max(view.k, 0.8) ** 0.5} fill="var(--text)" stroke="var(--panel)" strokeWidth={3} paintOrder="stroke" style={{ pointerEvents: "none" }}>
                    {n.name.length > 24 ? n.name.slice(0, 23) + "…" : n.name}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
        </g>
      </svg>

      <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-md border border-line-strong bg-panel text-[15px]">
        <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.3)} className="h-8 w-8 hover:bg-sunken">+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.3)} className="h-8 w-8 border-t border-line hover:bg-sunken">−</button>
        <button type="button" aria-label="Reset view" onClick={() => setView({ x: 0, y: 0, k: 1 })} className="h-8 w-8 border-t border-line text-[11px] hover:bg-sunken">1:1</button>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-[12px] text-muted" aria-label="Legend">
        {kindsPresent.map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: `var(--k-${k})` }} aria-hidden />
            <span className="capitalize">{k}</span>
          </li>
        ))}
        <li className="ml-auto text-faint">Node size = linked units · line width = shared units</li>
      </ul>

      <div aria-live="polite" className="pointer-events-none absolute left-2 top-2 max-w-[70%] rounded-md border border-line-strong bg-panel px-2.5 py-1.5 text-[12px] shadow-sm" style={{ display: activeNode ? "block" : "none" }}>
        {activeNode ? (<><span className="font-medium">{activeNode.name}</span> <span className="text-muted">· {activeNode.kind} · {activeNode.units} unit{activeNode.units === 1 ? "" : "s"}</span></>) : null}
      </div>

      {edgeTip && hoverEdge ? (
        <div
          className="pointer-events-none absolute z-10 max-w-[260px] rounded-md border border-line-strong bg-panel px-2.5 py-1.5 text-[12px] shadow-sm"
          style={{ left: Math.min(hoverEdge.x + 12, 9999), top: hoverEdge.y + 12 }}
        >
          <div className="font-medium">{byId.get(edgeTip.source)?.name} — {byId.get(edgeTip.target)?.name}</div>
          <div className="text-muted">{edgeTip.shared} shared unit{edgeTip.shared === 1 ? "" : "s"}</div>
          {edgeTip.examples.length ? <ul className="mt-1 list-disc pl-4 text-muted">{edgeTip.examples.map((t, i) => <li key={i}>{t}</li>)}</ul> : null}
        </div>
      ) : null}
    </div>
  );
}
