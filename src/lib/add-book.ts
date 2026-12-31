import "server-only";

import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db/client";
import {
    books,
    editions,
    externalIds,
    libraryEntries,
    listItems,
    type BookDetails,
    type ImportCandidate,
    type ReadingStatus,
} from "@/db/schema";
import { localDate } from "@/lib/dates";
import { fetchBooks, fetchEditions, findEditions, searchBooks } from "@/lib/hardcover/lookup";
import { readSearchTerm } from "@/lib/import/isbn";
import { candidateFromEdition, sameTitle } from "@/lib/import/match";
import { normalizeText } from "@/lib/import/normalize";
import { ownedListId, setListMembership } from "@/lib/list-membership";
import { insertLocalBook, nameKey } from "@/lib/local-books";
import { findByIsbn, searchByTitle } from "@/lib/openlibrary/client";
import { enqueue, type Tx } from "@/lib/outbox";
import { findLinked, upsertBook, upsertEdition } from "@/lib/sync/apply";

const SEARCH_RESULTS = 8;
const BAD_ISBN = "That ISBN has a typo in it. Check the digits and try again.";

export interface KnownBook {
    bookId: string;
    title: string;
    authors: string[];
}

export interface FoundBook extends ImportCandidate {
    /** This book's page here, when it's already in the library. */
    libraryBookId: string | null;
}

export interface BookSearch {
    /** Library books that already match, including ones Hardcover doesn't have. */
    inLibrary: KnownBook[];
    found: FoundBook[];
}

export interface AddOptions {
    status: ReadingStatus;
    owned: boolean;
    /** Add it even though a library book has the same title and author. */
    allowSimilar: boolean;
}

export type AddResult =
    | { kind: "added"; bookId: string; title: string; localOnly: boolean }
    /** `certain` is the same book. Otherwise only the title and author match. */
    | { kind: "duplicate"; book: KnownBook; certain: boolean };

const activeEntry = and(eq(libraryEntries.bookId, books.id), isNull(libraryEntries.deletedAt));

function libraryBooks(tx: Tx | typeof db): (KnownBook & { localOnly: boolean })[] {
    return tx
        .select({ bookId: books.id, title: books.title, authors: books.authors, localOnly: books.localOnly })
        .from(books)
        .innerJoin(libraryEntries, activeEntry)
        .where(isNull(books.deletedAt))
        .all();
}

function known({ bookId, title, authors }: KnownBook): KnownBook {
    return { bookId, title, authors };
}

/** Books here with an edition carrying this ISBN, in the library or only on a list. */
function booksByIsbn(tx: Tx | typeof db, ids: { isbn13: string | null; isbn10: string | null }) {
    const matches = [
        ...(ids.isbn13 ? [eq(editions.isbn13, ids.isbn13)] : []),
        ...(ids.isbn10 ? [eq(editions.isbn10, ids.isbn10)] : []),
    ];
    if (matches.length === 0) return [];
    const rows = tx
        .select({
            bookId: books.id,
            title: books.title,
            authors: books.authors,
            localOnly: books.localOnly,
            entryId: libraryEntries.id,
        })
        .from(editions)
        .innerJoin(books, eq(books.id, editions.bookId))
        .leftJoin(libraryEntries, activeEntry)
        .where(and(or(...matches), isNull(editions.deletedAt), isNull(books.deletedAt)))
        .all();
    return [...new Map(rows.map((row) => [row.bookId, row])).values()];
}

/** Titles with no Latin letters normalize to nothing, so those are compared as written. */
function titlesMatch(a: string, b: string, compare: (a: string, b: string) => boolean): boolean {
    return normalizeText(a) && normalizeText(b) ? compare(a, b) : a.trim() === b.trim();
}

/** A library book with the same full title, and an author in common when both have one. */
function similarBook(tx: Tx, title: string, authors: string[]): KnownBook | null {
    const names = new Set(authors.map(nameKey));
    const match = libraryBooks(tx).find(
        (book) =>
            titlesMatch(title, book.title, (a, b) => normalizeText(a) === normalizeText(b)) &&
            (names.size === 0 || book.authors.length === 0 || book.authors.some((name) => names.has(nameKey(name)))),
    );
    return match ? known(match) : null;
}

/** Which of these Hardcover books are already in the library, by Hardcover id. */
function inLibraryByHardcoverId(hcBookIds: number[]): Map<number, string> {
    if (hcBookIds.length === 0) return new Map();
    const rows = db
        .select({ externalId: externalIds.externalId, bookId: books.id })
        .from(externalIds)
        .innerJoin(books, eq(books.id, externalIds.entityId))
        .innerJoin(libraryEntries, activeEntry)
        .where(
            and(
                eq(externalIds.source, "hardcover"),
                eq(externalIds.entityType, "book"),
                inArray(externalIds.externalId, hcBookIds.map(String)),
            ),
        )
        .all();
    return new Map(rows.map((row) => [Number(row.externalId), row.bookId]));
}

/** Looks for a book here and on Hardcover, by ISBN or by title and author. Changes nothing. */
export async function searchForBook(query: string, author: string): Promise<BookSearch> {
    const term = readSearchTerm(query);
    if (term.kind === "bad_isbn") throw new Error(BAD_ISBN);

    let inLibrary: KnownBook[];
    let candidates: ImportCandidate[];
    if (term.kind === "isbn") {
        const { isbn13, isbn10 } = term.ids;
        inLibrary = booksByIsbn(db, term.ids).filter((book) => book.entryId !== null).map(known);
        if (inLibrary.length > 0) return { inLibrary, found: [] };
        const found = await findEditions({ isbn13: isbn13 ? [isbn13] : [], isbn10: isbn10 ? [isbn10] : [], asin: [] });
        candidates = [...new Map(found.map((edition) => [edition.book.id, candidateFromEdition(edition)])).values()];
    } else {
        // Hardcover's results mark their own duplicates; books kept here only need their own check.
        inLibrary = libraryBooks(db).filter((book) => book.localOnly && titlesMatch(query, book.title, sameTitle)).map(known);
        candidates = await searchBooks([query, author].filter(Boolean).join(" "), SEARCH_RESULTS);
    }

    const already = inLibraryByHardcoverId(candidates.map((candidate) => candidate.hcBookId));
    return {
        inLibrary,
        found: candidates.map((candidate) => ({ ...candidate, libraryBookId: already.get(candidate.hcBookId) ?? null })),
    };
}

/** Open Library's details for a book being typed in, or null if it doesn't know it. */
export async function lookUpDetails(isbn: string, title: string, author: string): Promise<BookDetails | null> {
    if (isbn) {
        const term = readSearchTerm(isbn);
        if (term.kind !== "isbn") throw new Error(BAD_ISBN);
        for (const id of [term.ids.isbn13, term.ids.isbn10]) {
            const found = id ? await findByIsbn(id) : null;
            if (found) return found;
        }
    }
    if (!title) return null;
    const found = await searchByTitle(title, author || null);
    if (!found?.title || !titlesMatch(title, found.title, sameTitle)) return null;
    // A title search mixes editions together, so these may not be the copy in hand.
    return { ...found, isbn13: null, isbn10: null, publisher: null, pages: null };
}

function isOnOwnedList(tx: Tx, bookId: string, listId: string): boolean {
    return (
        tx
            .select({ id: listItems.id })
            .from(listItems)
            .where(and(eq(listItems.listId, listId), eq(listItems.bookId, bookId), isNull(listItems.deletedAt)))
            .get() !== undefined
    );
}

/** Puts a book in the library, and queues it for Hardcover unless it's kept here only. */
function addEntry(
    tx: Tx,
    { bookId, editionId, localOnly }: { bookId: string; editionId: string | null; localOnly: boolean },
    { status, owned }: AddOptions,
): void {
    const listId = ownedListId(tx);
    const entryId = crypto.randomUUID();
    tx.insert(libraryEntries)
        .values({
            id: entryId,
            bookId,
            editionId,
            status,
            owned: owned || (listId ? isOnOwnedList(tx, bookId, listId) : false),
            addedAt: localDate(new Date()),
        })
        .run();
    if (!localOnly) enqueue(tx, "library_entry", entryId, "create");
    // Before the first sync there's no Owned list yet. That sync picks up the owned flag.
    if (owned && listId) setListMembership(tx, bookId, listId, true, editionId);
}

/** Adds a book Hardcover has. It's sent there by the next sync, like any other edit. */
export async function addFromHardcover(
    hcBookId: number,
    hcEditionId: number | null,
    options: AddOptions,
): Promise<AddResult> {
    const [hcBook] = await fetchBooks([hcBookId]);
    if (!hcBook) throw new Error("Hardcover doesn't have that book anymore. Search again.");
    const hcEdition = hcEditionId === null ? undefined : (await fetchEditions([hcEditionId]))[0];

    return db.transaction((tx): AddResult => {
        // Checked after the requests, so a double click or a sync in between can't add it twice.
        const linkedId = findLinked(tx, "book", hcBookId);
        const existing = linkedId ? libraryBooks(tx).find((book) => book.bookId === linkedId) : undefined;
        if (existing) return { kind: "duplicate", book: known(existing), certain: true };

        const authors = (hcBook.cached_contributors ?? []).flatMap((c) => (c.author?.name ? [c.author.name] : []));
        const similar = options.allowSimilar ? null : similarBook(tx, hcBook.title, authors);
        if (similar) return { kind: "duplicate", book: similar, certain: false };

        const bookId = upsertBook(tx, hcBook);
        const editionId = hcEdition && hcEdition.book.id === hcBookId ? upsertEdition(tx, bookId, hcEdition) : null;
        addEntry(tx, { bookId, editionId, localOnly: false }, options);
        return { kind: "added", bookId, title: hcBook.title, localOnly: false };
    });
}

/** Adds a typed-in book that stays in this app. Nothing about it is ever sent. */
export function addByHand(details: BookDetails & { title: string }, isbn: string, options: AddOptions): AddResult {
    const term = isbn ? readSearchTerm(isbn) : null;
    if (term && term.kind !== "isbn") throw new Error(BAD_ISBN);
    const ids = { isbn13: term?.ids.isbn13 ?? null, isbn10: term?.ids.isbn10 ?? null };

    return db.transaction((tx): AddResult => {
        const sameIsbn = booksByIsbn(tx, ids);
        const existing = sameIsbn.find((book) => book.entryId !== null);
        if (existing) return { kind: "duplicate", book: known(existing), certain: true };
        if (sameIsbn.some((book) => !book.localOnly)) {
            throw new Error("Hardcover has this book. Search for its ISBN and add it from the results.");
        }

        const similar = options.allowSimilar ? null : similarBook(tx, details.title, details.authors);
        if (similar) return { kind: "duplicate", book: similar, certain: false };

        // An import can leave a book on the Owned list with no library entry. Use that one.
        const kept = sameIsbn[0];
        const book = kept
            ? { bookId: kept.bookId, editionId: null }
            : insertLocalBook(tx, { ...details, ...ids }, null);
        addEntry(tx, { ...book, localOnly: true }, options);
        return { kind: "added", bookId: book.bookId, title: kept?.title ?? details.title, localOnly: true };
    });
}
