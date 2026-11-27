import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { timeline, type UnitRow } from "@/lib/knowledge/repo";
import { Badge, CategoryBadge, cx, Empty, fmtDate, PageHeader, StatusBadges } from "@/components/ui";

export const metadata = { title: "Timeline" };

const GROUPS = {
  all: { label: "All", cats: undefined },
  achievements: { label: "Achievements", cats: ["achievement"] },
  projects: { label: "Project milestones & events", cats: ["project", "event"] },
  decisions: { label: "Decisions", cats: ["decision"] },
  commitments: { label: "Commitments & tasks", cats: ["commitment", "task"] },
  academic: { label: "Academic", cats: ["academic"] },
} as const;
type GroupKey = keyof typeof GROUPS;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function eventLabel(u: UnitRow) {
  const d = u.event_date!;
  switch (u.date_precision) {
    case "year": return fmtDate(d, "year");
    case "month": return fmtDate(d, "month");
    case "approximate": return `c. ${fmtDate(d, "month")}`;
    default: return fmtDate(d, "day");
  }
}

export default async function TimelinePage(props: PageProps<"/timeline">) {
  const owner = await requireOwner();
  const sp = await props.searchParams;
  const raw = Array.isArray(sp.group) ? sp.group[0] : sp.group;
  const group: GroupKey = raw && raw in GROUPS ? (raw as GroupKey) : "all";
  const cats = GROUPS[group].cats;
  const units = await timeline(owner, cats ? [...cats] : undefined);

  // year -> month bucket (0-11, or 12 = year-only precision) -> items
  const years = new Map<string, Map<number, UnitRow[]>>();
  for (const u of units) {
    const y = u.event_date!.slice(0, 4);
    const m = u.date_precision === "year" ? 12 : Number(u.event_date!.slice(5, 7)) - 1;
    if (!years.has(y)) years.set(y, new Map());
    const ym = years.get(y)!;
    if (!ym.has(m)) ym.set(m, []);
    ym.get(m)!.push(u);
  }
  const yearKeys = [...years.keys()].sort((a, b) => Number(b) - Number(a));

  return (
    <>
      <PageHeader
        title="Timeline"
        subtitle="Approved knowledge with an event date, newest first. The date shown is when it happened; “recorded” is when it was saved here."
      />

      <nav aria-label="Filter by category group" className="mb-6 flex flex-wrap gap-2">
        {(Object.keys(GROUPS) as GroupKey[]).map((k) => (
          <Link
            key={k}
            href={k === "all" ? "/timeline" : `/timeline?group=${k}`}
            aria-current={group === k ? "page" : undefined}
            className={cx(
              "rounded-full border px-3 py-1 text-[13px]",
              group === k ? "border-transparent bg-accent-soft font-medium text-accent" : "border-line-strong bg-panel text-muted hover:bg-sunken hover:text-text",
            )}
          >
            {GROUPS[k].label}
          </Link>
        ))}
      </nav>

      {units.length === 0 ? (
        <Empty title="Nothing on the timeline">
          {group === "all"
            ? "Knowledge units appear here once they are approved and have an event date."
            : `No approved ${GROUPS[group].label.toLowerCase()} have an event date.`}
        </Empty>
      ) : (
        <div className="space-y-10">
          <p className="text-[12px] text-faint">{units.length} item{units.length === 1 ? "" : "s"}{units.length >= 1000 ? " (showing the most recent 1000)" : ""}</p>
          {yearKeys.map((y) => {
            const months = years.get(y)!;
            const mKeys = [...months.keys()].sort((a, b) => (a === 12 ? 1 : b === 12 ? -1 : b - a));
            return (
              <section key={y} aria-labelledby={`y-${y}`}>
                <h2 id={`y-${y}`} className="mb-3 border-b border-line pb-1 text-[18px] font-semibold tracking-tight">{y}</h2>
                <div className="space-y-6">
                  {mKeys.map((m) => (
                    <div key={m} className="grid gap-x-6 gap-y-1 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
                      <h3 className="pt-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">{m === 12 ? "Year only" : MONTHS[m]}</h3>
                      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
                        {months.get(m)!.map((u) => {
                          const faded = u.status !== "current";
                          return (
                            <li key={u.id} className={cx(faded && "opacity-65")}>
                              <div className="px-4 py-3">
                                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                                  <time dateTime={u.event_date!} className="w-28 shrink-0 text-[13px] font-medium tabular-nums">{eventLabel(u)}</time>
                                  <Link href={`/knowledge/${u.id}`} className="font-medium hover:underline">{u.title}</Link>
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5 sm:pl-[7.5rem]">
                                  <CategoryBadge category={u.category} />
                                  {u.status === "superseded" ? <Badge tone="warn" title="Replaced by a newer unit">superseded</Badge> : null}
                                  <StatusBadges status={u.status === "superseded" ? undefined : u.status} confidence={u.confidence} sensitivity={u.sensitivity} review={u.review_state} />
                                  {u.date_precision === "approximate" ? <Badge title="Date is approximate">approximate</Badge> : null}
                                  <span className="text-[12px] text-faint">recorded {fmtDate(u.recorded_at)}</span>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
