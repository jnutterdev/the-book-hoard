const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

/** "246 books, last added Nov 28, 2026" */
export function listFacts({ count, lastAddedAt }: { count: number; lastAddedAt: string | null }): string {
    const books = `${count} ${count === 1 ? "book" : "books"}`;
    return lastAddedAt ? `${books}, last added ${DATE.format(new Date(lastAddedAt))}` : books;
}
