import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Band } from "@/components/ui/Band";
import { PageBand } from "@/components/ui/PageBand";
import { LINK, PAGE_BAND_TITLE } from "@/components/ui/styles";
import { ListCard } from "@/components/lists/ListCard";
import { NewList } from "@/components/lists/NewList";
import { hiddenListCount, listSummaries } from "@/lib/lists";

export const metadata: Metadata = { title: "Lists" };

async function AllLists({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    await connection();
    const showHidden = (await searchParams).hidden === "1";
    const summaries = listSummaries({ hidden: showHidden });
    const hiddenCount = showHidden ? summaries.length : hiddenListCount();

    return (
        <div className="flex flex-col gap-6">
            {showHidden ? (
                <div className="flex flex-col gap-1">
                    <Link href="/lists" className={`flex min-h-11 items-center self-start ${LINK}`}>
                        ← Lists
                    </Link>
                    <p className="text-brand-muted">Hidden here only. Open a list to unhide it.</p>
                </div>
            ) : (
                <NewList />
            )}
            {summaries.length === 0 ? (
                <p className="text-brand-muted">
                    {showHidden ? "No hidden lists." : "No lists yet. Make one here, or on Hardcover and then sync."}
                </p>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {summaries.map((list) => (
                        <ListCard key={list.id} list={list} />
                    ))}
                </div>
            )}
            {!showHidden && hiddenCount > 0 ? (
                <Link href="/lists?hidden=1" className={`flex min-h-11 items-center self-start ${LINK}`}>
                    Hidden lists ({hiddenCount})
                </Link>
            ) : null}
        </div>
    );
}

export default function ListsPage(props: PageProps<"/lists">) {
    return (
        <main className="flex w-full flex-1 flex-col">
            <PageBand tone="moss" className="flex flex-col gap-4 md:min-h-72 md:justify-center">
                <h1 className={PAGE_BAND_TITLE}>Lists</h1>
                <p className="max-w-sm text-lg">Books in the order you want them, or in no order at all.</p>
            </PageBand>
            <Band tone="ground" className="gutter pt-8 pb-16">
                <Suspense fallback={<p className="text-brand-muted">Gathering lists…</p>}>
                    <AllLists searchParams={props.searchParams} />
                </Suspense>
            </Band>
        </main>
    );
}
