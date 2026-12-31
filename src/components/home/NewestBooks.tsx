import Link from "next/link";
import { connection } from "next/server";
import { Band } from "@/components/ui/Band";
import { BookCover } from "@/components/ui/BookCover";
import { BAND_LINK, BAND_TITLE } from "@/components/ui/styles";
import { recentlyAdded, type LibraryRow } from "@/lib/library-rows";

const COUNT = 12;

/** A sideways strip of the newest books in the hoard. */
export async function NewestBooks() {
    await connection();
    const books = recentlyAdded(COUNT);
    return books.length === 0 ? null : <BookStrip books={books} />;
}

export function BookStrip({ books }: { books: LibraryRow[] }) {
    return (
        <Band tone="forest" fade className="flex flex-col gap-6 pt-14">
            <div className="gutter flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                <h2 className={BAND_TITLE}>Newly hoarded</h2>
                <Link href="/library" className={`flex min-h-11 items-center ${BAND_LINK}`}>
                    See all
                </Link>
            </div>
            <ul
                aria-label="Newly added books"
                tabIndex={0}
                className="gutter flex snap-x gap-5 overflow-x-auto pt-2 pb-5 [scrollbar-color:var(--color-brand-sand)_transparent] [scrollbar-width:thin] focus-visible:-outline-offset-3"
            >
                {books.map((book) => (
                    <li key={book.id} className="w-44 shrink-0 snap-start">
                        <Link href={`/books/${book.bookId}`} className="group flex flex-col gap-3">
                            <BookCover
                                book={book}
                                size="strip"
                                className="transition-transform motion-safe:group-hover:-translate-y-1"
                            />
                            <span className="line-clamp-2 font-semibold group-hover:underline">{book.title}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </Band>
    );
}

export function NewestBooksFallback() {
    return (
        <Band tone="forest" fade className="gutter min-h-105 pt-14">
            <p className={BAND_TITLE}>Newly hoarded</p>
        </Band>
    );
}
