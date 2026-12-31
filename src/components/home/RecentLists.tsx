import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { ListRow } from "@/components/lists/ListRow";
import { Band } from "@/components/ui/Band";
import { Print } from "@/components/ui/Print";
import { BAND_LINK, BAND_TITLE } from "@/components/ui/styles";
import { listSummaries } from "@/lib/lists";

const COUNT = 3;

/** The lists you last added books to. */
export async function RecentLists() {
    await connection();
    const summaries = listSummaries();

    return (
        <>
            {summaries.length > 0 ? (
                <ul className="flex flex-col gap-3">
                    {summaries.slice(0, COUNT).map((list) => (
                        <li key={list.id}>
                            <ListRow list={list} />
                        </li>
                    ))}
                </ul>
            ) : null}
            <Link href="/lists" className={`flex min-h-11 items-center self-start ${BAND_LINK}`}>
                {summaries.length > 0 ? "See all lists, or start a new one" : "Start your first list"}
            </Link>
        </>
    );
}

export function ListsBand({ children }: { children: ReactNode }) {
    return (
        <Band tone="moss" className="gutter flex flex-col gap-8 pt-14 md:min-h-150 md:flex-row md:items-center md:justify-between lg:gap-16">
            <div className="flex w-full flex-col gap-6 md:max-w-140 md:pb-14">
                <h2 className={BAND_TITLE}>Lists, kept in order</h2>
                {children}
            </div>
            <Print
                name="erasmus"
                alt="Erasmus writing at his desk, behind an open book"
                className="mx-auto h-auto w-full max-w-85 md:mx-0 md:w-[42%] md:max-w-120 md:shrink-0 md:self-end"
            />
        </Band>
    );
}
