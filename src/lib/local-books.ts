import "server-only";

import { books, editions, type BookDetails } from "@/db/schema";
import { normalizeText } from "@/lib/import/normalize";
import type { Tx } from "@/lib/outbox";

/** "Loren C. Eiseley" and "Loren Eiseley" both → "loren eiseley". Names with no Latin letters stay as written. */
export function nameKey(name: string): string {
    const parts = normalizeText(name)
        .split(" ")
        .filter((part) => part.length > 1);
    return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]}` : (parts[0] ?? name.trim());
}

/** Makes a book that lives in this app only. Hardcover never hears about it. */
export function insertLocalBook(
    tx: Tx,
    details: BookDetails & { title: string },
    format: string | null,
): { bookId: string; editionId: string | null } {
    const bookId = crypto.randomUUID();
    tx.insert(books)
        .values({
            id: bookId,
            title: details.title,
            subtitle: details.subtitle,
            authors: [...new Map(details.authors.map((name) => [nameKey(name), name])).values()],
            coverUrl: details.coverUrl,
            pageCount: details.pages,
            firstPublished: details.publishDate,
            localOnly: true,
        })
        .run();
    if (!details.isbn13 && !details.isbn10 && !details.publisher && !details.pages) return { bookId, editionId: null };

    const editionId = crypto.randomUUID();
    tx.insert(editions)
        .values({
            id: editionId,
            bookId,
            isbn13: details.isbn13,
            isbn10: details.isbn10,
            publisher: details.publisher,
            pages: details.pages,
            format,
        })
        .run();
    return { bookId, editionId };
}
