import { redirect } from "next/navigation";
import { currentOwner } from "@/lib/auth";
import { LoginForm } from "./form";

export const metadata = { title: "Sign in" };

export default async function LoginPage(props: PageProps<"/login">) {
  if (await currentOwner()) redirect("/");
  const sp = await props.searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2 text-[18px] font-semibold tracking-tight">
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVG */}
          <img src="/icon.svg" alt="" width={24} height={24} /> Second Brain
        </div>
        <p className="mb-5 text-muted">Private knowledge base. Only the owner can sign in.</p>
        {sp.error ? <p role="alert" className="mb-4 rounded-md border border-line px-3 py-2 text-bad">Sign-in link was invalid or expired.</p> : null}
        <LoginForm />
      </div>
    </main>
  );
}
