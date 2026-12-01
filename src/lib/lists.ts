import "server-only";

import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db/client";
import { listItems, lists, OWNED_LIST_SLUG } from "@/db/schema";
import { isListOnHardcover } from "@/lib/list-membership";
import { loadListBooks, type LibraryRow } from "@/lib/library-rows";
import { sortRows } from "@/lib/library-sort";

export interface ListSummary {
    id: string;
    name: string;
    description: string | null;
    count: number;
    /** When a book last went on the list (full timestamp), or null for an empty list. */
    lastAddedAt: string | null;
    /** Up to four of the newest books, ones with covers first, for the card's cover fan. */
    newest: LibraryRow[];
}

function summarize(list: { id: string; name: string; description: string | null }): ListSummary {
    const newest = sortRows(loadListBooks(list.id), "added", "desc");
    return {
        ...list,
        count: newest.length,
        lastAddedAt: newest[0]?.addedStamp ?? null,
        // Covers make the fan; a book without one only shows if nothing else has a cover.
        newest: [...newest.filter((book) => book.coverUrl), ...newest.filter((book) => !book.coverUrl)].slice(0, 4),
    };
}

/** Every list (or every hidden one), the one you last added a book to first. Empty lists go last, by name. */
export function listSummaries({ hidden = false }: { hidden?: boolean } = {}): ListSummary[] {
    return db
        .select({ id: lists.id, name: lists.name, description: lists.description })
        .from(lists)
        .where(and(isNull(lists.deletedAt), hidden ? isNotNull(lists.hiddenAt) : isNull(lists.hiddenAt)))
        .all()
        .map(summarize)
        .sort((a, b) => {
            if (a.lastAddedAt === b.lastAddedAt) return a.name.localeCompare(b.name);
            if (a.lastAddedAt === null) return 1;
            if (b.lastAddedAt === null) return -1;
            return b.lastAddedAt.localeCompare(a.lastAddedAt);
        });
}

export function hiddenListCount(): number {
    return db
        .select({ id: lists.id })
        .from(lists)
        .where(and(isNull(lists.deletedAt), isNotNull(lists.hiddenAt)))
        .all().length;
}

export interface ListDetail {
    id: string;
    name: string;
    description: string | null;
    ranked: boolean;
    hidden: boolean;
    /** Hardcover's Owned list: can't be renamed or hidden. */
    isOwned: boolean;
    /** On Hardcover (or queued to go there), so edits get sent. */
    onHardcover: boolean;
}

/** One list, hidden or not, so a hidden list's page can still unhide it. */
export function findList(id: string): ListDetail | undefined {
    const list = db
        .select({
            id: lists.id,
            name: lists.name,
            description: lists.description,
            ranked: lists.ranked,
            hiddenAt: lists.hiddenAt,
            slug: lists.slug,
        })
        .from(lists)
        .where(and(eq(lists.id, id), isNull(lists.deletedAt)))
        .get();
    if (!list) return undefined;
    return {
        id: list.id,
        name: list.name,
        description: list.description,
        ranked: list.ranked,
        hidden: list.hiddenAt !== null,
        isOwned: list.slug === OWNED_LIST_SLUG,
        onHardcover: isListOnHardcover(db, list.id),
    };
}

export interface BulkListOption {
    id: string;
    name: string;
    memberIds: string[];
    /** False for lists that live here only, so changes to them never go to Hardcover. */
    onHardcover: boolean;
}

/**
 * Lists the Library's bulk toolbar can add to or remove from (every list but
 * Owned, which has its own buttons), with which of `bookIds` each one holds.
 */
export function bulkListOptions(bookIds: string[]): BulkListOption[] {
    const options = db
        .select({ id: lists.id, name: lists.name })
        .from(lists)
        .where(and(isNull(lists.deletedAt), isNull(lists.hiddenAt), or(isNull(lists.slug), ne(lists.slug, OWNED_LIST_SLUG))))
        .all()
        .sort((a, b) => a.name.localeCompare(b.name));
    const withRemote = options.map((list) => ({ ...list, onHardcover: isListOnHardcover(db, list.id) }));
    if (withRemote.length === 0 || bookIds.length === 0) return withRemote.map((list) => ({ ...list, memberIds: [] }));

    const members = new Map<string, string[]>();
    const rows = db
        .select({ listId: listItems.listId, bookId: listItems.bookId })
        .from(listItems)
        .where(and(isNull(listItems.deletedAt), inArray(listItems.bookId, bookIds)))
        .all();
    for (const row of rows) {
        members.set(row.listId, [...(members.get(row.listId) ?? []), row.bookId]);
    }
    return withRemote.map((list) => ({ ...list, memberIds: members.get(list.id) ?? [] }));
}
