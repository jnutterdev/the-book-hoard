import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addLocalOnlyBook } from "@/test/helpers";
import { backUpIfDue, BACKUPS_KEPT, getBackupSummary } from "./backup";
import { BACKUP_DIR } from "./paths";

const files = (): string[] => (existsSync(BACKUP_DIR) ? readdirSync(BACKUP_DIR).sort() : []);

function bookCount(name: string): unknown {
    const copy = new Database(path.join(BACKUP_DIR, name), { readonly: true });
    try {
        return copy.prepare("select count(*) from books").pluck().get();
    } finally {
        copy.close();
    }
}

beforeEach(() => {
    rmSync(BACKUP_DIR, { recursive: true, force: true });
});

describe("daily backups", () => {
    it("saves a complete copy, including changes still in the WAL", async () => {
        addLocalOnlyBook();
        expect(await backUpIfDue()).toBe("saved");
        expect(files()).toEqual(["2026-01-15.db"]);
        expect(bookCount("2026-01-15.db")).toBe(1);
        expect(await getBackupSummary()).toMatchObject({ count: 1, error: null });
    });

    it("makes one a day", async () => {
        addLocalOnlyBook();
        await backUpIfDue();
        expect(await backUpIfDue()).toBe("already_done");
        vi.setSystemTime(new Date(2026, 0, 16, 0, 5));
        expect(await backUpIfDue()).toBe("saved");
        expect(files()).toEqual(["2026-01-15.db", "2026-01-16.db"]);
    });

    it("shares one run between overlapping calls", async () => {
        addLocalOnlyBook();
        expect(await Promise.all([backUpIfDue(), backUpIfDue()])).toEqual(["saved", "saved"]);
        expect(files()).toEqual(["2026-01-15.db"]);
    });

    it("removes only its own oldest copies, however old they are", async () => {
        addLocalOnlyBook();
        mkdirSync(BACKUP_DIR);
        const old = Array.from({ length: BACKUPS_KEPT }, (_, i) => `2025-03-${String(i + 1).padStart(2, "0")}.db`);
        for (const name of [...old, "keep-me.db", "notes.txt"]) writeFileSync(path.join(BACKUP_DIR, name), "x");
        await backUpIfDue();
        expect(files()).toEqual([...old.slice(1), "2026-01-15.db", "keep-me.db", "notes.txt"]);
    });

    it("doesn't save an empty library", async () => {
        expect(await backUpIfDue()).toBe("nothing_to_save");
        expect(files()).toEqual([]);
    });

    it("reports a failure, then clears it once one works", async () => {
        addLocalOnlyBook();
        writeFileSync(BACKUP_DIR, "a file where the folder should be");
        expect(await backUpIfDue()).toBe("failed");
        expect((await getBackupSummary()).error).toBeTruthy();
        rmSync(BACKUP_DIR);
        expect(await backUpIfDue()).toBe("saved");
        expect((await getBackupSummary()).error).toBeNull();
    });
});
