/** Runs query thunks one after another on a single connection (pg clients are not concurrent). */
export async function serial<T extends readonly (() => Promise<unknown>)[]>(
  fns: T,
): Promise<{ -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const out: unknown[] = [];
  for (const f of fns) out.push(await f());
  return out as { -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> };
}
