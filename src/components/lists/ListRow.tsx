import Link from "next/link";
import { BookCover } from "@/components/ui/BookCover";
import type { ListSummary } from "@/lib/lists";
import { listFacts } from "@/lib/list-facts";

const COVERS = 3;

/** A list as a wide row: a few of its newest covers, its name, and its size. */
export function ListRow({ list }: { list: ListSummary }) {
    return (
        <Link
            href={`/lists/${list.id}`}
            className="group flex items-center gap-5 border border-brand-text bg-brand-surface p-4 text-brand-text"
        >
            {list.newest.length > 0 ? (
                <span className="flex shrink-0">
                    {list.newest.slice(0, COVERS).map((book, index) => (
                        <BookCover key={book.id} book={book} size="table" className="-ml-3.5 first:ml-0" style={{ zIndex: COVERS - index }} />
                    ))}
                </span>
            ) : null}
            <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-heading text-3xl leading-none font-medium wrap-anywhere group-hover:underline">{list.name}</span>
                <span>{listFacts(list)}</span>
            </span>
        </Link>
    );
}
