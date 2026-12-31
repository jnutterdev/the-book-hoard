import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { and, count, eq } from "drizzle-orm";
import { Band } from "@/components/ui/Band";
import { PageBand } from "@/components/ui/PageBand";
import { BAND_LINK, LINK, OPTION, OPTION_ACTIVE, PAGE_BAND_TITLE, SECTION_TITLE } from "@/components/ui/styles";
import { db } from "@/db/client";
import { libraryEntries, type ReadingStatus } from "@/db/schema";
import { BookTable } from "@/components/library/BookTable";
import { Pager } from "@/components/library/Pager";
import { SearchBox } from "@/components/library/SearchBox";
import { SortLinks } from "@/components/library/SortLinks";
import { hiddenEntries, loadEntries, loadEverything, loadListBooks, visibleEntries, type LibraryRow } from "@/lib/library-rows";
import { parseSearch, searchRows } from "@/lib/library-search";
import { parseSort, sortHref, sortRows, type SortDir, type SortKey } from "@/lib/library-sort";
import { ownedBookIds, ownedListId } from "@/lib/list-membership";
import { bulkListOptions } from "@/lib/lists";
import { paginate, parsePage, perParam, type PageState } from "@/lib/pagination";
import { parseStatus, STATUS_INFO, STATUS_ORDER } from "@/lib/reading-status";

export const metadata: Metadata = { title: "Library" };

const ADD_BOOK = (
    <Link href="/library/add" className={`flex min-h-11 items-center ${BAND_LINK}`}>
        Add a book
    </Link>
);

type Filter = { kind: "all" } | { kind: "status"; status: ReadingStatus } | { kind: "hidden" } | { kind: "owned" };

interface Sort {
    key: SortKey;
    dir: SortDir;
}

function loadLibrary(filter: Filter): LibraryRow[] {
    switch (filter.kind) {
        case "all":
            return loadEverything();
        case "owned": {
            const listId = ownedListId();
            return listId ? loadListBooks(listId) : [];
        }
        case "hidden":
            return loadEntries(hiddenEntries);
        case "status":
            return loadEntries(and(visibleEntries, eq(libraryEntries.status, filter.status)));
    }
}

function loadStatusCounts(): Map<ReadingStatus, number> {
    const rows = db
        .select({ status: libraryEntries.status, n: count() })
        .from(libraryEntries)
        .where(visibleEntries)
        .groupBy(libraryEntries.status)
        .all();
    return new Map(rows.map((row) => [row.status, row.n]));
}

function loadHiddenCount(): number {
    return db.select({ n: count() }).from(libraryEntries).where(hiddenEntries).get()?.n ?? 0;
}

function filterParams(filter: Filter): Record<string, string> {
    if (filter.kind === "hidden") return { hidden: "1" };
    if (filter.kind === "owned") return { owned: "1" };
    if (filter.kind === "status") return { status: String(filter.status) };
    return {};
}

function StatusTabs({
    active,
    keep,
    sort,
    allCount,
    counts,
    hiddenCount,
    ownedCount,
}: {
    active: Filter;
    /** Params every tab keeps, like the page size and search. */
    keep: Record<string, string>;
    sort: Sort;
    allCount: number;
    counts: Map<ReadingStatus, number>;
    hiddenCount: number;
    ownedCount: number;
}) {
    // Switching tabs keeps the sort, page size, and search, and goes back to page 1.
    const href = (filter: Filter) => sortHref("/library", { ...filterParams(filter), ...keep }, sort);
    const tabs = [
        { key: "all", href: href({ kind: "all" }), label: "All", n: allCount, isActive: active.kind === "all" },
        ...STATUS_ORDER.filter((status) => counts.has(status)).map((status) => ({
            key: String(status),
            href: href({ kind: "status", status }),
            label: STATUS_INFO[status].label,
            n: counts.get(status) ?? 0,
            isActive: active.kind === "status" && active.status === status,
        })),
        ...(ownedCount > 0
            ? [{ key: "owned", href: href({ kind: "owned" }), label: "Owned", n: ownedCount, isActive: active.kind === "owned" }]
            : []),
        ...(hiddenCount > 0
            ? [{ key: "hidden", href: href({ kind: "hidden" }), label: "Hidden", n: hiddenCount, isActive: active.kind === "hidden" }]
            : []),
    ];

    return (
        <nav aria-label="Filter" className="flex flex-wrap gap-2">
            {tabs.map((tab) => (
                <Link
                    key={tab.key}
                    href={tab.href}
                    aria-current={tab.isActive ? "page" : undefined}
                    className={tab.isActive ? OPTION_ACTIVE : OPTION}
                >
                    {tab.label} <span className="font-normal">{tab.n}</span>
                </Link>
            ))}
        </nav>
    );
}

type Query = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
    return typeof value === "string" ? value : undefined;
}

/** What the URL asks for: the tab, sort, search, and page. */
function parseView(query: Query): { filter: Filter; sort: Sort; search: string; page: PageState } {
    const status = parseStatus(one(query.status));
    let filter: Filter = { kind: "all" };
    if (query.hidden === "1") filter = { kind: "hidden" };
    else if (query.owned === "1") filter = { kind: "owned" };
    else if (status !== null) filter = { kind: "status", status };

    return {
        filter,
        sort: parseSort(one(query.sort), one(query.dir)),
        search: parseSearch(query.q),
        page: parsePage(one(query.page), one(query.per)),
    };
}

async function LibrarySearch({ searchParams }: { searchParams: Promise<Query> }) {
    const { filter, sort, search, page } = parseView(await searchParams);
    return <SearchBox path="/library" search={search} params={{ ...filterParams(filter), ...perParam(page.per) }} sort={sort} />;
}

async function LibraryTable({ searchParams }: { searchParams: Promise<Query> }) {
    await connection();
    const { filter, sort, search, page } = parseView(await searchParams);
    const counts = loadStatusCounts();
    const hiddenCount = loadHiddenCount();
    const loaded = loadLibrary(filter);
    const allCount = filter.kind === "all" ? loaded.length : loadEverything().length;
    const paged = paginate(sortRows(searchRows(loaded, search), sort.key, sort.dir), page);
    const rows = paged.rows;
    const searchParam: Record<string, string> = search ? { q: search } : {};
    const viewParams = { ...filterParams(filter), ...perParam(paged.per) };
    const linkParams = { ...viewParams, ...searchParam };
    // Owned means "on Hardcover's Owned list" once that list has synced.
    const ownedIds = ownedListId() ? ownedBookIds() : null;
    const ownedCount = ownedIds?.size ?? 0;

    if (allCount === 0 && hiddenCount === 0) {
        return (
            <div className="flex flex-col items-start gap-4">
                <p className={SECTION_TITLE}>The hoard is empty</p>
                <p>Hit &ldquo;Sync now&rdquo; to pull your library from Hardcover, or add your first book.</p>
                {ADD_BOOK}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
                <StatusTabs
                    active={filter}
                    keep={{ ...perParam(paged.per), ...searchParam }}
                    sort={sort}
                    allCount={allCount}
                    counts={counts}
                    hiddenCount={hiddenCount}
                    ownedCount={ownedCount}
                />
                {ADD_BOOK}
            </div>
            {search && rows.length === 0 ? (
                <p className="text-brand-muted">
                    Nothing here matches &ldquo;{search}&rdquo;.{" "}
                    {filter.kind === "all" ? null : (
                        <>
                            <Link
                                href={sortHref("/library", { ...perParam(paged.per), ...searchParam }, sort)}
                                className={LINK}
                            >
                                Search all books
                            </Link>{" "}
                            or{" "}
                        </>
                    )}
                    <Link href={sortHref("/library", viewParams, sort)} className={LINK}>
                        {filter.kind === "all" ? "Clear the search" : "clear the search"}
                    </Link>
                </p>
            ) : (
                <>
                    <SortLinks path="/library" params={linkParams} sort={sort} />
                    <BookTable
                        // A new tab, page, or search starts with nothing selected.
                        key={JSON.stringify({ ...linkParams, page: paged.page })}
                        rows={rows}
                        ownedIds={ownedIds ? [...ownedIds] : null}
                        bulk={{ lists: bulkListOptions(rows.map((row) => row.bookId)) }}
                    />
                    <Pager path="/library" params={{ ...filterParams(filter), ...searchParam }} sort={sort} paged={paged} />
                </>
            )}
        </div>
    );
}

export default function LibraryPage(props: PageProps<"/library">) {
    return (
        <main className="flex w-full flex-1 flex-col">
            <PageBand tone="forest" className="flex flex-col gap-6">
                <h1 className={PAGE_BAND_TITLE}>Library</h1>
                <Suspense fallback={<div className="h-21" />}>
                    <LibrarySearch searchParams={props.searchParams} />
                </Suspense>
            </PageBand>
            <Band tone="ground" className="gutter pt-8 pb-16">
                <Suspense fallback={<p className="text-brand-muted">Counting the hoard…</p>}>
                    <LibraryTable searchParams={props.searchParams} />
                </Suspense>
            </Band>
        </main>
    );
}
