import { requireOwner } from "@/lib/auth";
import { listEntities } from "@/lib/knowledge/repo";
import { PageHeader } from "@/components/ui";
import { ContextBuilder } from "./builder";

export const metadata = { title: "AI Context Center" };

const PRESETS = ["everything", "project", "academic", "applications", "professional", "preferences", "recent", "custom", "task"];

export default async function ContextPage(props: PageProps<"/context">) {
  const owner = await requireOwner();
  const sp = await props.searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined)) ?? "";
  const projects = await listEntities(owner, ["project"]);
  const preset = PRESETS.includes(one("preset")) ? one("preset") : "everything";
  const entity = projects.some((p) => p.id === one("entity")) ? one("entity") : "";
  return (
    <>
      <PageHeader
        title="AI Context Center"
        subtitle="Generate a structured context package from your approved knowledge to paste into ChatGPT, Claude, Codex or any other assistant."
      />
      <ContextBuilder
        projects={projects.map((p) => ({ id: p.id, name: p.name, unit_count: p.unit_count }))}
        initialPreset={preset}
        initialEntity={entity || projects[0]?.id || ""}
      />
    </>
  );
}
