import { randomBytes } from "node:crypto";
import { sql } from "./db";

export async function appSecret(name: string): Promise<string> {
  const existing = await sql<{ value: string }>("select value from app_secret where name = $1", [name]);
  if (existing[0]?.value) return existing[0].value;
  const value = randomBytes(48).toString("base64url");
  await sql("insert into app_secret (name, value) values ($1, $2) on conflict (name) do nothing", [name, value]);
  const again = await sql<{ value: string }>("select value from app_secret where name = $1", [name]);
  if (!again[0]?.value) throw new Error("Could not store the application secret.");
  return again[0].value;
}
