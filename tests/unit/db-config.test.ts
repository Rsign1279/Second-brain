import { describe, expect, it } from "vitest";
import { isLocalDatabase, sslConfig } from "@/lib/db";

describe("database TLS policy", () => {
  it("detects local hosts exactly", () => {
    expect(isLocalDatabase("postgresql://u@localhost:5432/db")).toBe(true);
    expect(isLocalDatabase("postgresql://u:p@127.0.0.1/db")).toBe(true);
    expect(isLocalDatabase("postgresql://u:p@localhost.attacker.tld/db")).toBe(false);
    expect(isLocalDatabase("postgresql://u:p@127.0.0.1.nip.io/db")).toBe(false);
  });
  it("always verifies TLS for remote databases unless explicitly opted out", () => {
    const url = "postgresql://u:p@ep-example-123.us-east-2.aws.neon.tech/neondb";
    expect(sslConfig(url, {} as NodeJS.ProcessEnv)).toEqual({ rejectUnauthorized: true });
    expect(sslConfig(url, { DATABASE_CA_CERT: "-----BEGIN CERTIFICATE-----x" } as unknown as NodeJS.ProcessEnv)).toMatchObject({ rejectUnauthorized: true });
    expect(sslConfig(url, { DATABASE_TLS_INSECURE: "1" } as unknown as NodeJS.ProcessEnv)).toMatchObject({ rejectUnauthorized: false });
  });
});
