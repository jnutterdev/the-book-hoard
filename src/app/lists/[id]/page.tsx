import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BookTable } from "@/components/library/BookTable";
import { SortLinks } from "@/components/library/SortLinks";
import { ListSettings } from "@/components/lists/ListSettings";
import { RankedList } from "@/components/lists/RankedList";
import { loadListBooks } from "@/lib/library-rows";
import { parseSort, sortRows } from "@/lib/library-sort";
import { ownedBookIds, ownedListId } from "@/lib/list-membership";
import { findList } from "@/lib/lists";

async function ListBooks({ params, searchParams }: PageProps<"/lists/[id]">) {
    await connection();
    const { id } = await params;
    const query = await searchParams;
    const list = findList(id);
    if (!list) notFound();

    const sort = parseSort(
        typeof query.sort === "string" ? query.sort : undefined,
        typeof query.dir === "string" ? query.dir : undefined,
    );
    const listed = loadListBooks(list.id);
    // Ranked lists show rank order; title/author sorting on them can come later.
    const rows = list.ranked ? listed : sortRows(listed, sort.key, sort.dir);
    const ownedIds = ownedListId() ? ownedBookIds() : null;

    return (
        <>
            <div className="flex flex-col gap-1">
                <Link href="/lists" className="text-sm text-brand-muted hover:text-brand-text">
                    ← Lists
                </Link>
                <h1 className="text-3xl font-extrabold tracking-tight">{list.name}</h1>
                <p className="text-brand-muted">
                    {rows.length} {rows.length === 1 ? "book" : "books"}
                    {list.description ? ` · ${list.description}` : ""}
                </p>
                <div className="mt-1 flex flex-wrap gap-2 text-xs font-bold">
                    <span className="rounded-full bg-brand-line px-2.5 py-1 text-brand-soft">
                        {list.onHardcover ? "On Hardcover" : "Here only"}
                    </span>
                    {list.ranked ? <span className="rounded-full bg-brand-line px-2.5 py-1 text-brand-soft">Ranked</span> : null}
                    {list.hidden ? (
                        <span className="rounded-full bg-status-paused/20 px-2.5 py-1 text-status-paused">Hidden</span>
                    ) : null}
                </div>
            </div>
            <ListSettings list={list} />
            {rows.length === 0 ? (
                <p className="text-brand-muted">
                    Nothing on this list yet. Add books from the{" "}
                    <Link href="/library" className="underline hover:text-brand-text">
                        Library
                    </Link>
                    : select some, then pick this list in the toolbar.
                </p>
            ) : list.ranked ? (
                <div className="flex flex-col gap-3">
                    {list.onHardcover ? (
                        <p className="text-sm text-brand-muted">
                            This list is on Hardcover, so it shows Hardcover&rsquo;s order. Reordering it here comes later.
                        </p>
                    ) : null}
                    <RankedList listId={list.id} rows={rows} canReorder={!list.onHardcover} />
                </div>
            ) : (
                <div className="flex flex-col gap-4">
                    <SortLinks path={`/lists/${list.id}`} params={{}} sort={sort} />
                    <BookTable rows={rows} ownedIds={ownedIds ? [...ownedIds] : null} />
                </div>
            )}
        </>
    );
}

export default function ListPage(props: PageProps<"/lists/[id]">) {
    return (
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
            <Suspense fallback={<p className="text-brand-muted">Opening the list…</p>}>
                <ListBooks {...props} />
            </Suspense>
        </main>
    );
}
