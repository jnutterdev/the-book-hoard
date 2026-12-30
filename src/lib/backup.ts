import "server-only";

import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import Database from "better-sqlite3";
import { db } from "@/db/client";
import { HOUR_MS, localDate } from "@/lib/dates";
import { log } from "@/lib/log";
import { BACKUP_DIR } from "@/lib/paths";

export const BACKUPS_KEPT = 14;
const BACKUP_NAME = /^\d{4}-\d{2}-\d{2}\.db$/;

// Shared through globalThis because startup code and pages are bundled separately.
const state = globalThis as typeof globalThis & {
    bookHoardBackupTimer?: NodeJS.Timeout;
    bookHoardBackupRunning?: Promise<BackupResult>;
    bookHoardBackupError?: string | null;
};

export type BackupResult = "saved" | "already_done" | "nothing_to_save" | "failed";

/** Backup file names, newest first. */
async function listBackups(): Promise<string[]> {
    const names = await readdir(BACKUP_DIR).catch((error: NodeJS.ErrnoException): string[] => {
        if (error.code === "ENOENT") return [];
        throw error;
    });
    return names.filter((name) => BACKUP_NAME.test(name)).sort().reverse();
}

function hasBooks(client: Database.Database): boolean {
    const table = client.prepare("select 1 from sqlite_master where type = 'table' and name = 'books'").get();
    return table !== undefined && client.prepare("select 1 from books limit 1").get() !== undefined;
}

/** Throws unless the copy opens and passes SQLite's own check. */
function verify(file: string): void {
    const copy = new Database(file, { fileMustExist: true });
    try {
        // Leaves one self-contained file, with no -wal needed beside it.
        copy.pragma("journal_mode = DELETE");
        const result = copy.pragma("integrity_check", { simple: true });
        if (result !== "ok") throw new Error(`The copy failed SQLite's check: ${String(result)}`);
        if (!hasBooks(copy)) throw new Error("The copy has no books in it");
    } finally {
        copy.close();
    }
}

async function makeBackup(): Promise<BackupResult> {
    const name = `${localDate(new Date())}.db`;
    const temporary = path.join(BACKUP_DIR, `.${name}.${process.pid}.tmp`);
    try {
        if ((await listBackups()).includes(name)) {
            state.bookHoardBackupError = null;
            return "already_done";
        }
        // An empty library must never push out copies of a full one.
        if (!hasBooks(db.$client)) return "nothing_to_save";

        await mkdir(BACKUP_DIR, { recursive: true });
        await db.$client.backup(temporary);
        verify(temporary);
        await rename(temporary, path.join(BACKUP_DIR, name));
        for (const old of (await listBackups()).slice(BACKUPS_KEPT)) await rm(path.join(BACKUP_DIR, old));
        state.bookHoardBackupError = null;
        return "saved";
    } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        state.bookHoardBackupError = error instanceof Error ? error.message : String(error);
        void log.error("Couldn't back up the library", { folder: BACKUP_DIR }, error);
        return "failed";
    }
}

/** Saves today's copy of the library, unless there is one already. Never throws. */
export function backUpIfDue(): Promise<BackupResult> {
    state.bookHoardBackupRunning ??= makeBackup().finally(() => {
        state.bookHoardBackupRunning = undefined;
    });
    return state.bookHoardBackupRunning;
}

/** Backs up now, then checks every hour in case the app stays open for days. */
export function startBackups(): void {
    clearInterval(state.bookHoardBackupTimer);
    state.bookHoardBackupTimer = setInterval(() => void backUpIfDue(), HOUR_MS);
    state.bookHoardBackupTimer.unref();
    void backUpIfDue();
}

export interface BackupSummary {
    folder: string;
    count: number;
    latestAt: string | null;
    error: string | null;
}

export async function getBackupSummary(): Promise<BackupSummary> {
    const base = { folder: BACKUP_DIR, count: 0, latestAt: null };
    try {
        const names = await listBackups();
        const latest = names[0] ? await stat(path.join(BACKUP_DIR, names[0])) : null;
        return {
            ...base,
            count: names.length,
            latestAt: latest?.mtime.toISOString() ?? null,
            error: state.bookHoardBackupError ?? null,
        };
    } catch (error) {
        return { ...base, error: error instanceof Error ? error.message : String(error) };
    }
}
