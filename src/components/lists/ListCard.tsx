import Link from "next/link";
import { BookCover } from "@/components/ui/BookCover";
import { ROW_TITLE } from "@/components/ui/styles";
import { listFacts } from "@/lib/list-facts";
import type { ListSummary } from "@/lib/lists";

/** A list as a card: a fan of its newest covers, its name and size. */
export function ListCard({ list }: { list: ListSummary }) {
    return (
        <Link
            href={`/lists/${list.id}`}
            className="group flex flex-col gap-4 border border-brand-text bg-brand-surface p-5"
        >
            <div className="flex h-24 items-end pl-2">
                {list.newest.length === 0 ? (
                    <div className="h-24 w-16 border border-dashed border-brand-line-strong" />
                ) : (
                    list.newest.map((book, index) => (
                        <BookCover
                            key={book.id}
                            book={book}
                            size="card"
                            className="-ml-6 shadow-lg ring-2 ring-brand-surface first:ml-0"
                            style={{ zIndex: list.newest.length - index }}
                        />
                    ))
                )}
            </div>
            <div className="min-w-0">
                <p className={`line-clamp-2 pb-1 group-hover:underline ${ROW_TITLE}`}>{list.name}</p>
                <p className="text-brand-soft">
                    {listFacts(list)}
                </p>
            </div>
        </Link>
    );
}
