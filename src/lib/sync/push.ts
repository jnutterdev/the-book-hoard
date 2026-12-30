import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import {
    appMeta,
    books,
    externalIds,
    libraryEntries,
    listItems,
    lists,
    syncConflicts,
    syncOutbox,
    syncSnapshots,
    type SyncedEntity,
} from "@/db/schema";
import { HardcoverError } from "@/lib/hardcover/client";
import { remoteReview, type HcList, type HcUserBook } from "@/lib/hardcover/library";
import { findUserBookId } from "@/lib/hardcover/lookup";
import { getMe } from "@/lib/hardcover/me";
import {
    deleteListBook,
    insertListBook,
    insertUserBook,
    updateList,
    updateUserBook,
    type ListChanges,
    type UserBookChanges,
} from "@/lib/hardcover/mutations";
import { log } from "@/lib/log";
import { enqueue, LONG_TEXT_FIELDS, unsentFor, type Tx } from "@/lib/outbox";
import { sameWriting } from "./writing";

/** Local field → Hardcover `user_books` field. */
export const REMOTE_FIELD = {
    status: "status_id",
    rating: "rating",
    review: "review_markdown",
    notes: "private_notes",
} as const satisfies Record<string, keyof UserBookChanges>;
export type PushableField = keyof typeof REMOTE_FIELD;

/** List fields that go to Hardcover. Local and remote names match. */
export const LIST_FIELDS = ["name", "description", "ranked"] as const satisfies readonly (keyof ListChanges)[];
export type ListField = (typeof LIST_FIELDS)[number];

export function isListField(field: string): field is ListField {
    return (LIST_FIELDS as readonly string[]).includes(field);
}

/** Puts local and remote list values in the same shape so they can be compared. */
export function normalizeListField(field: ListField, value: unknown): string | boolean | null {
    if (field === "ranked") return value === true || value === 1 || value === "true";
    if (value === null || value === undefined || value === "") return null;
    return String(value);
}

/** Hardcover's `owned` flag isn't writable; ownership goes up as Owned list entries instead. */
const LOCAL_ONLY_FIELDS = new Set<string>(["owned"]);
/** Errors that mean "stop pushing for now" rather than "this one change is bad". */
const STOP_KINDS = new Set<HardcoverError["kind"]>(["missing_token", "unauthorized", "rate_limited", "network"]);
const MAX_ATTEMPTS = 5;

const PUSH_ENABLED_KEY = "push_enabled";

export interface PushStats {
    pushed: number;
    failed: number;
    conflicts: number;
    awaitingApproval: number;
}

export function isPushEnabled(): boolean {
    return db.select({ id: appMeta.id }).from(appMeta).where(eq(appMeta.key, PUSH_ENABLED_KEY)).get() !== undefined;
}

export function enablePush(): void {
    if (isPushEnabled()) return;
    db.insert(appMeta).values({ key: PUSH_ENABLED_KEY, value: new Date().toISOString() }).run();
}

/** Hardcover ignores every way of emptying a review through its API. */
export const REVIEW_DELETE_MESSAGE =
    "Hardcover doesn't let apps delete a review. Delete it on Hardcover, then sync.";

type OutboxRow = typeof syncOutbox.$inferSelect;
type Outcome = "sent" | "waiting";

function externalIdOf(entityType: SyncedEntity, localId: string): number | null {
    const row = db
        .select({ externalId: externalIds.externalId })
        .from(externalIds)
        .where(
            and(
                eq(externalIds.source, "hardcover"),
                eq(externalIds.entityType, entityType),
                eq(externalIds.entityId, localId),
            ),
        )
        .get();
    return row ? Number(row.externalId) : null;
}

export function snapshotPayload<T>(entityType: SyncedEntity, localId: string): T | null {
    const row = db
        .select({ payload: syncSnapshots.remotePayload })
        .from(syncSnapshots)
        .where(
            and(
                eq(syncSnapshots.source, "hardcover"),
                eq(syncSnapshots.entityType, entityType),
                eq(syncSnapshots.entityId, localId),
            ),
        )
        .get();
    return row ? (row.payload as T) : null;
}

/**
 * Notes what was just sent in Hardcover's last known copy, so edits and
 * discards before the next pull start from it. The hash stays as it was, so
 * that pull still takes in Hardcover's own version.
 */
function rememberSent(entityType: SyncedEntity, localId: string, sent: object): void {
    const payload = snapshotPayload<object>(entityType, localId);
    if (!payload) return;
    db.update(syncSnapshots)
        .set({ remotePayload: { ...payload, ...sent } })
        .where(
            and(
                eq(syncSnapshots.source, "hardcover"),
                eq(syncSnapshots.entityType, entityType),
                eq(syncSnapshots.entityId, localId),
            ),
        )
        .run();
}

/** Puts local and remote values in the same shape so they can be compared. */
export function normalize(field: PushableField, value: unknown): string | number | null {
    if (value === null || value === undefined || value === "") return null;
    if (field === "status" || field === "rating") {
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }
    return String(value);
}

export function remoteValue(payload: HcUserBook, field: PushableField): unknown {
    if (field === "review") return remoteReview(payload);
    return (payload as unknown as Record<string, unknown>)[REMOTE_FIELD[field]];
}

/** Whether two normalized values mean the same, allowing for how Hardcover tidies reviews. */
function sameValue(field: PushableField, a: string | number | null, b: string | number | null): boolean {
    if (field === "review" && typeof a === "string" && typeof b === "string") return sameWriting(a, b);
    return a === b;
}

/** True when the row is about a book that lives in this app only. */
function isLocalOnly(row: OutboxRow): boolean {
    let bookId: string | undefined;
    if (row.entityType === "library_entry") {
        bookId = db.select({ bookId: libraryEntries.bookId }).from(libraryEntries).where(eq(libraryEntries.id, row.entityId)).get()?.bookId;
    } else if (row.entityType === "list_item") {
        bookId = db.select({ bookId: listItems.bookId }).from(listItems).where(eq(listItems.id, row.entityId)).get()?.bookId;
    }
    if (!bookId) return false;
    return db.select({ localOnly: books.localOnly }).from(books).where(eq(books.id, bookId)).get()?.localOnly ?? false;
}

function markSent(rowId: string): void {
    db.update(syncOutbox).set({ status: "sent", lastError: null }).where(eq(syncOutbox.id, rowId)).run();
}

/**
 * Closes an update row after its change went up. Sending takes a moment, so
 * anything edited meanwhile stays queued, measured against what was just sent.
 */
function finishUpdate(
    row: OutboxRow,
    settled: Record<string, unknown>,
    readLocal: (tx: Tx) => Record<string, unknown> | undefined,
    normalizeAny: (field: string, value: unknown) => unknown,
): void {
    db.transaction((tx) => {
        const current = tx.select().from(syncOutbox).where(eq(syncOutbox.id, row.id)).get();
        const local = readLocal(tx);
        const left = (current?.changedFields ?? []).filter((field) => {
            if (LOCAL_ONLY_FIELDS.has(field)) return false;
            if (!row.changedFields.includes(field)) return true;
            return field in settled && normalizeAny(field, local?.[field]) !== settled[field];
        });
        if (left.length === 0) {
            tx.update(syncOutbox).set({ status: "sent", lastError: null }).where(eq(syncOutbox.id, row.id)).run();
            return;
        }
        const bases = { ...current?.baseValues, ...settled };
        tx.update(syncOutbox)
            .set({
                attempts: 0,
                lastError: null,
                changedFields: left,
                baseValues: Object.fromEntries(left.filter((field) => field in bases).map((field) => [field, bases[field]])),
            })
            .where(eq(syncOutbox.id, row.id))
            .run();
    });
}

function openConflict(
    entityType: "library_entry" | "list",
    entityId: string,
    field: string,
    values: { local: unknown; remote: unknown; base: unknown },
): boolean {
    const existing = db
        .select({ id: syncConflicts.id })
        .from(syncConflicts)
        .where(
            and(
                eq(syncConflicts.entityType, entityType),
                eq(syncConflicts.entityId, entityId),
                eq(syncConflicts.field, field),
                isNull(syncConflicts.resolvedAt),
                isNull(syncConflicts.deletedAt),
            ),
        )
        .get();
    if (existing) {
        // Still undecided: keep it showing the latest values on both sides.
        db.update(syncConflicts)
            .set({ localValue: values.local ?? null, remoteValue: values.remote ?? null })
            .where(eq(syncConflicts.id, existing.id))
            .run();
        return false;
    }
    db.insert(syncConflicts)
        .values({
            entityType,
            entityId,
            field,
            localValue: values.local ?? null,
            remoteValue: values.remote ?? null,
            baseValue: values.base ?? null,
        })
        .run();
    return true;
}

async function pushEntryUpdate(row: OutboxRow, stats: PushStats): Promise<Outcome> {
    const entry = db.select().from(libraryEntries).where(eq(libraryEntries.id, row.entityId)).get();
    if (!entry || entry.deletedAt) {
        markSent(row.id);
        return "sent";
    }

    const fields = row.changedFields.filter(
        (field): field is PushableField => !LOCAL_ONLY_FIELDS.has(field) && field in REMOTE_FIELD,
    );
    if (fields.some((field) => LONG_TEXT_FIELDS.has(field)) && !row.approvedAt) return "waiting";
    if (fields.length === 0) {
        markSent(row.id);
        return "sent";
    }

    const userBookId = externalIdOf("library_entry", entry.id);
    const payload = snapshotPayload<HcUserBook>("library_entry", entry.id);
    if (userBookId === null || payload === null) {
        // The book itself is still on its way up. Its text goes after the pull that brings it back.
        if (fields.every((field) => LONG_TEXT_FIELDS.has(field))) return "waiting";
        throw new Error("This book isn't linked to Hardcover yet");
    }

    const changes: UserBookChanges = {};
    /** What each field that isn't in conflict will be on Hardcover once this is sent. */
    const settled: Record<string, unknown> = {};
    const local = entry as unknown as Record<string, unknown>;
    for (const field of fields) {
        const mine = normalize(field, local[field]);
        const theirs = normalize(field, remoteValue(payload, field));
        const hasBase = row.baseValues !== null && field in row.baseValues;
        const base = hasBase ? normalize(field, row.baseValues?.[field]) : undefined;

        if (mine === theirs) {
            settled[field] = mine;
            continue;
        }
        if (hasBase && sameValue(field, theirs, base ?? null)) {
            if (field === "review" && mine === null) throw new Error(REVIEW_DELETE_MESSAGE);
            // Hardcover ignores null for notes; empty text clears them.
            (changes as Record<string, unknown>)[REMOTE_FIELD[field]] = field === "notes" ? (mine ?? "") : mine;
            settled[field] = mine;
            continue;
        }
        if (sameValue(field, mine, theirs)) {
            // It already got there, like when a send worked but its answer was lost.
            settled[field] = mine;
            continue;
        }
        // Hardcover changed this field too (or we can't tell): let the person decide.
        if (openConflict("library_entry", entry.id, field, { local: mine, remote: theirs, base: base ?? null })) stats.conflicts++;
    }

    if (Object.keys(changes).length > 0) {
        await updateUserBook(userBookId, changes);
        rememberSent("library_entry", entry.id, changes);
        stats.pushed++;
    }
    finishUpdate(
        row,
        settled,
        (tx) => tx.select().from(libraryEntries).where(eq(libraryEntries.id, entry.id)).get(),
        (field, value) => normalize(field as PushableField, value),
    );
    return "sent";
}

/** A rename (or description or ranked change) on a list that's on Hardcover. */
async function pushListUpdate(row: OutboxRow, stats: PushStats): Promise<Outcome> {
    const list = db.select().from(lists).where(eq(lists.id, row.entityId)).get();
    const fields = row.changedFields.filter(isListField);
    if (!list || list.deletedAt || fields.length === 0) {
        markSent(row.id);
        return "sent";
    }

    const hcListId = externalIdOf("list", list.id);
    const payload = snapshotPayload<HcList>("list", list.id);
    if (hcListId === null || payload === null) throw new Error("This list isn't on Hardcover yet");

    const changes: Record<string, unknown> = {};
    const settled: Record<string, unknown> = {};
    const local = list as unknown as Record<string, unknown>;
    const remote = payload as unknown as Record<string, unknown>;
    for (const field of fields) {
        const mine = normalizeListField(field, local[field]);
        const theirs = normalizeListField(field, remote[field]);
        const hasBase = row.baseValues !== null && field in row.baseValues;
        const base = hasBase ? normalizeListField(field, row.baseValues?.[field]) : undefined;

        if (mine === theirs) {
            settled[field] = mine;
            continue;
        }
        if (hasBase && theirs === base) {
            changes[field] = mine;
            settled[field] = mine;
            continue;
        }
        if (openConflict("list", list.id, field, { local: mine, remote: theirs, base: base ?? null })) stats.conflicts++;
    }

    if (Object.keys(changes).length > 0) {
        await updateList(hcListId, changes as ListChanges);
        rememberSent("list", list.id, changes);
        stats.pushed++;
    }
    finishUpdate(
        row,
        settled,
        (tx) => tx.select().from(lists).where(eq(lists.id, list.id)).get(),
        (field, value) => normalizeListField(field as ListField, value),
    );
    return "sent";
}

/** Hands a duplicate entry's unsent review and notes to the entry that's staying. */
function moveUnsentText(tx: Tx, fromId: string, toId: string): void {
    const from = tx.select().from(libraryEntries).where(eq(libraryEntries.id, fromId)).get();
    const to = tx.select().from(libraryEntries).where(eq(libraryEntries.id, toId)).get();
    if (!from || !to) return;
    const alreadyUnsent = unsentFor(tx, "library_entry", toId);
    for (const row of unsentFor(tx, "library_entry", fromId)) {
        const field = (["review", "notes"] as const).find((name) => row.changedFields.includes(name));
        if (!field) continue;
        const other = alreadyUnsent.find((unsent) => unsent.changedFields.includes(field));
        if (other) {
            // Both copies have new writing: keep all of it, to be looked over before it's sent.
            const text = [to[field], from[field]].filter(Boolean).join("\n\n");
            tx.update(libraryEntries).set({ [field]: text || null }).where(eq(libraryEntries.id, toId)).run();
            tx.update(syncOutbox).set({ approvedAt: null }).where(eq(syncOutbox.id, other.id)).run();
            tx.update(syncOutbox).set({ deletedAt: new Date().toISOString() }).where(eq(syncOutbox.id, row.id)).run();
        } else {
            tx.update(libraryEntries).set({ [field]: from[field] }).where(eq(libraryEntries.id, toId)).run();
            tx.update(syncOutbox).set({ entityId: toId }).where(eq(syncOutbox.id, row.id)).run();
        }
    }
}

/** A book added here (by an import, say) goes into the Hardcover library. */
async function pushEntryCreate(row: OutboxRow, stats: PushStats, userId: () => Promise<number>): Promise<Outcome> {
    const entry = db.select().from(libraryEntries).where(eq(libraryEntries.id, row.entityId)).get();
    if (!entry || entry.deletedAt || externalIdOf("library_entry", row.entityId) !== null) {
        markSent(row.id);
        return "sent";
    }
    const hcBookId = externalIdOf("book", entry.bookId);
    if (hcBookId === null) throw new Error("This book isn't linked to Hardcover yet");

    // Already on Hardcover (added there since the import)? Link it; the next pull brings it in.
    let remoteId = await findUserBookId(await userId(), hcBookId);
    if (remoteId === null) {
        remoteId = await insertUserBook({
            book_id: hcBookId,
            edition_id: entry.editionId ? externalIdOf("edition", entry.editionId) : null,
            status_id: entry.status,
            rating: entry.rating,
        });
        stats.pushed++;
    }

    const linkedElsewhere = db
        .select({ entityId: externalIds.entityId })
        .from(externalIds)
        .where(
            and(
                eq(externalIds.source, "hardcover"),
                eq(externalIds.entityType, "library_entry"),
                eq(externalIds.externalId, String(remoteId)),
            ),
        )
        .get();

    db.transaction((tx) => {
        if (linkedElsewhere) {
            // A pull already brought Hardcover's copy in, so this one is a duplicate.
            moveUnsentText(tx, entry.id, linkedElsewhere.entityId);
            tx.update(libraryEntries)
                .set({ deletedAt: new Date().toISOString() })
                .where(eq(libraryEntries.id, entry.id))
                .run();
        } else {
            tx.insert(externalIds)
                .values({
                    source: "hardcover",
                    entityType: "library_entry",
                    entityId: entry.id,
                    externalId: String(remoteId),
                })
                .run();
        }
        tx.update(syncOutbox).set({ status: "sent", lastError: null }).where(eq(syncOutbox.id, row.id)).run();

        // Status or rating edited while the book was being added: send that next.
        const current = tx.select().from(libraryEntries).where(eq(libraryEntries.id, entry.id)).get();
        if (!linkedElsewhere && current) {
            const edited = (["status", "rating"] as const).filter((field) => current[field] !== entry[field]);
            const sent = { status: entry.status, rating: entry.rating };
            if (edited.length > 0) enqueue(tx, "library_entry", entry.id, "update", edited, sent);
        }
    });
    return "sent";
}

async function pushListItem(row: OutboxRow, stats: PushStats): Promise<Outcome> {
    const item = db.select().from(listItems).where(eq(listItems.id, row.entityId)).get();
    const linkedId = externalIdOf("list_item", row.entityId);

    if (row.op === "delete") {
        if (linkedId === null) {
            markSent(row.id); // never reached Hardcover
            return "sent";
        }
        const listPayload = item ? snapshotPayload<HcList>("list", item.listId) : null;
        const stillThere = listPayload?.list_books.some((listBook) => listBook.id === linkedId) ?? true;
        if (stillThere) {
            await deleteListBook(linkedId);
            stats.pushed++;
        }
        markSent(row.id);
        return "sent";
    }

    // create
    if (!item || item.deletedAt || linkedId !== null) {
        markSent(row.id);
        return "sent";
    }
    const hcListId = externalIdOf("list", item.listId);
    const hcBookId = externalIdOf("book", item.bookId);
    if (hcListId === null || hcBookId === null) throw new Error("This list or book isn't linked to Hardcover yet");

    const listPayload = snapshotPayload<HcList>("list", item.listId);
    const alreadyThere = listPayload?.list_books.find((listBook) => listBook.book.id === hcBookId);
    let remoteId: number;
    if (alreadyThere) {
        remoteId = alreadyThere.id;
    } else {
        // Hardcover's Owned list tracks editions, so send the edition when we know it.
        const entry = db
            .select({ editionId: libraryEntries.editionId })
            .from(libraryEntries)
            .where(and(eq(libraryEntries.bookId, item.bookId), isNull(libraryEntries.deletedAt)))
            .get();
        const editionId = item.editionId ?? entry?.editionId ?? null;
        const hcEditionId = editionId ? externalIdOf("edition", editionId) : null;
        remoteId = await insertListBook({ listId: hcListId, bookId: hcBookId, editionId: hcEditionId });
        stats.pushed++;
    }

    db.transaction((tx) => {
        tx.insert(externalIds)
            .values({ source: "hardcover", entityType: "list_item", entityId: item.id, externalId: String(remoteId) })
            .run();
        tx.update(syncOutbox).set({ status: "sent", lastError: null }).where(eq(syncOutbox.id, row.id)).run();
    });
    return "sent";
}

/**
 * Sends pending outbox rows to Hardcover, oldest first. Call it right after a
 * pull, so snapshots reflect Hardcover's current state. Throws a HardcoverError
 * when pushing should stop for now (bad key, rate limit, network).
 */
export async function pushOutbox(): Promise<PushStats> {
    const stats: PushStats = { pushed: 0, failed: 0, conflicts: 0, awaitingApproval: 0 };
    const isPending = and(eq(syncOutbox.status, "pending"), isNull(syncOutbox.deletedAt));
    const queued = db
        .select({ id: syncOutbox.id })
        .from(syncOutbox)
        .where(isPending)
        .orderBy(asc(syncOutbox.createdAt))
        .all();

    let meId: number | null = null;
    const userId = async (): Promise<number> => {
        meId ??= (await getMe()).id;
        return meId;
    };

    for (const { id } of queued) {
        // Read each row when its turn comes: it may have been edited, moved, or discarded since the sync began.
        const row = db.select().from(syncOutbox).where(and(eq(syncOutbox.id, id), isPending)).get();
        if (!row) continue;
        if (isLocalOnly(row)) {
            markSent(row.id); // kept here only: Hardcover never gets it
            continue;
        }
        try {
            let outcome: Outcome;
            if (row.entityType === "library_entry" && row.op === "update") outcome = await pushEntryUpdate(row, stats);
            else if (row.entityType === "library_entry" && row.op === "create") {
                outcome = await pushEntryCreate(row, stats, userId);
            }
            else if (row.entityType === "list_item") outcome = await pushListItem(row, stats);
            else if (row.entityType === "list" && row.op === "update") outcome = await pushListUpdate(row, stats);
            else throw new Error(`Pushing ${row.op} for ${row.entityType} isn't supported yet`);
            if (outcome === "waiting") stats.awaitingApproval++;
        } catch (error) {
            if (error instanceof HardcoverError && STOP_KINDS.has(error.kind)) throw error;
            const attempts = row.attempts + 1;
            const message = error instanceof Error ? error.message : String(error);
            db.update(syncOutbox)
                .set({ attempts, lastError: message, status: attempts >= MAX_ATTEMPTS ? "failed" : "pending" })
                .where(eq(syncOutbox.id, row.id))
                .run();
            stats.failed++;
            void log.error("Couldn't push a change to Hardcover", { outboxId: row.id, attempts }, error);
        }
    }
    return stats;
}
