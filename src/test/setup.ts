import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, afterEach, beforeEach, vi } from "vitest";
import { RateLimiter } from "@/lib/hardcover/rate-limiter";

// Set before anything imports the database client, so tests can't open the real library.
const dataDir = mkdtempSync(path.join(tmpdir(), "book-hoard-test-"));
process.env.BOOK_HOARD_DATA_DIR = dataDir;
process.env.DATABASE_PATH = path.join(dataDir, "test.db");
process.env.HARDCOVER_API_KEY = "test-token";

vi.mock("@/lib/log", () => ({ log: { warn: vi.fn(async () => {}), error: vi.fn(async () => {}) } }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

// Read by the Hardcover client when it loads. Big enough that only a 429 makes a test wait.
const limiterHolder = globalThis as typeof globalThis & { hardcoverLimiter?: RateLimiter };
const newLimiter = (): RateLimiter => new RateLimiter(1_000_000, 1_000_000);
const limiter = (limiterHolder.hardcoverLimiter = newLimiter());

const { db } = await import("@/db/client");
const client = (db as typeof db & { $client: Database.Database }).$client;
if (client.name !== process.env.DATABASE_PATH) throw new Error(`Tests opened the wrong database: ${client.name}`);
migrate(db, { migrationsFolder: "./drizzle" });

const tables = client
    .prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '__drizzle%'")
    .pluck()
    .all() as string[];

beforeEach(() => {
    client.pragma("foreign_keys = OFF");
    for (const table of tables) client.prepare(`delete from "${table}"`).run();
    client.pragma("foreign_keys = ON");

    // Midday, so moving the clock forward a little never changes the date.
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: new Date(2026, 0, 15, 12) });
    // Restart the limiter on the fake clock, and forget any pause from the last test.
    Object.assign(limiter, newLimiter());
    vi.stubGlobal("fetch", async () => {
        throw new Error("Tests must not use the network. Start a FakeHardcover.");
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

afterAll(() => {
    client.close();
    rmSync(dataDir, { recursive: true, force: true });
});
