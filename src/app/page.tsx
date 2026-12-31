import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { and, count, isNull } from "drizzle-orm";
import { BAND_LINK, HERO_TITLE, RED_BUTTON } from "@/components/ui/styles";
import { db } from "@/db/client";
import { libraryEntries, lists } from "@/db/schema";
import { ownedBookIds } from "@/lib/list-membership";
import { NewestBooks, NewestBooksFallback } from "@/components/home/NewestBooks";
import { ListsBand, RecentLists } from "@/components/home/RecentLists";
import { SyncBand, SyncReport, SyncReportFallback } from "@/components/home/SyncBand";
import { Print } from "@/components/ui/Print";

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

    return <HoardStats read={bookCount.n} hoarded={ownedCount} lists={listCount.n} />;
}

function HoardStats({ read, hoarded, lists: listTotal }: { read: number | null; hoarded: number | null; lists: number | null }) {
    const stats = [
        { value: read, label: "stories traveled" },
        { value: hoarded, label: "hoarded" },
        { value: listTotal, label: listTotal === 1 ? "list" : "lists" },
    ];
    return (
        <ul className="flex flex-wrap gap-x-10 gap-y-4">
            {stats.map(({ value, label }) => (
                <li key={label} className="flex flex-col gap-1 font-medium">
                    <span className="font-heading text-5xl leading-none lg:text-6xl">{value ?? "…"}</span> {label}
                </li>
            ))}
        </ul>
    );
}

export default function Home() {
    return (
        // Pulls the footer up against the last band.
        <main className="-mb-8 flex w-full flex-1 flex-col">
            <section className="relative flex flex-col overflow-hidden md:min-h-[min(57vw,51rem)]">
                <div className="gutter relative z-10 flex flex-col items-start gap-7 pt-10 pb-6 md:max-w-[60%] md:pt-16 xl:max-w-3xl">
                    <h1 className={HERO_TITLE}>
                        Every book,
                        <br />
                        under guard.
                    </h1>
                    <Suspense fallback={<HoardStats read={null} hoarded={null} lists={null} />}>
                        <HoardCounts />
                    </Suspense>
                    <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                        <Link href="/library" className={RED_BUTTON}>
                            Open the library
                        </Link>
                        <Link href="/library/add" className={`flex min-h-11 items-center ${BAND_LINK}`}>
                            Add a book
                        </Link>
                    </div>
                </div>
                <Print
                    name="jerome"
                    alt="Saint Jerome writing at his desk, with a lion asleep beside a chest of books"
                    eager
                    className="-mr-[8%] h-auto w-[108%] max-w-120 self-end md:absolute md:right-0 md:bottom-0 md:mr-0 md:w-[60%] md:max-w-216"
                />
            </section>

            <Suspense fallback={<NewestBooksFallback />}>
                <NewestBooks />
            </Suspense>

            <ListsBand>
                <Suspense fallback={<p>Gathering your lists…</p>}>
                    <RecentLists />
                </Suspense>
            </ListsBand>

            <SyncBand>
                <Suspense fallback={<SyncReportFallback />}>
                    <SyncReport />
                </Suspense>
            </SyncBand>
        </main>
    );
}
