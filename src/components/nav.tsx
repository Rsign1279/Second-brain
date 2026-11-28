"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const GROUPS: { label?: string; items: { href: string; label: string; key?: string }[] }[] = [
  { items: [{ href: "/", label: "Overview" }, { href: "/search", label: "Search", key: "/" }, { href: "/review", label: "Review inbox" }] },
  {
    label: "Knowledge",
    items: [
      { href: "/projects", label: "Projects" },
      { href: "/personal", label: "Personal context" },
      { href: "/academics", label: "Academics" },
      { href: "/professional", label: "Experience & achievements" },
      { href: "/people", label: "People & organizations" },
      { href: "/decisions", label: "Decisions" },
      { href: "/technical", label: "Technical, research & tasks" },
    ],
  },
  { label: "Explore", items: [{ href: "/graph", label: "Knowledge graph" }, { href: "/timeline", label: "Timeline" }] },
  {
    label: "Tools",
    items: [
      { href: "/context", label: "AI Context Center" },
      { href: "/migration", label: "Migration Center" },
      { href: "/settings", label: "Settings & data" },
    ],
  },
];

function active(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function Nav({ email, reviewCount }: { email: string; reviewCount: number }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    setOpen(false);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const body = (
    <>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const q = searchRef.current?.value.trim();
          if (q) router.push(`/search?q=${encodeURIComponent(q)}`);
        }}
        className="px-3 pb-3"
      >
        <label htmlFor="global-search" className="sr-only">Search knowledge</label>
        <input
          id="global-search"
          ref={searchRef}
          type="search"
          placeholder="Search…  ⌘K"
          className="h-8 w-full rounded-md border border-field bg-panel px-2.5 text-[13px] placeholder:text-faint focus:border-accent focus:outline-none"
        />
      </form>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 pb-4">
        {GROUPS.map((g, i) => (
          <div key={i} className="mb-3">
            {g.label ? <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">{g.label}</div> : null}
            <ul>
              {g.items.map((it) => (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    aria-current={active(path, it.href) ? "page" : undefined}
                    className={`flex items-center justify-between rounded-md px-2 py-1.5 text-[13px] ${
                      active(path, it.href) ? "bg-sunken font-medium text-text" : "text-muted hover:bg-sunken hover:text-text"
                    }`}
                  >
                    {it.label}
                    {it.href === "/review" && reviewCount > 0 ? (
                      <span className="rounded bg-accent-soft px-1.5 text-[11px] font-semibold tabular-nums text-accent">{reviewCount}</span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line px-3 py-3 text-[12px] text-muted">
        <div className="truncate" title={email}>{email}</div>
        <div className="mt-2 flex items-center gap-2">
          <ThemeToggle />
          <form action="/auth/signout" method="post">
            <button className="rounded px-1.5 py-0.5 hover:bg-sunken hover:text-text">Sign out</button>
          </form>
        </div>
      </div>
    </>
  );

  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-line bg-bg/95 px-4 backdrop-blur md:hidden">
        <button aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(true)} className="-ml-1 rounded p-1.5 hover:bg-sunken">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden><path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </button>
        <Link href="/" className="font-semibold">Second Brain</Link>
      </div>
      {open ? <div className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setOpen(false)} aria-hidden /> : null}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-line bg-bg pt-3 transition-transform md:visible md:sticky md:top-0 md:z-0 md:h-dvh md:translate-x-0 ${
          open ? "visible translate-x-0" : "invisible -translate-x-full"
        }`}
      >
        <Link href="/" className="mb-3 flex items-center gap-2 px-4 font-semibold tracking-tight">
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVG */}
          <img src="/icon.svg" alt="" width={20} height={20} /> Second Brain
        </Link>
        {body}
      </aside>
    </>
  );
}

const THEME_EVENT = "sb-theme-change";
function readTheme(): string {
  try { return localStorage.getItem("sb-theme") ?? "system"; } catch { return "system"; }
}
function subscribeTheme(cb: () => void) {
  window.addEventListener(THEME_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(THEME_EVENT, cb); window.removeEventListener("storage", cb); };
}

function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "system");
  const next = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
  return (
    <button
      className="rounded px-1.5 py-0.5 hover:bg-sunken hover:text-text"
      onClick={() => {
        try { if (next === "system") localStorage.removeItem("sb-theme"); else localStorage.setItem("sb-theme", next); } catch {}
        if (next === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = next;
        window.dispatchEvent(new Event(THEME_EVENT));
      }}
      title="Change theme"
    >
      Theme: {theme}
    </button>
  );
}
