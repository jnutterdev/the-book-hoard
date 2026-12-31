import { vi } from "vitest";
import type { HcEditionWithBook } from "@/lib/hardcover/lookup";
import type { HcBook, HcList, HcUserBook } from "@/lib/hardcover/library";

type Variables = Record<string, unknown>;

export interface Mutation {
    name: string;
    variables: Variables;
}

const MUTATIONS = new Set(["UpdateUserBook", "InsertUserBook", "UpdateList", "InsertListBook", "DeleteListBook"]);

function makeBook(id: number): HcBook {
    return {
        id,
        slug: `book-${id}`,
        title: `Book ${id}`,
        subtitle: null,
        description: null,
        pages: 300,
        release_date: "2001-01-01",
        cached_image: null,
        cached_contributors: [{ author: { name: `Author ${id}` } }],
    };
}

/** Rewrites a review the way the real Hardcover did when this was checked in December 2026. */
function tidyReview(text: string): string {
    return text
        .replace(/"([^"]*)"/g, "“$1”")
        .replace(/'/g, "’")
        .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "_$1_");
}

/**
 * An in-memory Hardcover that answers the queries and mutations sync uses, and
 * keeps what's written to it. Like the real one, it tidies review formatting,
 * won't empty a review, and ignores null for private notes.
 */
export class FakeHardcover {
    /** Whose key it is. Swap it to act like someone put the wrong key in. */
    user = { id: 1, username: "tester" };
    readonly userBooks = new Map<number, HcUserBook>();
    readonly lists = new Map<number, HcList>();
    /** The catalog: books anyone can search for, whether or not they're in the library. */
    readonly catalog = new Map<number, HcEditionWithBook>();
    /** Every write received, in order, including ones that were answered with a failure. */
    readonly mutations: Mutation[] = [];
    private readonly failures = new Map<string, () => Response>();
    /** Runs while a write is on its way, for edits made in the middle of a sync. */
    duringWrite: (() => Promise<unknown>) | null = null;
    private nextId = 9000;

    constructor() {
        vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
            const sent = this.mutations.length;
            const response = this.respond(String(init.body));
            if (this.mutations.length > sent && this.duringWrite) {
                const edit = this.duringWrite;
                this.duringWrite = null;
                await edit();
            }
            return response;
        });
    }

    /** Adds a library entry. By default its book id is the entry id plus 1000. */
    addUserBook(id: number, values: Partial<HcUserBook> = {}): HcUserBook {
        const entry: HcUserBook = {
            id,
            status_id: 1,
            rating: null,
            review_raw: null,
            owned: false,
            privacy_setting_id: 1,
            private_notes: null,
            date_added: "2026-01-01",
            updated_at: new Date().toISOString(),
            book: makeBook(id + 1000),
            edition: null,
            user_book_reads: [],
            ...values,
        };
        entry.review_markdown ??= entry.review_raw;
        this.userBooks.set(id, entry);
        return entry;
    }

    /** Adds a book to the catalog with one edition, whose id is the book id plus 5000. */
    addCatalogBook(id: number, values: Partial<HcBook> = {}, isbn13: string | null = null): void {
        this.catalog.set(id, {
            id: id + 5000,
            isbn_10: null,
            isbn_13: isbn13,
            asin: null,
            edition_format: "Paperback",
            physical_format: null,
            pages: 300,
            publisher: { name: "Test Press" },
            book: { ...makeBook(id), ...values },
        });
    }

    /** Someone changing an entry on hardcover.app. */
    editUserBook(id: number, values: Partial<HcUserBook>): void {
        const review = "review_raw" in values ? { review_markdown: values.review_raw } : {};
        Object.assign(this.require(this.userBooks, id), review, values, { updated_at: new Date().toISOString() });
    }

    addList(id: number, bookIds: number[] = [], values: Partial<HcList> = {}): HcList {
        const list: HcList = {
            id,
            name: `List ${id}`,
            slug: `list-${id}`,
            description: null,
            ranked: false,
            privacy_setting_id: 1,
            updated_at: new Date().toISOString(),
            list_books: [],
            ...values,
        };
        this.lists.set(id, list);
        for (const bookId of bookIds) this.addListBook(id, bookId);
        return list;
    }

    addListBook(listId: number, bookId: number): number {
        const list = this.require(this.lists, listId);
        const id = this.nextId++;
        list.list_books.push({ id, position: list.list_books.length + 1, date_added: "2026-01-01", book: makeBook(bookId) });
        return id;
    }

    /** Makes one operation fail until `recover` is called. */
    fail(operation: string, respond: () => Response): void {
        this.failures.set(operation, respond);
    }

    recover(): void {
        this.failures.clear();
    }

    private respond(body: string): Response {
        const { query, variables = {} } = JSON.parse(body) as { query: string; variables?: Variables };
        const name = /(?:query|mutation)\s+(\w+)/.exec(query)?.[1] ?? "unnamed";
        if (MUTATIONS.has(name)) this.mutations.push({ name, variables });
        const failure = this.failures.get(name);
        if (failure) return failure();
        return Response.json({ data: this.answer(name, variables) });
    }

    private answer(name: string, variables: Variables): unknown {
        const id = Number(variables.id);
        const object = (variables.object ?? {}) as Variables;
        switch (name) {
            case "Me":
                return { me: [this.user] };
            case "LibraryPage": {
                const where = variables.where as { updated_at?: { _gt: string } };
                const since = where.updated_at ? Date.parse(where.updated_at._gt) : null;
                const rows = [...this.userBooks.values()].filter(
                    (entry) => since === null || Date.parse(entry.updated_at ?? "") > since,
                );
                return { user_books: this.page(rows, variables) };
            }
            case "ListsPage":
                return { lists: this.page([...this.lists.values()], variables) };
            case "BooksById":
                return {
                    books: (variables.ids as number[]).flatMap((bookId) => this.catalog.get(bookId)?.book ?? []),
                };
            case "Editions": {
                const [[column, { _in: wanted }]] = Object.entries(variables.where as Record<string, { _in: unknown[] }>);
                return {
                    editions: [...this.catalog.values()].filter((edition) =>
                        wanted.includes(edition[column as keyof HcEditionWithBook]),
                    ),
                };
            }
            case "SearchBooks": {
                const words = String(variables.query).toLowerCase();
                const hits = [...this.catalog.values()]
                    .filter(({ book }) => words.includes(book.title.toLowerCase()))
                    .map(({ book }) => ({
                        document: {
                            id: String(book.id),
                            title: book.title,
                            author_names: (book.cached_contributors ?? []).map((c) => c.author?.name ?? ""),
                        },
                    }));
                return { search: { results: { hits } } };
            }
            case "UserBookForBook":
                return { user_books: [...this.userBooks.values()].filter((entry) => entry.book.id === variables.bookId) };
            case "UpdateUserBook": {
                const { review_markdown: text, private_notes: notes, ...rest } = object;
                const review = text ? tidyReview(String(text)) : null;
                this.editUserBook(id, {
                    ...rest,
                    ...(review ? { review_raw: review.replace(/\*\*|_/g, ""), review_markdown: review } : {}),
                    ...(typeof notes === "string" ? { private_notes: notes } : {}),
                } as Partial<HcUserBook>);
                return { update_user_book: { id, error: null } };
            }
            case "InsertUserBook": {
                const newId = this.nextId++;
                this.addUserBook(newId, {
                    book: makeBook(Number(object.book_id)),
                    status_id: object.status_id as number,
                    rating: object.rating as number | null,
                });
                return { insert_user_book: { id: newId, error: null } };
            }
            case "UpdateList":
                Object.assign(this.require(this.lists, id), object);
                return { update_list: { id, errors: null } };
            case "InsertListBook":
                return { insert_list_book: { id: this.addListBook(Number(object.list_id), Number(object.book_id)) } };
            case "DeleteListBook":
                for (const list of this.lists.values()) {
                    list.list_books = list.list_books.filter((item) => item.id !== id);
                }
                return { delete_list_book: { id } };
            default:
                throw new Error(`FakeHardcover doesn't handle ${name}`);
        }
    }

    private page<T>(rows: T[], { limit, offset }: Variables): T[] {
        return rows.slice(Number(offset), Number(offset) + Number(limit));
    }

    private require<T>(map: Map<number, T>, id: number): T {
        const found = map.get(id);
        if (!found) throw new Error(`FakeHardcover has nothing with id ${id}`);
        return found;
    }
}
