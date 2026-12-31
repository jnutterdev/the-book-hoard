import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { and, asc, desc, eq, isNull, ne, or } from "drizzle-orm";
import { BookCover } from "@/components/ui/BookCover";
import { Band } from "@/components/ui/Band";
import { Print } from "@/components/ui/Print";
import { BAND_LINK, BOOK_TITLE, PART_TITLE, TAG } from "@/components/ui/styles";
import { db } from "@/db/client";
import { books, editions, externalIds, libraryEntries, listItems, lists, OWNED_LIST_SLUG, reads } from "@/db/schema";
import { TextEditor } from "@/components/book/TextEditor";
import { ownedListId } from "@/lib/list-membership";
import { EntryControls, type StatusOption } from "@/components/book/EntryControls";
import { ListMembership } from "@/components/book/ListMembership";
import { hasPendingChanges, unsentFor } from "@/lib/outbox";
import { STATUS_INFO, STATUS_ORDER } from "@/lib/reading-status";

export const metadata: Metadata = { title: "Book" };

const STATUS_OPTIONS: StatusOption[] = STATUS_ORDER.map((value) => ({ value, ...STATUS_INFO[value] }));

function loadBook(bookId: string) {
    const book = db
        .select()
        .from(books)
        .where(and(eq(books.id, bookId), isNull(books.deletedAt)))
        .get();
    if (!book) return null;

    const entry = db
        .select()
        .from(libraryEntries)
        .where(and(eq(libraryEntries.bookId, bookId), isNull(libraryEntries.deletedAt)))
        .get();
    const edition = entry?.editionId
        ? db.select().from(editions).where(eq(editions.id, entry.editionId)).get()
        : undefined;
    const readHistory = entry
        ? db
              .select()
              .from(reads)
              .where(and(eq(reads.libraryEntryId, entry.id), isNull(reads.deletedAt)))
              .orderBy(desc(reads.finishedAt), desc(reads.startedAt))
              .all()
        : [];

    // The Owned list is driven by the "I own a copy" switch, so it isn't offered here.
    const allLists = db
        .select({ id: lists.id, name: lists.name })
        .from(lists)
        .where(and(isNull(lists.deletedAt), isNull(lists.hiddenAt), or(isNull(lists.slug), ne(lists.slug, OWNED_LIST_SLUG))))
        .orderBy(asc(lists.name))
        .all();
    const memberships = db
        .select({ id: listItems.id, listId: listItems.listId })
        .from(listItems)
        .where(and(eq(listItems.bookId, bookId), isNull(listItems.deletedAt)))
        .all();
    const onLists = new Set(memberships.map((item) => item.listId));
    const ownedId = ownedListId();
    const owned = ownedId ? onLists.has(ownedId) : (entry?.owned ?? false);

    const hardcoverUrl = db
        .select({ url: externalIds.url })
        .from(externalIds)
        .where(and(eq(externalIds.source, "hardcover"), eq(externalIds.entityType, "book"), eq(externalIds.entityId, bookId)))
        .get()?.url;

    const listItemIds = db
        .select({ id: listItems.id })
        .from(listItems)
        .where(eq(listItems.bookId, bookId))
        .all()
        .map((item) => item.id);
    const unsynced =
        (entry ? hasPendingChanges("library_entry", [entry.id]) : false) || hasPendingChanges("list_item", listItemIds);
    const needsApproval = new Set(
        entry
            ? unsentFor(db, "library_entry", entry.id)
                  .filter((row) => row.approvedAt === null)
                  .flatMap((row) => row.changedFields)
            : [],
    );

    return {
        book,
        entry,
        edition,
        readHistory,
        lists: allLists.map((list) => ({ ...list, onList: onLists.has(list.id) })),
        owned,
        hardcoverUrl,
        unsynced,
        needsApproval,
    };
}

function formatDate(value: string | null): string | null {
    if (!value) return null;
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-3">
            <h2 className={PART_TITLE}>{title}</h2>
            {hint ? <p>{hint}</p> : null}
            {children}
        </section>
    );
}

function Fact({ label, value }: { label: string; value: string | number | null | undefined }) {
    if (value === null || value === undefined || value === "") return null;
    return (
        <div className="flex justify-between gap-4 border-b border-brand-text/40 py-2.5">
            <dt>{label}</dt>
            <dd className="min-w-0 text-right font-semibold wrap-anywhere">{value}</dd>
        </div>
    );
}

async function BookDetail({ params }: { params: Promise<{ id: string }> }) {
    await connection();
    const { id } = await params;
    const data = loadBook(id);
    if (!data) notFound();
    const { book, entry, edition, readHistory, hardcoverUrl, unsynced } = data;
    const isbn13 = edition?.isbn13;

    return (
        <>
            <section className="relative flex flex-1 flex-col overflow-hidden">
                <div className="gutter relative z-10 flex flex-col gap-4 pt-4 pb-10 md:pb-24">
                    <Link href="/library" className={`flex min-h-11 items-center self-start ${BAND_LINK}`}>
                        All books
                    </Link>
                    <div className="flex flex-col gap-8 md:flex-row lg:gap-12">
                        <BookCover
                            book={{ ...book, bookId: book.id }}
                            size="page"
                            alt={`Cover of ${book.title}`}
                            className="self-start shadow-lg"
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-6 xl:max-w-md 2xl:max-w-xl">
                            <div className="flex flex-col gap-2">
                                <h1 className={BOOK_TITLE}>{book.title}</h1>
                                {book.subtitle ? <p className="text-xl">{book.subtitle}</p> : null}
                                <p className="text-lg text-brand-soft">{book.authors.join(", ") || "Unknown author"}</p>
                            </div>

                            {book.localOnly ? (
                                <p className={`self-start text-sm font-semibold ${TAG}`}>
                                    Here only · Hardcover doesn&rsquo;t have this book
                                </p>
                            ) : unsynced ? (
                                <p className="self-start border border-brand-text bg-brand-moss px-2.5 py-1 text-sm font-semibold text-brand-text">
                                    Saved here · not on Hardcover yet
                                </p>
                            ) : null}

                            {entry ? (
                                <EntryControls
                                    entryId={entry.id}
                                    status={entry.status}
                                    rating={entry.rating}
                                    owned={data.owned}
                                    hidden={entry.hiddenAt !== null}
                                    statusOptions={STATUS_OPTIONS}
                                />
                            ) : (
                                <p>
                                    {data.owned
                                        ? "On your Owned list, with no reading status yet, so it isn't in your library."
                                        : "On one of your lists but not in your library, so there's no status or rating to edit."}
                                </p>
                            )}
                        </div>
                    </div>
                </div>
                {/* Between phones and wide screens there's no room for it beside the controls. */}
                <Print
                    name="john"
                    alt=""
                    className="-mr-[8%] h-auto w-[108%] max-w-120 self-end md:hidden xl:absolute xl:right-0 xl:bottom-0 xl:mr-0 xl:block xl:w-[42%] xl:max-w-170"
                />
            </section>

            <Band tone="moss" fade className="gutter flex flex-col gap-14 pt-14 lg:flex-row lg:gap-20">
                <div className="flex min-w-0 flex-col gap-12 lg:flex-2">
                    {book.description ? (
                        <Section title="About">
                            <p className="max-w-prose whitespace-pre-line text-lg">{book.description}</p>
                        </Section>
                    ) : null}

                    {entry ? (
                        <>
                            <Section
                                title="Review"
                                hint={book.localOnly ? undefined : "Waits for your approval before it goes to Hardcover."}
                            >
                                <TextEditor
                                    entryId={entry.id}
                                    field="review"
                                    text={entry.review || null}
                                    needsApproval={data.needsApproval.has("review")}
                                />
                            </Section>
                            <Section title="Private notes" hint="Only you can see these.">
                                <TextEditor
                                    entryId={entry.id}
                                    field="notes"
                                    text={entry.notes || null}
                                    needsApproval={data.needsApproval.has("notes")}
                                />
                            </Section>
                        </>
                    ) : null}

                    <Section title="Reads">
                        {readHistory.length === 0 ? (
                            <p>No reads recorded.</p>
                        ) : (
                            <ul className="flex flex-col gap-2">
                                {readHistory.map((read) => (
                                    <li key={read.id} className="flex flex-wrap justify-between gap-2">
                                        <span>
                                            {!read.startedAt && !read.finishedAt
                                                ? "Dates not recorded"
                                                : `${formatDate(read.startedAt) ?? "Start unknown"} → ${formatDate(read.finishedAt) ?? "in progress"}`}
                                        </span>
                                        {read.progressPercent !== null && !read.finishedAt ? (
                                            <span className="font-semibold">{Math.round(read.progressPercent)}%</span>
                                        ) : null}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Section>
                </div>

                <div className="flex min-w-0 flex-col gap-12 lg:flex-1">
                    <Section title="Lists">
                        <ListMembership bookId={book.id} lists={data.lists} />
                    </Section>

                    <Section title="Details">
                        <dl className="flex flex-col">
                            <Fact label="Pages" value={edition?.pages ?? book.pageCount} />
                            <Fact label="Published" value={formatDate(book.firstPublished)} />
                            <Fact label="Format" value={edition?.format} />
                            <Fact label="Publisher" value={edition?.publisher} />
                            <Fact label="ISBN-13" value={isbn13} />
                            <Fact label="ISBN-10" value={edition?.isbn10} />
                            <Fact label="Added" value={formatDate(entry?.addedAt ?? null)} />
                        </dl>
                    </Section>

                    <Section title="Elsewhere">
                        <ul className="flex flex-col gap-2">
                            {hardcoverUrl ? (
                                <li>
                                    <a href={hardcoverUrl} target="_blank" rel="noreferrer" className={BAND_LINK}>
                                        Hardcover ↗
                                    </a>
                                </li>
                            ) : null}
                            {isbn13 ? (
                                <li>
                                    <a
                                        href={`https://openlibrary.org/isbn/${isbn13}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className={BAND_LINK}
                                    >
                                        Open Library ↗
                                    </a>
                                </li>
                            ) : null}
                            {!hardcoverUrl && !isbn13 ? <li>No links yet.</li> : null}
                        </ul>
                    </Section>
                </div>
            </Band>
        </>
    );
}

export default function BookPage(props: PageProps<"/books/[id]">) {
    return (
        // Pulls the footer up against the last band.
        <main className="-mb-8 flex w-full flex-1 flex-col">
            <Suspense fallback={<p className="gutter pt-10 pb-24 text-brand-muted">Fetching from the hoard…</p>}>
                <BookDetail params={props.params} />
            </Suspense>
        </main>
    );
}
