import { redirect } from "next/navigation";
import { currentOwner, ownerRow } from "@/lib/auth";
import { databaseUrl } from "@/lib/db";
import { LoginForm } from "./form";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (!databaseUrl() || !(await ownerRow())) redirect("/setup");
  if (await currentOwner()) redirect("/");
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2 text-[18px] font-semibold tracking-tight">
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVG */}
          <img src="/icon.svg" alt="" width={24} height={24} /> Second Brain
        </div>
        <p className="mb-5 text-muted">Private knowledge base. Owner sign-in only.</p>
        <LoginForm />
      </div>
    </main>
  );
}
