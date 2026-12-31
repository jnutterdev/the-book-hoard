import Link from "next/link";
import { MatchCover } from "@/components/ui/MatchCover";
import { CARD, LINK, PRIMARY, ROW_TITLE } from "@/components/ui/styles";
import type { BookSearch, FoundBook } from "@/lib/add-book";

interface Props {
    results: BookSearch;
    disabled: boolean;
    onAdd: (book: FoundBook) => void;
}

function byline(authors: string[], year: number | null = null): string {
    return [authors.join(", ") || "Unknown author", year].filter(Boolean).join(" · ");
}

function InLibraryLink({ bookId }: { bookId: string }) {
    return (
        <Link href={`/books/${bookId}`} className={`shrink-0 font-semibold ${LINK}`}>
            In your library
        </Link>
    );
}

export function SearchResults({ results, disabled, onAdd }: Props) {
    if (results.inLibrary.length === 0 && results.found.length === 0) {
        return <p className="text-brand-muted">Hardcover doesn&rsquo;t have a match. Check the spelling, or type it in.</p>;
    }
    return (
        <ul aria-label="Search results" className={`flex flex-col divide-y divide-brand-line px-5 ${CARD}`}>
            {results.inLibrary.map((book) => (
                <li key={book.bookId} className="flex items-center gap-4 py-4">
                    <div className="min-w-0 flex-1">
                        <p className={ROW_TITLE}>{book.title}</p>
                        <p className="text-brand-soft">{byline(book.authors)}</p>
                    </div>
                    <InLibraryLink bookId={book.bookId} />
                </li>
            ))}
            {results.found.map((book) => (
                <li key={book.hcBookId} className="flex items-center gap-4 py-4">
                    <MatchCover url={book.imageUrl} />
                    <div className="min-w-0 flex-1">
                        <p className={ROW_TITLE}>{book.title}</p>
                        <p className="text-brand-soft">{byline(book.authors, book.year)}</p>
                    </div>
                    {book.libraryBookId ? (
                        <InLibraryLink bookId={book.libraryBookId} />
                    ) : (
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onAdd(book)}
                            aria-label={`Add ${book.title}`}
                            className={PRIMARY}
                        >
                            Add
                        </button>
                    )}
                </li>
            ))}
        </ul>
    );
}
