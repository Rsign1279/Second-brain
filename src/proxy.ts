import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const PUBLIC = [/^\/login$/, /^\/auth\//, /^\/manifest\.webmanifest$/, /^\/icon/, /^\/favicon/, /^\/api\/health$/, /^\/api\/migrate$/];

const harden = <T extends object | undefined>(o: T) =>
  ({ ...(o ?? {}), httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" }) as T;

function csp(nonce: string) {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes are used for small layout values (bars, graph); scripts stay nonce-only.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC.some((r) => r.test(path));
  const pending: { name: string; value: string; options: object | undefined }[] = [];
  let signedIn = false;

  if (process.env.AUTH_MODE === "test") {
    signedIn = Boolean(request.cookies.get("sb_test_session")?.value);
  } else {
    const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value, options } of list) {
            request.cookies.set(name, value); // downstream server code sees the refreshed session
            pending.push({ name, value, options });
          }
        },
      },
    });
    const { data } = await sb.auth.getUser();
    signedIn = Boolean(data.user);
  }

  // Full owner verification happens server-side in every page and route;
  // this only keeps signed-out visitors away from app routes.
  if (!signedIn && !isPublic) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = csp(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  for (const { name, value, options } of pending) response.cookies.set(name, value, harden(options));
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("x-robots-tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|svg|ico|webp|jpg)$).*)"],
};
