"use client";

import { useState } from "react";
import { btn, input, label, Panel } from "@/components/ui";
import { decryptBackup, encryptBackup, isEncryptedBackup } from "@/lib/crypto-backup";

type Report = {
  runId: string | null;
  entities: { created: number; matched: number };
  sources: { created: number; matched: number };
  units: { added: number; linked: number; unchanged: number; flaggedSimilar: number };
  refsAdded: number; ledgerInserted: number; redactions: number; warnings: string[];
};

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function EncryptedBackup() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (pw.length < 12) return setMsg({ ok: false, text: "Use a passphrase of at least 12 characters." });
    if (pw !== pw2) return setMsg({ ok: false, text: "The passphrases do not match." });
    setBusy(true);
    try {
      const res = await fetch("/api/export?format=json", { cache: "no-store" });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const enc = await encryptBackup(await res.text(), pw);
      download(`second-brain-${new Date().toISOString().slice(0, 10)}.sbbackup`, enc, "application/json");
      setMsg({ ok: true, text: "Encrypted backup downloaded. Keep the passphrase safe: it cannot be recovered." });
      setPw(""); setPw2("");
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Backup failed" });
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={run} className="max-w-sm space-y-3">
      <div>
        <label htmlFor="bk-pw" className={label}>Passphrase (min. 12 characters)</label>
        <input id="bk-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={input} required />
      </div>
      <div>
        <label htmlFor="bk-pw2" className={label}>Confirm passphrase</label>
        <input id="bk-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={input} required />
      </div>
      <button className={btn.primary} disabled={busy}>{busy ? "Encrypting…" : "Download encrypted backup"}</button>
      <p role="status" className={msg ? (msg.ok ? "text-ok" : "text-bad") : "sr-only"}>{msg?.text}</p>
    </form>
  );
}

export function ImportRestore() {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [encrypted, setEncrypted] = useState(false);
  const [pw, setPw] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  async function pick(f: File | null) {
    setFile(f); setText(null); setErr(null); setReport(null); setEncrypted(false);
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) return setErr("File is larger than the 20 MB import limit.");
    const t = await f.text();
    setText(t); setEncrypted(isEncryptedBackup(t));
  }

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (text === null) return;
    setErr(null); setReport(null); setBusy(true);
    try {
      const body = encrypted ? await decryptBackup(text, pw) : text;
      const res = await fetch(`/api/import${review ? "?mode=review" : ""}`, { method: "POST", headers: { "content-type": "application/json" }, body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const issues: string[] = Array.isArray(data.issues) ? data.issues : [];
        throw new Error([data.error ?? `Import failed (${res.status})`, ...issues].join("\n"));
      }
      setReport(data as Report);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Import failed");
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={run} className="max-w-xl space-y-3">
      <div>
        <label htmlFor="imp-file" className={label}>Bundle (.json) or encrypted backup (.sbbackup)</label>
        <input id="imp-file" type="file" accept=".json,.sbbackup,application/json" onChange={(e) => pick(e.target.files?.[0] ?? null)}
          className="block w-full text-[13px] file:mr-3 file:h-8 file:rounded-md file:border file:border-line-strong file:bg-panel file:px-3 file:text-[13px]" />
      </div>
      {encrypted ? (
        <div className="max-w-sm">
          <label htmlFor="imp-pw" className={label}>Backup passphrase</label>
          <input id="imp-pw" type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} className={input} required />
        </div>
      ) : null}
      <label className="flex items-start gap-2 text-[13px]">
        <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} className="mt-0.5" />
        <span>Send similar-but-new items to the review inbox instead of adding them as approved</span>
      </label>
      <button className={btn.primary} disabled={busy || text === null || (encrypted && !pw)}>{busy ? "Importing…" : "Import"}</button>
      {file && text === null && !err ? <span className="ml-2 text-muted">Reading…</span> : null}
      <div role="status" aria-live="polite">
        {err ? <p className="whitespace-pre-line text-bad">{err}</p> : null}
        {report ? (
          <Panel className="mt-1 p-4" >
            <p className="mb-2 font-medium">Import report</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-[13px]">
              <dt className="text-muted">Units added</dt><dd data-testid="r-added" className="tabular-nums">{report.units.added}</dd>
              <dt className="text-muted">Units linked (new sources/entities)</dt><dd className="tabular-nums">{report.units.linked}</dd>
              <dt className="text-muted">Units unchanged</dt><dd className="tabular-nums">{report.units.unchanged}</dd>
              <dt className="text-muted">Sent to review (similar)</dt><dd className="tabular-nums">{report.units.flaggedSimilar}</dd>
              <dt className="text-muted">Entities created / matched</dt><dd className="tabular-nums">{report.entities.created} / {report.entities.matched}</dd>
              <dt className="text-muted">Sources created / matched</dt><dd className="tabular-nums">{report.sources.created} / {report.sources.matched}</dd>
              <dt className="text-muted">References added</dt><dd className="tabular-nums">{report.refsAdded}</dd>
              <dt className="text-muted">Ledger rows added</dt><dd className="tabular-nums">{report.ledgerInserted}</dd>
              <dt className="text-muted">Secrets redacted</dt><dd className="tabular-nums">{report.redactions}</dd>
            </dl>
            {report.warnings.length ? (
              <ul className="mt-2 list-disc pl-5 text-warn">{report.warnings.slice(0, 20).map((w, i) => <li key={i}>{w}</li>)}</ul>
            ) : null}
          </Panel>
        ) : null}
      </div>
    </form>
  );
}
