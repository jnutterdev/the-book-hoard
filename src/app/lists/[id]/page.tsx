import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Band } from "@/components/ui/Band";
import { PageBand } from "@/components/ui/PageBand";
import { BAND_LINK, BAND_TITLE, LINK, TAG } from "@/components/ui/styles";
import { BookTable } from "@/components/library/BookTable";
import { SortLinks } from "@/components/library/SortLinks";
import { ListSettings } from "@/components/lists/ListSettings";
import { RankedList } from "@/components/lists/RankedList";
import { loadListBooks } from "@/lib/library-rows";
import { parseSort, sortRows } from "@/lib/library-sort";
import { ownedBookIds, ownedListId } from "@/lib/list-membership";
import { findList } from "@/lib/lists";

async function ListHeading({ params }: Pick<PageProps<"/lists/[id]">, "params">) {
    await connection();
    const list = findList((await params).id);
    if (!list) notFound();
    const count = loadListBooks(list.id).length;

    return (
        <>
            <h1 className={BAND_TITLE}>{list.name}</h1>
            <p className="text-lg wrap-anywhere">
                {count} {count === 1 ? "book" : "books"}
                {list.description ? ` · ${list.description}` : ""}
            </p>
            <div className="flex flex-wrap gap-2 text-sm font-semibold">
                <span className={TAG}>{list.onHardcover ? "On Hardcover" : "Here only"}</span>
                {list.ranked ? <span className={TAG}>Ranked</span> : null}
                {list.hidden ? (
                    <span className="border border-brand-text bg-brand-sand px-2.5 py-1 text-brand-text">Hidden</span>
                ) : null}
            </div>
        </>
    );
}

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
            <ListSettings list={list} />
            {rows.length === 0 ? (
                <p className="text-brand-muted">
                    Nothing on this list yet. Add books from the{" "}
                    <Link href="/library" className={LINK}>
                        Library
                    </Link>
                    : select some, then pick this list in the toolbar.
                </p>
            ) : list.ranked ? (
                <div className="flex flex-col gap-3">
                    {list.onHardcover ? (
                        <p className="text-brand-muted">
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
        <main className="flex w-full flex-1 flex-col">
            <PageBand tone="moss" className="md:min-h-72">
                <div className="flex flex-col items-start gap-4 md:max-w-[52%]">
                    <Link href="/lists" className={`flex min-h-11 items-center ${BAND_LINK}`}>
                        All lists
                    </Link>
                    <Suspense fallback={<p className={BAND_TITLE}>Opening the list…</p>}>
                        <ListHeading params={props.params} />
                    </Suspense>
                </div>
            </PageBand>
            <Band tone="ground" className="gutter flex flex-col gap-6 pt-8 pb-16">
                <Suspense fallback={null}>
                    <ListBooks {...props} />
                </Suspense>
            </Band>
        </main>
    );
}
