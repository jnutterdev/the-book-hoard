"use server";

import { refresh } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { books, libraryEntries, listItems, lists, OWNED_LIST_SLUG, READING_STATUS, type ReadingStatus } from "@/db/schema";
import { ownedListId, setListMembership, setOwnership } from "@/lib/list-membership";
import { enqueue, type Tx } from "@/lib/outbox";

export type EditResult = { ok: true } | { ok: false; error: string };

const VALID_STATUSES = new Set<number>(Object.values(READING_STATUS));

function fail(error: string): EditResult {
    return { ok: false, error };
}

function activeEntry(entryId: string) {
    return db
        .select({ id: libraryEntries.id })
        .from(libraryEntries)
        .where(and(eq(libraryEntries.id, entryId), isNull(libraryEntries.deletedAt)))
        .get();
}

/** Saves one field. Books kept here only have nothing to send, so they skip the outbox. */
function updateEntry(entryId: string, values: Partial<typeof libraryEntries.$inferInsert>, field: string): EditResult {
    if (!activeEntry(entryId)) return fail("That book isn't in your library anymore.");
    db.transaction((tx) => {
        const before = tx.select().from(libraryEntries).where(eq(libraryEntries.id, entryId)).get();
        const book = before && tx.select({ localOnly: books.localOnly }).from(books).where(eq(books.id, before.bookId)).get();
        const base = before ? { [field]: (before as Record<string, unknown>)[field] } : {};
        tx.update(libraryEntries).set(values).where(eq(libraryEntries.id, entryId)).run();
        if (!book?.localOnly) enqueue(tx, "library_entry", entryId, "update", [field], base);
    });
    refresh();
    return { ok: true };
}

export async function setStatus(entryId: string, status: number): Promise<EditResult> {
    if (!VALID_STATUSES.has(status)) return fail("Unknown reading status.");
    return updateEntry(entryId, { status: status as ReadingStatus }, "status");
}

/** `null` clears the rating. Hardcover ratings are 0.5 to 5 in half steps. */
export async function setRating(entryId: string, rating: number | null): Promise<EditResult> {
    if (rating !== null && !(rating >= 0.5 && rating <= 5 && Number.isInteger(rating * 2))) {
        return fail("Ratings go from half a star to 5 stars.");
    }
    return updateEntry(entryId, { rating }, "rating");
}

/** Local only: never touches the outbox or Hardcover. */
export async function setHidden(entryId: string, hidden: boolean): Promise<EditResult> {
    if (!activeEntry(entryId)) return fail("That book isn't in your library anymore.");
    db.update(libraryEntries)
        .set({ hiddenAt: hidden ? new Date().toISOString() : null })
        .where(eq(libraryEntries.id, entryId))
        .run();
    refresh();
    return { ok: true };
}

export async function setOwned(entryId: string, owned: boolean): Promise<EditResult> {
    const entry = db
        .select({ id: libraryEntries.id, bookId: libraryEntries.bookId })
        .from(libraryEntries)
        .where(and(eq(libraryEntries.id, entryId), isNull(libraryEntries.deletedAt)))
        .get();
    if (!entry) return fail("That book isn't in your library anymore.");
    db.transaction((tx) => setOwnership(tx, entry.id, entry.bookId, owned === true));
    refresh();
    return { ok: true };
}

export async function setOnList(bookId: string, listId: string, onList: boolean): Promise<EditResult> {
    const list = db
        .select({ id: lists.id })
        .from(lists)
        .where(and(eq(lists.id, listId), isNull(lists.deletedAt)))
        .get();
    if (!list) return fail("That list doesn't exist anymore.");
    db.transaction((tx) => setListMembership(tx, bookId, listId, onList === true));
    refresh();
    return { ok: true };
}

export type BulkResult = { ok: true; changed: number } | { ok: false; error: string };

/** More than the Library shows at once today, with room to grow. */
const MAX_BULK = 5000;

function cleanIds(ids: unknown): string[] | null {
    if (!Array.isArray(ids) || ids.length > MAX_BULK) return null;
    if (!ids.every((id): id is string => typeof id === "string" && id.length > 0)) return null;
    return [...new Set(ids)];
}

/** Of `bookIds`, the books that still exist. */
function existingBooks(tx: Tx, bookIds: string[]): string[] {
    return tx
        .select({ id: books.id })
        .from(books)
        .where(and(inArray(books.id, bookIds), isNull(books.deletedAt)))
        .all()
        .map((row) => row.id);
}

/** Of `bookIds`, the books currently on `listId`. */
function booksOnList(tx: Tx, listId: string, bookIds: string[]): Set<string> {
    const rows = tx
        .select({ bookId: listItems.bookId })
        .from(listItems)
        .where(and(eq(listItems.listId, listId), inArray(listItems.bookId, bookIds), isNull(listItems.deletedAt)))
        .all();
    return new Set(rows.map((row) => row.bookId));
}

/**
 * "I own a copy" for many books at once, in one transaction. Books already in
 * the wanted state are skipped, so nothing extra lands in the outbox.
 */
export async function bulkSetOwned(bookIds: string[], owned: boolean): Promise<BulkResult> {
    const ids = cleanIds(bookIds);
    if (!ids) return { ok: false, error: "That selection didn't make sense. Try selecting the books again." };
    if (ids.length === 0) return { ok: true, changed: 0 };
    const want = owned === true;

    const changed = db.transaction((tx) => {
        const found = existingBooks(tx, ids);
        if (found.length === 0) return 0;
        const listId = ownedListId(tx);
        const onOwnedList = listId ? booksOnList(tx, listId, found) : null;
        const entries = new Map(
            tx
                .select({ id: libraryEntries.id, bookId: libraryEntries.bookId, owned: libraryEntries.owned })
                .from(libraryEntries)
                .where(and(inArray(libraryEntries.bookId, found), isNull(libraryEntries.deletedAt)))
                .all()
                .map((entry) => [entry.bookId, entry]),
        );

        let count = 0;
        for (const bookId of found) {
            const entry = entries.get(bookId);
            // Once the Owned list has synced it's the source of truth, same as the single toggle.
            const isOwned = onOwnedList ? onOwnedList.has(bookId) : (entry?.owned ?? false);
            if (isOwned === want) continue;
            if (entry) {
                setOwnership(tx, entry.id, bookId, want);
            } else if (listId) {
                // Owned books with no reading status only exist as Owned list entries.
                setListMembership(tx, bookId, listId, want);
            } else {
                continue;
            }
            count++;
        }
        return count;
    });

    refresh();
    return { ok: true, changed };
}

/** Adds many books to a list, or removes them, in one transaction. Not for the Owned list. */
export async function bulkSetOnList(bookIds: string[], listId: string, onList: boolean): Promise<BulkResult> {
    const ids = cleanIds(bookIds);
    if (!ids) return { ok: false, error: "That selection didn't make sense. Try selecting the books again." };
    const list = db
        .select({ id: lists.id, slug: lists.slug })
        .from(lists)
        .where(and(eq(lists.id, listId), isNull(lists.deletedAt)))
        .get();
    if (!list) return { ok: false, error: "That list doesn't exist anymore." };
    // Owned also flips each book's owned flag, so it goes through bulkSetOwned.
    if (list.slug === OWNED_LIST_SLUG) return { ok: false, error: "Use Mark owned for the Owned list." };
    if (ids.length === 0) return { ok: true, changed: 0 };
    const want = onList === true;

    const changed = db.transaction((tx) => {
        const found = existingBooks(tx, ids);
        if (found.length === 0) return 0;
        const already = booksOnList(tx, list.id, found);
        let count = 0;
        for (const bookId of found) {
            if (already.has(bookId) === want) continue;
            setListMembership(tx, bookId, list.id, want);
            count++;
        }
        return count;
    });

    refresh();
    return { ok: true, changed };
}
