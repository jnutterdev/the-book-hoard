import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { and, count, isNull } from "drizzle-orm";
import { PAGE_TITLE, SECTION_TITLE } from "@/components/ui/styles";
import { db } from "@/db/client";
import { libraryEntries, lists } from "@/db/schema";
import { ownedBookIds } from "@/lib/list-membership";
import {
    HardcoverCard,
    HardcoverCardFallback,
} from "@/components/HardcoverCard";
import { NewestBooks, NewestBooksFallback } from "@/components/home/NewestBooks";
import { RecentLists } from "@/components/home/RecentLists";

async function HoardCounts() {
    // better-sqlite3 is synchronous, so mark this as request-time work or Next bakes the counts in at build.
    await connection();
    const [bookCount] = await db
        .select({ n: count() })
        .from(libraryEntries)
        .where(
            and(
                isNull(libraryEntries.deletedAt),
                isNull(libraryEntries.hiddenAt),
            ),
        );
    const [listCount] = await db
        .select({ n: count() })
        .from(lists)
        .where(isNull(lists.deletedAt));

    // Owned books include ones with no reading status, which aren't library entries.
    const ownedCount = ownedBookIds().size;

    return (
        <p className="text-brand-muted">
            <span className="text-3xl font-bold text-brand-accent">
                {bookCount.n}
            </span>{" "}
            stories traveled ·{" "}
            <span className="text-3xl font-bold text-brand-accent">
                {ownedCount}
            </span>{" "}
            hoarded ·{" "}
            <span className="text-3xl font-bold text-brand-accent">
                {listCount.n}
            </span>{" "}
            {listCount.n === 1 ? "list" : "lists"}
        </p>
    );
}

export default function Home() {
    return (
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-16">
            <header>
                <h1 className={PAGE_TITLE}>
                    The Book Hoard
                </h1>
                <p className="text-brand-muted">a very organized pile</p>
            </header>

            <Link
                href="/library"
                className="flex flex-col gap-2 border border-brand-line bg-brand-surface p-6 transition hover:border-brand-accent"
            >
                <h2 className={SECTION_TITLE}>
                    Your hoard
                </h2>
                <Suspense
                    fallback={<p className="text-brand-muted">Counting…</p>}
                >
                    <HoardCounts />
                </Suspense>
            </Link>

            <Suspense fallback={<NewestBooksFallback />}>
                <NewestBooks />
            </Suspense>

            <Suspense fallback={null}>
                <RecentLists />
            </Suspense>

            <Suspense fallback={<HardcoverCardFallback />}>
                <HardcoverCard />
            </Suspense>
        </main>
    );
}
