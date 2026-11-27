"use client";

import { useRef, useState } from "react";
import { Badge, btn, input, label, Panel, Section, textarea } from "@/components/ui";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/knowledge/types";

type Project = { id: string; name: string; unit_count: number };
type Result = { text: string; included: number; total_candidates: number; omitted_for_length: number; format: Format };
type Format = "markdown" | "json" | "text";

const PRESETS: { id: string; label: string; hint: string }[] = [
  { id: "everything", label: "Everything appropriate about me", hint: "All approved knowledge, instructions and preferences first." },
  { id: "project", label: "A specific project", hint: "Knowledge linked to one project." },
  { id: "academic", label: "Academic context", hint: "Academic, goals, achievements, commitments, decisions." },
  { id: "applications", label: "University applications", hint: "Academic, achievements, professional, goals, personal, projects." },
  { id: "professional", label: "Professional experience", hint: "Professional, achievements, projects, technical." },
  { id: "preferences", label: "Personal preferences & AI instructions", hint: "How assistants should work with you." },
  { id: "recent", label: "Recent developments (90 days)", hint: "Knowledge updated in the last 90 days." },
  { id: "custom", label: "Custom domains", hint: "Pick the categories to include." },
  { id: "task", label: "Specific task or question", hint: "Ranks knowledge by relevance to your text; keeps instructions." },
];
const LENGTHS = [
  { v: 2000, l: "Short (~2k chars)" },
  { v: 8000, l: "Medium (~8k chars)" },
  { v: 24000, l: "Long (~24k chars)" },
  { v: 64000, l: "Very long (~64k chars)" },
];
const EXT: Record<Format, { ext: string; mime: string; name: string }> = {
  markdown: { ext: "md", mime: "text/markdown", name: "Markdown" },
  json: { ext: "json", mime: "application/json", name: "JSON" },
  text: { ext: "txt", mime: "text/plain", name: "Plain text" },
};

export function ContextBuilder({ projects, initialPreset, initialEntity }: { projects: Project[]; initialPreset: string; initialEntity: string }) {
  const [preset, setPreset] = useState(initialPreset);
  const [entityId, setEntityId] = useState(initialEntity);
  const [cats, setCats] = useState<string[]>([]);
  const [task, setTask] = useState("");
  const [lengthChoice, setLengthChoice] = useState("8000");
  const [custom, setCustom] = useState("12000");
  const [historical, setHistorical] = useState(false);
  const [sens, setSens] = useState("normal");
  const [sources, setSources] = useState(true);
  const [format, setFormat] = useState<Format>("markdown");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [copyState, setCopyState] = useState<"" | "copied" | "failed">("");
  const area = useRef<HTMLTextAreaElement>(null);

  const rawLen = lengthChoice === "custom" ? Number(custom) : Number(lengthChoice);
  const maxChars = Math.min(200000, Math.max(500, Number.isFinite(rawLen) ? Math.round(rawLen) : 8000));
  const current = PRESETS.find((p) => p.id === preset);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setCopyState("");
    if (preset === "project" && !entityId) return setError("Choose a project first.");
    if (preset === "custom" && !cats.length) return setError("Choose at least one category.");
    if (preset === "task" && !task.trim()) return setError("Describe the task or question first.");
    setBusy(true);
    try {
      const res = await fetch("/api/context", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          preset, maxChars, includeHistorical: historical, maxSensitivity: sens, includeSources: sources, format,
          categories: preset === "custom" ? cats : undefined,
          entityId: preset === "project" ? entityId : undefined,
          task: preset === "task" ? task : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error ?? `Request failed (${res.status}).`);
      setResult({ ...data, format });
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopyState("copied");
    } catch {
      area.current?.focus();
      area.current?.select();
      setCopyState("failed");
    }
  }

  function download(f: Format) {
    if (!result) return;
    const m = EXT[f];
    let body = result.text;
    if (f === "json" && result.format !== "json") body = JSON.stringify({ format: result.format, context: result.text }, null, 2);
    const blob = new Blob([body], { type: `${m.mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-context-${preset}-${new Date().toISOString().slice(0, 10)}.${m.ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const chars = result?.text.length ?? 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <form onSubmit={generate} className="space-y-4" aria-label="Context options">
        <Panel className="space-y-4 p-4">
          <div>
            <label htmlFor="preset" className={label}>What to include</label>
            <select id="preset" value={preset} onChange={(e) => setPreset(e.target.value)} className={input}>
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            {current ? <p className="mt-1 text-[12px] text-faint">{current.hint}</p> : null}
          </div>

          {preset === "project" ? (
            <div>
              <label htmlFor="entity" className={label}>Project</label>
              {projects.length ? (
                <select id="entity" value={entityId} onChange={(e) => setEntityId(e.target.value)} className={input}>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.unit_count})</option>)}
                </select>
              ) : <p className="text-[13px] text-muted">No projects exist yet.</p>}
            </div>
          ) : null}

          {preset === "custom" ? (
            <fieldset>
              <legend className={label}>Categories</legend>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                {CATEGORIES.map((c) => (
                  <label key={c} className="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" checked={cats.includes(c)} onChange={(e) => setCats(e.target.checked ? [...cats, c] : cats.filter((x) => x !== c))} />
                    {CATEGORY_LABELS[c]}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          {preset === "task" ? (
            <div>
              <label htmlFor="task" className={label}>Task or question</label>
              <textarea id="task" value={task} maxLength={500} rows={3} onChange={(e) => setTask(e.target.value)} className={textarea} placeholder="e.g. Help me draft a personal statement for a computer science application" />
            </div>
          ) : null}

          <div>
            <label htmlFor="length" className={label}>Length</label>
            <select id="length" value={lengthChoice} onChange={(e) => setLengthChoice(e.target.value)} className={input}>
              {LENGTHS.map((l) => <option key={l.v} value={l.v}>{l.l}</option>)}
              <option value="custom">Custom…</option>
            </select>
            {lengthChoice === "custom" ? (
              <div className="mt-2">
                <label htmlFor="custom-len" className="sr-only">Custom length in characters</label>
                <input id="custom-len" type="number" min={500} max={200000} step={500} value={custom} onChange={(e) => setCustom(e.target.value)} className={input} />
                <p className="mt-1 text-[12px] text-faint">Characters, clamped to 500–200,000. Using {maxChars.toLocaleString()}.</p>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="format" className={label}>Format</label>
              <select id="format" value={format} onChange={(e) => setFormat(e.target.value as Format)} className={input}>
                <option value="markdown">Markdown</option>
                <option value="json">JSON</option>
                <option value="text">Plain text</option>
              </select>
            </div>
            <div>
              <label htmlFor="sens" className={label}>Max sensitivity</label>
              <select id="sens" value={sens} onChange={(e) => setSens(e.target.value)} className={input}>
                <option value="normal">Normal</option>
                <option value="personal">Personal</option>
                <option value="sensitive">Sensitive</option>
                <option value="restricted">Restricted</option>
              </select>
            </div>
          </div>
          {sens !== "normal" ? (
            <p className="rounded-md border border-line bg-sunken px-2.5 py-1.5 text-[12px] text-warn">
              Includes {sens} items and everything below it. Check the package before sharing it with a third-party service.
            </p>
          ) : null}

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={historical} onChange={(e) => setHistorical(e.target.checked)} /> Include historical and superseded items
            </label>
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={sources} onChange={(e) => setSources(e.target.checked)} /> Include source references
            </label>
          </div>

          <button type="submit" className={`${btn.primary} w-full`} disabled={busy}>{busy ? "Generating…" : "Generate context package"}</button>
        </Panel>

        <Panel className="p-4 text-[13px] text-muted">
          <h2 className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.06em]">How to use it</h2>
          <ol className="list-decimal space-y-1 pl-4">
            <li>Generate a package and copy it, or download it as a file.</li>
            <li>Paste it at the start of a new chat in any assistant, or attach the file.</li>
            <li>Add your actual request after it. Ask the assistant to treat it as background and to flag anything that looks outdated.</li>
          </ol>
          <p className="mt-2 text-faint">Only approved knowledge is included. Rejected and inbox items never appear.</p>
        </Panel>
      </form>

      <div className="min-w-0" aria-live="polite">
        {error ? <p role="alert" className="mb-3 rounded-md border border-line-strong bg-panel px-3 py-2 text-[13px] text-bad">{error}</p> : null}
        {!result ? (
          <div className="rounded-lg border border-dashed border-line-strong px-5 py-12 text-center text-muted">
            <p className="font-medium text-text">No package generated yet</p>
            <p className="mt-1">Choose options and generate. The result appears here.</p>
          </div>
        ) : (
          <Section title="Context package">
            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
              <Badge tone="accent">{result.included} included</Badge>
              <Badge tone={result.omitted_for_length ? "warn" : "neutral"}>{result.omitted_for_length} omitted for length</Badge>
              <Badge>{result.total_candidates} candidates</Badge>
              <span className="ml-auto tabular-nums">{chars.toLocaleString()} chars · ≈{Math.ceil(chars / 4).toLocaleString()} tokens</span>
            </div>
            {result.included === 0 ? (
              <p className="mb-2 text-[13px] text-muted">No approved items matched these options. Try a broader preset, include historical items, or raise the sensitivity limit.</p>
            ) : null}
            <label htmlFor="out" className="sr-only">Generated context package</label>
            <textarea ref={area} id="out" readOnly value={result.text} rows={22} spellCheck={false} onFocus={(e) => e.currentTarget.select()}
              className={`${textarea} resize-y font-mono text-[12px] leading-5`} />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" onClick={copy} className={btn.primary}>Copy to clipboard</button>
              <button type="button" onClick={() => download("markdown")} className={btn.secondary}>Download .md</button>
              <button type="button" onClick={() => download("json")} className={btn.secondary}>Download .json</button>
              <button type="button" onClick={() => download("text")} className={btn.secondary}>Download .txt</button>
              <span role="status" className="text-[13px]">
                {copyState === "copied" ? <span className="text-ok">Copied to clipboard.</span> : null}
                {copyState === "failed" ? <span className="text-warn">Clipboard unavailable. The text is selected; press Ctrl/Cmd+C.</span> : null}
              </span>
            </div>
            <p className="mt-1 text-[12px] text-faint">Token count is a rough estimate (characters ÷ 4). Generated as {EXT[result.format].name}. .md and .txt save the text as shown; .json wraps it unless it is already JSON.</p>
          </Section>
        )}
      </div>
    </div>
  );
}
