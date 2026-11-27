import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { authMode, supabaseServer, TEST_COOKIE } from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (authMode() === "test") (await cookies()).delete(TEST_COOKIE);
  else await (await supabaseServer()).auth.signOut();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url, { status: 303 });
}
