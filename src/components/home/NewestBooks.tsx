import Link from "next/link";
import { connection } from "next/server";
import { BookCover } from "@/components/ui/BookCover";
import { LINK, SECTION_TITLE } from "@/components/ui/styles";
import { recentlyAdded } from "@/lib/library-rows";

const COUNT = 12;

/** A sideways strip of the newest books in the hoard. */
export async function NewestBooks() {
    await connection();
    const books = recentlyAdded(COUNT);
    if (books.length === 0) return null;

    return (
        <section className="flex flex-col gap-3 border border-brand-line bg-brand-surface p-6">
            <div className="flex items-baseline justify-between gap-4">
                <h2 className={SECTION_TITLE}>Newly hoarded</h2>
                <Link href="/library" className={`text-sm font-bold ${LINK}`}>
                    See all →
                </Link>
            </div>
            <ul
                aria-label="Newly added books"
                tabIndex={0}
                className="-mx-2 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-2 px-2 pb-3 focus-visible:outline-2 focus-visible:outline-brand-accent"
            >
                {books.map((book) => (
                    <li key={book.id} className="w-24 shrink-0 snap-start">
                        <Link href={`/books/${book.bookId}`} className="group flex flex-col gap-2">
                            <BookCover book={book} size="strip" className="shadow-md transition motion-safe:group-hover:-translate-y-1" />
                            <span className="line-clamp-2 text-xs font-bold group-hover:text-brand-accent">{book.title}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function NewestBooksFallback() {
    return <div className="h-60 border border-brand-line bg-brand-surface" />;
}
