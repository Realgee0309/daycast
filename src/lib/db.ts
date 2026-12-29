import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";

type QueryResult<T> = { rows: T[] };

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbReady?: Promise<void>;
};

export function usingHostedPostgres(): boolean {
  return databaseUrl !== "";
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ready();
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  const db = await localDb();
  return (await db.query<T>(text, params)).rows;
}

export async function sqlExec(text: string): Promise<void> {
  await ready();
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    await cache.dbPool.query(text);
    return;
  }
  const db = await localDb();
  await db.exec(text);
}

async function ready(): Promise<void> {
  cache.dbReady ??= boot().catch((error: unknown) => {
    cache.dbReady = undefined;
    throw error;
  });
  await cache.dbReady;
}

async function boot(): Promise<void> {
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building && databaseUrl === "") {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  if (databaseUrl !== "") return;
  await localDb();
}

async function localDb(): Promise<PGlite> {
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal(): Promise<PGlite> {
  const memory = process.env.NODE_ENV === "production" || process.env.DAYCAST_MEMORY_DB === "1";
  const db = new PGlite(memory ? undefined : ".pglite");
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
  const dir = path.join(process.cwd(), "migrations");
  const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files.filter((f) => !done.has(f))) {
    const migration = await readFile(path.join(dir, file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(migration);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
  return db;
}

/** Pool-shaped adapter so Better Auth can use Postgres or local PGlite. */
export function authPool(): pg.Pool {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return cache.dbPool;
  }
  return pglitePool as unknown as pg.Pool;
}

const pglitePool = {
  async query(text: string, params?: unknown[]) {
    await ready();
    const db = await localDb();
    const result = await db.query(text, params ?? []);
    return { rows: result.rows, rowCount: result.rows.length };
  },
  async connect() {
    await ready();
    const db = await localDb();
    return {
      query: async (text: string, params?: unknown[]) => {
        const result = await db.query(text, params ?? []);
        return { rows: result.rows, rowCount: result.rows.length };
      },
      release() {},
    };
  },
  on() {
    return pglitePool;
  },
  async end() {},
};

export type { QueryResult };
