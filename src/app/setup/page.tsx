import { redirect } from "next/navigation";
import { ownerRow } from "@/lib/auth";
import { databaseUrl } from "@/lib/db";
import { SetupForm } from "./form";

export const metadata = { title: "Set up" };

export default async function SetupPage() {
  const configured = Boolean(databaseUrl());
  if (configured && (await ownerRow())) redirect("/login");
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-2 text-[18px] font-semibold tracking-tight">Set up your Second Brain</h1>
        {configured ? (
          <>
            <p className="mb-5 text-muted">One time only: prove you own this deployment and choose your password.</p>
            <SetupForm />
          </>
        ) : (
          <p className="text-muted">This deployment has no database yet. In Vercel, open the project → Storage → connect a Postgres (Neon) database, then redeploy.</p>
        )}
      </div>
    </main>
  );
}
