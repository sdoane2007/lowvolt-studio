import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export type RuntimeBindings = {
  DB: D1Database;
  BUCKET: R2Bucket;
};

export async function getRuntimeBindings(): Promise<RuntimeBindings> {
  // Keep the Cloudflare virtual module request-scoped. This allows the
  // generated Worker to be inspected by Node while still using real bindings
  // when an API request runs inside Workerd.
  const { env } = await import("cloudflare:workers");
  const bindings = env as unknown as Partial<RuntimeBindings>;
  if (!bindings.DB) throw new Error("Cloudflare D1 binding `DB` is unavailable.");
  if (!bindings.BUCKET) throw new Error("Cloudflare R2 binding `BUCKET` is unavailable.");
  return bindings as RuntimeBindings;
}

export function getDb(binding: D1Database) {
  return drizzle(binding, { schema });
}
