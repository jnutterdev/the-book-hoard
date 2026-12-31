import Image from "next/image";
import Link from "next/link";
import { CARD, LINK, PRIMARY } from "@/components/ui/styles";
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
        <Link href={`/books/${bookId}`} className={`shrink-0 text-sm font-bold ${LINK}`}>
            In your library
        </Link>
    );
}

export function SearchResults({ results, disabled, onAdd }: Props) {
    if (results.inLibrary.length === 0 && results.found.length === 0) {
        return <p className="text-brand-muted">Hardcover doesn&rsquo;t have a match. Check the spelling, or type it in.</p>;
    }
    return (
        <ul aria-label="Search results" className={`flex flex-col gap-4 p-4 ${CARD}`}>
            {results.inLibrary.map((book) => (
                <li key={book.bookId} className="flex items-center gap-4">
                    <div className="min-w-0 flex-1">
                        <p className="font-bold">{book.title}</p>
                        <p className="text-sm text-brand-muted">{byline(book.authors)}</p>
                    </div>
                    <InLibraryLink bookId={book.bookId} />
                </li>
            ))}
            {results.found.map((book) => (
                <li key={book.hcBookId} className="flex items-center gap-4">
                    {book.imageUrl ? (
                        <Image src={book.imageUrl} alt="" width={48} height={72} className="h-18 w-12 shrink-0 object-cover" />
                    ) : (
                        <div className="h-18 w-12 shrink-0 bg-brand-line" />
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="font-bold">{book.title}</p>
                        <p className="text-sm text-brand-muted">{byline(book.authors, book.year)}</p>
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
