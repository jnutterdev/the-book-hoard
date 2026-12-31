import Link from "next/link";
import { BookCover } from "@/components/ui/BookCover";
import { StatusChip } from "@/components/ui/StatusChip";
import { ROW_TITLE } from "@/components/ui/styles";
import type { LibraryRow } from "@/lib/library-rows";

/** A book in a row: its cover, title, and authors. Phones have no room for a status column, so it goes here. */
export function BookLink({ book }: { book: LibraryRow }) {
    return (
        <Link href={`/books/${book.bookId}`} className="group flex min-w-0 flex-1 items-center gap-4">
            <BookCover book={book} size="table" />
            <span className="flex min-w-0 flex-col items-start gap-1">
                <span className={`line-clamp-2 max-w-full group-hover:underline ${ROW_TITLE}`}>{book.title}</span>
                <span className="line-clamp-1 max-w-full wrap-anywhere text-brand-soft">{book.authors.join(", ") || "Unknown author"}</span>
                {book.status !== null ? <StatusChip status={book.status} className="sm:hidden" /> : null}
            </span>
        </Link>
    );
}
