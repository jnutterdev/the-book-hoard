import { and, eq, isNull } from "drizzle-orm";
import { vi } from "vitest";
import { db } from "@/db/client";
import { books, externalIds, libraryEntries, listItems, lists, syncConflicts, syncOutbox, type SyncedEntity } from "@/db/schema";
import { enqueue } from "@/lib/outbox";
import { runPull, type SyncOutcome } from "@/lib/sync/pull";

/** Runs a sync a minute after the last one, skipping through any retry waits. */
export async function sync(options: { confirmDeletions?: boolean } = {}): Promise<SyncOutcome> {
    vi.setSystemTime(Date.now() + 60_000);
    let done = false;
    const running = runPull({ trigger: "manual", ...options }).finally(() => {
        done = true;
    });
    while (!done) await vi.advanceTimersByTimeAsync(100);
    return running;
}

/** Runs a sync and fails the test if it didn't finish cleanly. */
export async function syncOk(): Promise<Extract<SyncOutcome, { status: "ok" }>> {
    const outcome = await sync();
    if (outcome.status !== "ok") throw new Error(`Sync didn't succeed: ${JSON.stringify(outcome)}`);
    return outcome;
}

export function localId(entityType: SyncedEntity, hardcoverId: number): string {
    const row = db
        .select({ id: externalIds.entityId })
        .from(externalIds)
        .where(and(eq(externalIds.entityType, entityType), eq(externalIds.externalId, String(hardcoverId))))
        .get();
    if (!row) throw new Error(`No local ${entityType} for Hardcover id ${hardcoverId}`);
    return row.id;
}

export function entry(hardcoverId: number): typeof libraryEntries.$inferSelect {
    const row = db.select().from(libraryEntries).where(eq(libraryEntries.id, localId("library_entry", hardcoverId))).get();
    if (!row) throw new Error(`No library entry for Hardcover id ${hardcoverId}`);
    return row;
}

/** Hardcover book ids showing on a list here. */
export function listBookIds(hardcoverListId: number): number[] {
    return db
        .select({ id: externalIds.externalId })
        .from(listItems)
        .innerJoin(externalIds, and(eq(externalIds.entityId, listItems.bookId), eq(externalIds.entityType, "book")))
        .where(and(eq(listItems.listId, localId("list", hardcoverListId)), isNull(listItems.deletedAt)))
        .orderBy(listItems.position)
        .all()
        .map((row) => Number(row.id));
}

export function outbox(status: "pending" | "sent" | "failed" = "pending"): (typeof syncOutbox.$inferSelect)[] {
    return db.select().from(syncOutbox).where(and(eq(syncOutbox.status, status), isNull(syncOutbox.deletedAt))).all();
}

export function openConflicts(): (typeof syncConflicts.$inferSelect)[] {
    return db.select().from(syncConflicts).where(isNull(syncConflicts.resolvedAt)).all();
}

/** A book that Hardcover doesn't have, with a library entry. */
export function addLocalOnlyBook(): { bookId: string; entryId: string } {
    const bookId = crypto.randomUUID();
    const entryId = crypto.randomUUID();
    db.insert(books).values({ id: bookId, title: "Here only", localOnly: true }).run();
    db.insert(libraryEntries).values({ id: entryId, bookId, status: 1 }).run();
    return { bookId, entryId };
}

export function listRow(hardcoverListId: number): typeof lists.$inferSelect {
    const row = db.select().from(lists).where(eq(lists.id, localId("list", hardcoverListId))).get();
    if (!row) throw new Error(`No list for Hardcover id ${hardcoverListId}`);
    return row;
}

/** Writes a review or notes the way the book page will: change and outbox row together. */
export function writeText(entryId: string, field: "review" | "notes", text: string | null): void {
    db.transaction((tx) => {
        const before = tx.select().from(libraryEntries).where(eq(libraryEntries.id, entryId)).get();
        if (!before) throw new Error(`No library entry ${entryId}`);
        tx.update(libraryEntries).set({ [field]: text }).where(eq(libraryEntries.id, entryId)).run();
        enqueue(tx, "library_entry", entryId, "update", [field], { [field]: before[field] });
    });
}

/** A book Hardcover knows, added to the library here and not sent yet, like an import does. */
export function addUnsentBook(hardcoverBookId: number): string {
    const bookId = crypto.randomUUID();
    const entryId = crypto.randomUUID();
    db.transaction((tx) => {
        tx.insert(books).values({ id: bookId, title: "New here" }).run();
        tx.insert(externalIds)
            .values({ source: "hardcover", entityType: "book", entityId: bookId, externalId: String(hardcoverBookId) })
            .run();
        tx.insert(libraryEntries).values({ id: entryId, bookId, status: 1 }).run();
        enqueue(tx, "library_entry", entryId, "create");
    });
    return entryId;
}
