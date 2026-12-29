import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import {
    books,
    libraryEntries,
    listItems,
    lists,
    syncConflicts,
    syncOutbox,
    type ConflictResolution,
    type ReadingStatus,
} from "@/db/schema";
import type { HcList, HcUserBook } from "@/lib/hardcover/library";
import { enqueue, LONG_TEXT_FIELDS } from "@/lib/outbox";
import { STATUS_INFO } from "@/lib/reading-status";
import {
    isListField,
    isPushEnabled,
    normalize,
    normalizeListField,
    REMOTE_FIELD,
    remoteValue,
    snapshotPayload,
    type PushableField,
} from "./push";

export interface QueueItem {
    id: string;
    /** The book's or list's page. */
    href: string | null;
    title: string;
    change: string;
    /** A review or note in full, to read before it's sent. */
    text: string | null;
    attempts: number;
    lastError: string | null;
}

export interface ConflictItem {
    id: string;
    href: string | null;
    title: string;
    field: string;
    mine: string;
    theirs: string;
    /** Writing that needs room to compare, rather than one line. */
    long: boolean;
}

export interface SyncQueue {
    pushEnabled: boolean;
    waiting: QueueItem[];
    needsApproval: QueueItem[];
    failed: QueueItem[];
    conflicts: ConflictItem[];
}

const FIELD_LABEL: Record<string, string> = {
    status: "Status",
    rating: "Rating",
    review: "Review",
    notes: "Private notes",
    owned: "I own a copy",
    name: "List name",
    description: "List description",
    ranked: "Ranked",
};

const TEXT_PREVIEW_CHARS = 80;
const LONG_CONFLICT_FIELDS = new Set<string>([...LONG_TEXT_FIELDS, "description"]);

function isPushable(field: string): field is PushableField {
    return field in REMOTE_FIELD;
}

/** A field's value as a person would say it. */
export function describeValue(field: string, value: unknown): string {
    if (value === null || value === undefined || value === "") {
        return field === "rating" ? "No rating" : "Empty";
    }
    if (field === "status") return STATUS_INFO[Number(value) as ReadingStatus]?.label ?? `Status ${String(value)}`;
    if (field === "rating") return `${Number(value)} ★`;
    if (field === "owned" || field === "ranked") return value ? "Yes" : "No";
    const text = String(value);
    return text.length > TEXT_PREVIEW_CHARS ? `${text.slice(0, TEXT_PREVIEW_CHARS)}…` : text;
}

/** Both sides of a conflict, with long writing in full so it can be compared. */
function describeConflict(field: string, localValue: unknown, remoteValue: unknown): Pick<ConflictItem, "mine" | "theirs" | "long"> {
    const long = LONG_CONFLICT_FIELDS.has(field);
    const describe = (value: unknown) => (long && value ? String(value) : describeValue(field, value));
    return { mine: describe(localValue), theirs: describe(remoteValue), long };
}

type OutboxRow = typeof syncOutbox.$inferSelect;
type EntryRow = typeof libraryEntries.$inferSelect;

function describeEntryChange(row: OutboxRow, entry: EntryRow | undefined): string {
    const local = (entry ?? {}) as Record<string, unknown>;
    const parts = row.changedFields.map((field) => {
        const label = FIELD_LABEL[field] ?? field;
        return `${label} → ${describeValue(field, local[field])}`;
    });
    return parts.join(", ") || "No changes";
}

export function getSyncQueue(): SyncQueue {
    const rows = db
        .select()
        .from(syncOutbox)
        .where(and(inArray(syncOutbox.status, ["pending", "failed"]), isNull(syncOutbox.deletedAt)))
        .orderBy(asc(syncOutbox.createdAt))
        .all();

    const entryIds = rows.filter((row) => row.entityType === "library_entry").map((row) => row.entityId);
    const itemIds = rows.filter((row) => row.entityType === "list_item").map((row) => row.entityId);
    const entries = new Map(
        (entryIds.length ? db.select().from(libraryEntries).where(inArray(libraryEntries.id, entryIds)).all() : []).map(
            (entry) => [entry.id, entry],
        ),
    );
    const items = new Map(
        (itemIds.length ? db.select().from(listItems).where(inArray(listItems.id, itemIds)).all() : []).map((item) => [
            item.id,
            item,
        ]),
    );

    const conflictRows = db
        .select()
        .from(syncConflicts)
        .where(and(isNull(syncConflicts.resolvedAt), isNull(syncConflicts.deletedAt)))
        .orderBy(asc(syncConflicts.createdAt))
        .all();
    const entryConflictIds = conflictRows
        .filter((conflict) => conflict.entityType === "library_entry")
        .map((conflict) => conflict.entityId);
    const conflictEntries = entryConflictIds.length
        ? db.select().from(libraryEntries).where(inArray(libraryEntries.id, entryConflictIds)).all()
        : [];
    for (const entry of conflictEntries) entries.set(entry.id, entry);

    const bookIds = new Set<string>();
    for (const entry of entries.values()) bookIds.add(entry.bookId);
    for (const item of items.values()) bookIds.add(item.bookId);
    const titles = new Map(
        (bookIds.size ? db.select({ id: books.id, title: books.title }).from(books).where(inArray(books.id, [...bookIds])).all() : []).map(
            (book) => [book.id, book.title],
        ),
    );
    const listRows = new Map(db.select().from(lists).all().map((list) => [list.id, list]));
    const listNames = new Map([...listRows.values()].map((list) => [list.id, list.name]));

    const queue: SyncQueue = { pushEnabled: isPushEnabled(), waiting: [], needsApproval: [], failed: [], conflicts: [] };

    for (const row of rows) {
        // Local-only changes (like the owned flag) have nothing to send; the push just clears them.
        const localOnly =
            row.entityType === "library_entry" && row.changedFields.every((field) => !isPushable(field));
        if (localOnly && row.status === "pending") continue;

        let bookId: string | null = null;
        let listId: string | null = null;
        let change: string;
        let text: string | null = null;
        if (row.entityType === "library_entry") {
            const entry = entries.get(row.entityId);
            bookId = entry?.bookId ?? null;
            const longField = (["review", "notes"] as const).find((field) => row.changedFields.includes(field));
            if (longField) {
                text = entry?.[longField] || null;
                change = text ? FIELD_LABEL[longField] : `Clear ${FIELD_LABEL[longField].toLowerCase()}`;
            } else change = describeEntryChange(row, entry);
        } else if (row.entityType === "list_item") {
            const item = items.get(row.entityId);
            bookId = item?.bookId ?? null;
            const listName = item ? (listNames.get(item.listId) ?? "a list") : "a list";
            change = row.op === "delete" ? `Remove from ${listName}` : `Add to ${listName}`;
        } else if (row.entityType === "list" && row.op === "update") {
            listId = row.entityId;
            const list = listRows.get(row.entityId);
            change = row.changedFields
                .map((field) => `${FIELD_LABEL[field] ?? field} → ${describeValue(field, list ? (list as Record<string, unknown>)[field] : null)}`)
                .join(", ");
        } else {
            change = `${row.op} ${row.entityType}`;
        }

        const queueItem: QueueItem = {
            id: row.id,
            href: bookId ? `/books/${bookId}` : listId ? `/lists/${listId}` : null,
            title: bookId
                ? (titles.get(bookId) ?? "Unknown book")
                : listId
                  ? (listNames.get(listId) ?? "Unknown list")
                  : "Unknown book",
            change,
            text,
            attempts: row.attempts,
            lastError: row.lastError,
        };
        if (row.status === "failed") queue.failed.push(queueItem);
        else if (row.changedFields.some((field) => LONG_TEXT_FIELDS.has(field)) && !row.approvedAt) {
            queue.needsApproval.push(queueItem);
        } else queue.waiting.push(queueItem);
    }

    for (const conflict of conflictRows) {
        if (conflict.entityType === "list") {
            queue.conflicts.push({
                id: conflict.id,
                href: `/lists/${conflict.entityId}`,
                title: listNames.get(conflict.entityId) ?? "Unknown list",
                field: FIELD_LABEL[conflict.field] ?? conflict.field,
                ...describeConflict(conflict.field, conflict.localValue, conflict.remoteValue),
            });
            continue;
        }
        const entry = entries.get(conflict.entityId);
        const bookId = entry?.bookId ?? null;
        queue.conflicts.push({
            id: conflict.id,
            href: bookId ? `/books/${bookId}` : null,
            title: bookId ? (titles.get(bookId) ?? "Unknown book") : "Unknown book",
            field: FIELD_LABEL[conflict.field] ?? conflict.field,
            ...describeConflict(conflict.field, conflict.localValue, conflict.remoteValue),
        });
    }

    return queue;
}

export function approveOutboxRow(id: string): void {
    db.update(syncOutbox)
        .set({ approvedAt: new Date().toISOString() })
        .where(and(eq(syncOutbox.id, id), isNull(syncOutbox.deletedAt)))
        .run();
}

export function retryOutboxRow(id: string): void {
    db.update(syncOutbox)
        .set({ status: "pending", attempts: 0, lastError: null })
        .where(and(eq(syncOutbox.id, id), eq(syncOutbox.status, "failed")))
        .run();
}

/** A local column's value from Hardcover's last known copy of the field. */
function localFromRemote(field: PushableField, value: unknown): unknown {
    const normalized = normalize(field, value);
    if (field === "status") return normalized ?? undefined; // status can't be empty locally
    return normalized;
}

/** A local list column's value from Hardcover's copy. Name can't be empty locally. */
function listFieldFromRemote(field: "name" | "description" | "ranked", value: unknown): unknown {
    const normalized = normalizeListField(field, value);
    return field === "name" && normalized === null ? undefined : normalized;
}

/**
 * Drops an unsent change and puts the record back the way Hardcover has it,
 * so the app and Hardcover agree again.
 */
export function discardOutboxRow(id: string): void {
    db.transaction((tx) => {
        const row = tx.select().from(syncOutbox).where(eq(syncOutbox.id, id)).get();
        if (!row || row.deletedAt || row.status === "sent") return;

        if (row.entityType === "library_entry") {
            const payload = snapshotPayload<HcUserBook>("library_entry", row.entityId);
            const values: Record<string, unknown> = {};
            for (const field of row.changedFields) {
                if (!isPushable(field)) continue;
                // Not on Hardcover yet: go back to what it was before the edit.
                const before = payload ? remoteValue(payload, field) : row.baseValues?.[field];
                const value = before === undefined ? undefined : localFromRemote(field, before);
                if (value !== undefined) values[field] = value;
            }
            if (Object.keys(values).length > 0) {
                tx.update(libraryEntries).set(values).where(eq(libraryEntries.id, row.entityId)).run();
            }
        }
        if (row.entityType === "list" && row.op === "update") {
            const payload = snapshotPayload<HcList>("list", row.entityId);
            if (payload) {
                const remote = payload as unknown as Record<string, unknown>;
                const values: Record<string, unknown> = {};
                for (const field of row.changedFields) {
                    if (!isListField(field)) continue;
                    const value = listFieldFromRemote(field, remote[field]);
                    if (value !== undefined) values[field] = value;
                }
                if (Object.keys(values).length > 0) tx.update(lists).set(values).where(eq(lists.id, row.entityId)).run();
            }
        }
        if (row.entityType === "list_item") {
            const deletedAt = row.op === "create" ? new Date().toISOString() : null;
            tx.update(listItems).set({ deletedAt }).where(eq(listItems.id, row.entityId)).run();
        }

        tx.update(syncOutbox).set({ deletedAt: new Date().toISOString() }).where(eq(syncOutbox.id, id)).run();
    });
}

export function resolveConflictRow(id: string, resolution: ConflictResolution): void {
    db.transaction((tx) => {
        const conflict = tx.select().from(syncConflicts).where(eq(syncConflicts.id, id)).get();
        if (!conflict || conflict.resolvedAt || conflict.deletedAt) return;
        const field = conflict.field;
        if (conflict.entityType === "list" && isListField(field)) {
            if (resolution === "local") {
                enqueue(tx, "list", conflict.entityId, "update", [field], { [field]: conflict.remoteValue }, { rebase: true });
            } else {
                const value = listFieldFromRemote(field, conflict.remoteValue);
                if (value !== undefined) tx.update(lists).set({ [field]: value }).where(eq(lists.id, conflict.entityId)).run();
            }
            tx.update(syncConflicts)
                .set({ resolvedAt: new Date().toISOString(), resolution })
                .where(eq(syncConflicts.id, id))
                .run();
            return;
        }
        if (conflict.entityType !== "library_entry" || !isPushable(field)) return;

        if (resolution === "local") {
            // Send ours on the next sync, treating Hardcover's current value as the base.
            // Picking a review counts as approving it, unless it's been edited since the conflict showed it.
            const current = tx.select().from(libraryEntries).where(eq(libraryEntries.id, conflict.entityId)).get();
            const approved = normalize(field, current?.[field]) === normalize(field, conflict.localValue);
            const base = { [field]: conflict.remoteValue };
            enqueue(tx, "library_entry", conflict.entityId, "update", [field], base, { rebase: true, approved });
        } else {
            const value = localFromRemote(field, conflict.remoteValue);
            if (value !== undefined) {
                tx.update(libraryEntries)
                    .set({ [field]: value })
                    .where(eq(libraryEntries.id, conflict.entityId))
                    .run();
            }
        }

        tx.update(syncConflicts)
            .set({ resolvedAt: new Date().toISOString(), resolution })
            .where(eq(syncConflicts.id, id))
            .run();
    });
}
