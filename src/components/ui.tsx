import Link from "next/link";
import type { ReactNode } from "react";
import { CATEGORY_LABELS, CONFIDENCE_LABELS, type Category } from "@/lib/knowledge/types";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("mb-8", className)}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-lg border border-line bg-panel", className)}>{children}</div>;
}

const btnBase = "inline-flex items-center justify-center gap-1.5 rounded-md px-3 h-8 text-[13px] font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap";
export const btn = {
  primary: cx(btnBase, "bg-accent text-on-accent hover:opacity-90"),
  secondary: cx(btnBase, "border border-field bg-panel hover:bg-sunken"),
  ghost: cx(btnBase, "hover:bg-sunken text-muted hover:text-text"),
  danger: cx(btnBase, "border border-field text-bad hover:bg-sunken"),
};

export function LinkButton({ href, children, variant = "secondary" }: { href: string; children: ReactNode; variant?: keyof typeof btn }) {
  return <Link href={href} className={btn[variant]}>{children}</Link>;
}

export const input = "h-8 w-full rounded-md border border-field bg-panel px-2.5 text-[13px] placeholder:text-faint focus:border-accent focus:outline-none";
export const textarea = "w-full rounded-md border border-field bg-panel px-2.5 py-2 text-[13px] placeholder:text-faint focus:border-accent focus:outline-none";
export const label = "mb-1 block text-[12px] font-medium text-muted";

export function Badge({ children, tone = "neutral", title }: { children: ReactNode; tone?: "neutral" | "accent" | "ok" | "warn" | "bad"; title?: string }) {
  const tones = {
    neutral: "bg-sunken text-muted border-line",
    accent: "bg-accent-soft text-accent border-transparent",
    ok: "text-ok border-line",
    warn: "text-warn border-line",
    bad: "text-bad border-line",
  };
  return <span title={title} className={cx("inline-flex items-center rounded border px-1.5 py-px text-[11px] font-medium leading-4", tones[tone])}>{children}</span>;
}

export function CategoryBadge({ category }: { category: string }) {
  return <Badge>{CATEGORY_LABELS[category as Category] ?? category}</Badge>;
}

export function StatusBadges({ status, confidence, sensitivity, review }: { status?: string; confidence?: string; sensitivity?: string; review?: string }) {
  return (
    <>
      {status && status !== "current" ? <Badge tone="warn">{status}</Badge> : null}
      {confidence && ["assistant_suggestion", "inferred", "unverified"].includes(confidence) ? (
        <Badge tone="warn" title="Not a confirmed fact">{CONFIDENCE_LABELS[confidence as keyof typeof CONFIDENCE_LABELS]}</Badge>
      ) : null}
      {sensitivity && sensitivity !== "normal" ? <Badge tone={sensitivity === "restricted" ? "bad" : "neutral"}>{sensitivity}</Badge> : null}
      {review && review !== "approved" ? <Badge tone={review === "conflict" ? "bad" : "accent"}>{review}</Badge> : null}
    </>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-5 py-8 text-center">
      <p className="font-medium">{title}</p>
      {children ? <div className="mt-1 text-muted">{children}</div> : null}
    </div>
  );
}

export function Stat({ label: l, value, hint, href }: { label: string; value: ReactNode; hint?: ReactNode; href?: string }) {
  const body = (
    <div className="min-w-0 px-4 py-3">
      <div className="text-[12px] text-muted">{l}</div>
      <div className="mt-0.5 text-[20px] font-semibold tabular-nums tracking-tight">{value}</div>
      {hint ? <div className="mt-0.5 text-[12px] leading-snug text-faint">{hint}</div> : null}
    </div>
  );
  return href ? <Link href={href} className="block hover:bg-sunken">{body}</Link> : body;
}

export function fmtDate(d: string | Date | null | undefined, precision?: string) {
  if (!d) return "";
  const date = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + "T00:00:00Z") : new Date(d);
  if (Number.isNaN(date.getTime())) return String(d);
  if (precision === "year") return String(date.getUTCFullYear());
  if (precision === "month") return date.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function relTime(d: string | Date) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(d);
}

type ListUnit = {
  id: string; category: string; title: string; claim: string; status: string; confidence: string; sensitivity: string;
  review_state: string; event_date: string | null; date_precision: string; updated_at: string; ref_count?: number;
  entities?: { id: string; name: string; kind: string }[]; excerpt?: string;
};

export function UnitList({ units, showCategory = true, empty }: { units: ListUnit[]; showCategory?: boolean; empty?: ReactNode }) {
  if (!units.length) return <>{empty ?? <Empty title="Nothing here yet" />}</>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
      {units.map((u) => (
        <li key={u.id}>
          <Link href={`/knowledge/${u.id}`} className="block px-4 py-3 hover:bg-sunken">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium">{u.title}</span>
              {showCategory ? <CategoryBadge category={u.category} /> : null}
              <StatusBadges status={u.status} confidence={u.confidence} sensitivity={u.sensitivity} review={u.review_state} />
              <span className="ml-auto shrink-0 text-[12px] tabular-nums text-faint">
                {u.event_date ? fmtDate(u.event_date, u.date_precision) : <span title="Last updated (no event date)">updated {relTime(u.updated_at)}</span>}
              </span>
            </div>
            {u.excerpt ? (
              <p className="mt-0.5 line-clamp-2 text-muted" dangerouslySetInnerHTML={{ __html: highlight(u.excerpt) }} />
            ) : (
              <p className="mt-0.5 line-clamp-2 text-muted">{u.claim}</p>
            )}
            {(u.entities?.length || u.ref_count !== undefined) ? (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-faint">
                {u.entities?.slice(0, 4).map((e) => <span key={e.id}>{e.name}</span>)}
                {u.ref_count !== undefined ? <span>{u.ref_count} source{u.ref_count === 1 ? "" : "s"}</span> : null}
              </div>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** ts_headline output uses << >> markers; escape everything else. */
export function highlight(s: string) {
  const esc = s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc.replace(/&lt;&lt;/g, "<mark>").replace(/&gt;&gt;/g, "</mark>");
}
