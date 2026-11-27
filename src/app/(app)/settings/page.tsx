import Link from "next/link";
import { authMode, requireOwner } from "@/lib/auth";
import { auditLog } from "@/lib/knowledge/repo";
import { btn, Empty, fmtDate, PageHeader, Panel, Section } from "@/components/ui";
import { EncryptedBackup, ImportRestore } from "./backup-tools";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const owner = await requireOwner();
  const mode = authMode();
  const audit = await auditLog(owner, 100);

  return (
    <>
      <PageHeader title="Settings" subtitle="Account, security, and ownership of your data." />

      <Section title="Account">
        <Panel className="p-4">
          <p>Signed in as <strong className="font-medium">{owner.email}</strong></p>
          <p className="mt-1 text-muted">
            {mode === "supabase"
              ? "Authentication is handled by Supabase. Only this owner account can read or write data."
              : "Test authentication mode is active (local development and automated tests only)."}
          </p>
        </Panel>
      </Section>

      <Section title="Security">
        <Panel className="p-4">
          {mode === "test" ? (
            <p className="mb-3 text-muted">The password is managed by environment configuration in test mode and cannot be changed here.</p>
          ) : null}
          <PasswordForm disabled={mode === "test"} />
        </Panel>
      </Section>

      <Section title="Data export">
        <Panel className="p-4">
          <p className="mb-3 text-muted">Download everything in the open format of your choice. JSON is a complete bundle that can be re-imported; Markdown and CSV are for reading and spreadsheets.</p>
          <div className="flex flex-wrap gap-2">
            <a className={btn.secondary} href="/api/export?format=json" download>JSON (restorable)</a>
            <a className={btn.secondary} href="/api/export?format=markdown" download>Markdown</a>
            <a className={btn.secondary} href="/api/export?format=csv" download>CSV</a>
          </div>
        </Panel>
      </Section>

      <Section title="Encrypted backup">
        <Panel className="p-4">
          <p className="mb-3 max-w-xl text-muted">
            Encrypts the full JSON export in your browser with a passphrase (PBKDF2-SHA256, AES-256-GCM); the passphrase is never sent to the server.
            <strong className="font-medium text-text"> The passphrase cannot be recovered</strong> — without it the backup is unreadable.
            Decrypt outside the app with <code>node scripts/decrypt-backup.mjs file.sbbackup</code>.
          </p>
          <EncryptedBackup />
        </Panel>
      </Section>

      <Section title="Import & restore">
        <Panel className="p-4">
          <p className="mb-3 max-w-xl text-muted">Restore from a JSON export or an encrypted backup. Importing is idempotent: items already present are not duplicated.</p>
          <ImportRestore />
        </Panel>
      </Section>

      <Section title="Audit history" action={<span className="text-[12px] text-faint">last {audit.length}</span>}>
        {audit.length === 0 ? <Empty title="No changes recorded yet" /> : (
          <div className="overflow-x-auto rounded-lg border border-line bg-panel">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead className="border-b border-line text-[12px] text-muted">
                <tr><th className="px-3 py-2 font-medium">When</th><th className="px-3 py-2 font-medium">Op</th><th className="px-3 py-2 font-medium">Unit</th><th className="px-3 py-2 font-medium">Changed fields</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {audit.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">{fmtDate(r.changed_at)} {new Date(r.changed_at).toISOString().slice(11, 16)}Z</td>
                    <td className="px-3 py-2">{r.op}</td>
                    <td className="px-3 py-2">{r.op === "delete" ? (r.title || r.unit_id) : <Link href={`/knowledge/${r.unit_id}`} className="text-accent hover:underline">{r.title || r.unit_id}</Link>}</td>
                    <td className="px-3 py-2 text-muted">{r.changed?.join(", ") ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Data ownership">
        <Panel className="space-y-1.5 p-4 text-muted">
          <p>Your data lives in a Postgres database you control, protected by row-level security so only the owner account can read it.</p>
          <p>You can export it at any time as JSON, Markdown, or CSV. The JSON bundle (and the decrypted .sbbackup) can be imported into any other instance of this app.</p>
          <p>To restore elsewhere: deploy the app against an empty database, sign in, and use Import &amp; restore above. Full details are in <code>docs/DATA_OWNERSHIP.md</code>.</p>
        </Panel>
      </Section>
    </>
  );
}
