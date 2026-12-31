import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PAGE_TITLE } from "@/components/ui/styles";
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
                    <Link href="/lists" className="text-sm text-brand-muted hover:text-brand-text">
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
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {summaries.map((list) => (
                        <ListCard key={list.id} list={list} />
                    ))}
                </div>
            )}
            {!showHidden && hiddenCount > 0 ? (
                <Link href="/lists?hidden=1" className="self-start text-sm text-brand-muted hover:text-brand-text">
                    Hidden lists ({hiddenCount})
                </Link>
            ) : null}
        </div>
    );
}

export default function ListsPage(props: PageProps<"/lists">) {
    return (
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
            <h1 className={PAGE_TITLE}>Lists</h1>
            <Suspense fallback={<p className="text-brand-muted">Gathering lists…</p>}>
                <AllLists searchParams={props.searchParams} />
            </Suspense>
        </main>
    );
}
