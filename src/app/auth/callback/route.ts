import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const url = req.nextUrl.clone();
  url.search = "";
  if (code) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) { url.pathname = "/"; return NextResponse.redirect(url); }
  }
  url.pathname = "/login";
  url.searchParams.set("error", "link");
  return NextResponse.redirect(url);
}
