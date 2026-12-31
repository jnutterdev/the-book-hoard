import { and, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addHardcoverBook, addTypedBook, findBook, findDetails, type TypedInput } from "@/app/actions/add-book";
import { db } from "@/db/client";
import { books, editions, libraryEntries, listItems } from "@/db/schema";
import type { AddResult } from "@/lib/add-book";
import { enablePush } from "@/lib/sync/push";
import { FakeHardcover } from "@/test/fake-hardcover";
import { addLocalOnlyBook, listBookIds, localId, outbox, syncOk } from "@/test/helpers";

const ISBN = "9780441172719";
const OPTIONS = { status: 1, owned: false, allowSimilar: false };

let hardcover: FakeHardcover;

beforeEach(() => {
    hardcover = new FakeHardcover();
    hardcover.addCatalogBook(50, { title: "Dune", cached_contributors: [{ author: { name: "Frank Herbert" } }] }, ISBN);
});

function typed(values: Partial<TypedInput> = {}): TypedInput {
    const blank = { title: "Zine", subtitle: "", authors: "", isbn: "", publisher: "", year: "", pages: "", coverUrl: null };
    return { ...blank, ...OPTIONS, ...values };
}

async function ok<T>(result: Promise<{ ok: true; data: T } | { ok: false; error: string }>): Promise<T> {
    const settled = await result;
    if (!settled.ok) throw new Error(settled.error);
    return settled.data;
}

function added(result: AddResult): Extract<AddResult, { kind: "added" }> {
    if (result.kind !== "added") throw new Error(`Not added: ${JSON.stringify(result)}`);
    return result;
}

function entries(bookId: string) {
    return db
        .select()
        .from(libraryEntries)
        .where(and(eq(libraryEntries.bookId, bookId), isNull(libraryEntries.deletedAt)))
        .all();
}

const pick = (values = {}) => addHardcoverBook({ hcBookId: 50, hcEditionId: 5050, ...OPTIONS, ...values });

describe("looking a book up", () => {
    it("finds it by ISBN, with or without dashes", async () => {
        for (const query of [ISBN, "978-0-441-17271-9", "0441172717"]) {
            const { found } = await ok(findBook({ query, author: "" }));
            expect(found).toMatchObject([{ hcBookId: 50, hcEditionId: 5050, title: "Dune", libraryBookId: null }]);
        }
    });

    it("finds it by title and author", async () => {
        const { found } = await ok(findBook({ query: "Dune", author: "Frank Herbert" }));
        expect(found).toMatchObject([{ hcBookId: 50, authors: ["Frank Herbert"] }]);
    });

    it("catches a mistyped ISBN", async () => {
        expect(await findBook({ query: "9780441172718", author: "" })).toMatchObject({ ok: false });
    });

    it("marks books already in the library", async () => {
        const { bookId } = added(await ok(pick()));
        expect((await ok(findBook({ query: "Dune", author: "" }))).found[0]?.libraryBookId).toBe(bookId);
        expect((await ok(findBook({ query: ISBN, author: "" }))).inLibrary).toMatchObject([{ bookId }]);
    });

    it("finds books kept here only", async () => {
        const { bookId } = addLocalOnlyBook();
        expect((await ok(findBook({ query: "here only", author: "" }))).inLibrary).toMatchObject([{ bookId }]);
    });
});

describe("adding a book Hardcover has", () => {
    it("saves the status and edition, and sends it on the next sync", async () => {
        enablePush();
        await syncOk();
        const { bookId } = added(await ok(pick({ status: 3 })));
        expect(entries(bookId)).toMatchObject([{ status: 3, owned: false }]);
        expect(hardcover.mutations).toEqual([]);

        await syncOk();
        expect(hardcover.mutations).toMatchObject([
            { name: "InsertUserBook", variables: { object: { book_id: 50, edition_id: 5050, status_id: 3 } } },
        ]);
        expect(entries(bookId)).toHaveLength(1);
        expect(outbox()).toHaveLength(0);
    });

    it("waits when sending is turned off", async () => {
        added(await ok(pick()));
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(outbox()).toHaveLength(1);
    });

    it("puts an owned copy on the Owned list", async () => {
        enablePush();
        hardcover.addList(7, [], { slug: "owned", name: "Owned" });
        await syncOk();
        added(await ok(pick({ owned: true })));
        expect(listBookIds(7)).toEqual([50]);
        await syncOk();
        expect(hardcover.mutations.map((mutation) => mutation.name).sort()).toEqual(["InsertListBook", "InsertUserBook"]);
    });

    it("keeps owned from a list when only a status is added", async () => {
        hardcover.addList(7, [50], { slug: "owned", name: "Owned" });
        await syncOk();
        const { bookId } = added(await ok(pick()));
        expect(bookId).toBe(localId("book", 50));
        expect(entries(bookId)).toMatchObject([{ owned: true }]);
    });

    it("doesn't add it twice, even when asked to allow similar books", async () => {
        const { bookId } = added(await ok(pick()));
        expect(await ok(pick({ allowSimilar: true }))).toMatchObject({ kind: "duplicate", certain: true, book: { bookId } });
        expect(entries(bookId)).toHaveLength(1);
        expect(outbox()).toHaveLength(1);
    });

    it("adds it once on a double click", async () => {
        const results = await Promise.all([pick(), pick()]);
        expect(results.map((result) => result.ok && result.data.kind).sort()).toEqual(["added", "duplicate"]);
    });
});

describe("typing a book in", () => {
    it("needs only a title, and never sends it", async () => {
        enablePush();
        hardcover.addList(7, [], { slug: "owned", name: "Owned" });
        await syncOk();
        const result = added(await ok(addTypedBook(typed({ owned: true }))));
        expect(result.localOnly).toBe(true);
        expect(db.select().from(listItems).where(eq(listItems.bookId, result.bookId)).all()).toHaveLength(1);
        expect(outbox()).toHaveLength(0);
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(entries(result.bookId)).toMatchObject([{ status: 1, owned: true }]);
    });

    it("saves every detail", async () => {
        const { bookId } = added(
            await ok(addTypedBook(typed({ authors: "Ann Lee, Bo Diaz", isbn: "0-441-17271-7", publisher: "Me", year: "1999", pages: "48" }))),
        );
        expect(db.select().from(books).where(eq(books.id, bookId)).get()).toMatchObject({
            authors: ["Ann Lee", "Bo Diaz"],
            firstPublished: "1999",
            localOnly: true,
        });
        expect(db.select().from(editions).where(eq(editions.bookId, bookId)).get()).toMatchObject({
            isbn13: ISBN,
            isbn10: "0441172717",
            publisher: "Me",
            pages: 48,
        });
    });

    it("rejects a blank title, a bad year, a bad ISBN, and an outside cover", async () => {
        for (const bad of [{ title: "  " }, { year: "99" }, { isbn: "123" }, { coverUrl: "https://example.com/a.jpg" }]) {
            expect(await addTypedBook(typed(bad))).toMatchObject({ ok: false });
        }
        expect(db.select().from(books).all()).toHaveLength(0);
    });

    it("stops at the same ISBN", async () => {
        const { bookId } = added(await ok(pick()));
        const again = await ok(addTypedBook(typed({ title: "Other", isbn: ISBN, allowSimilar: true })));
        expect(again).toMatchObject({ kind: "duplicate", certain: true, book: { bookId } });
    });

    it("asks before adding the same title and author, but not another volume", async () => {
        added(await ok(addTypedBook(typed({ title: "Saga: Volume 1", authors: "Ann Lee" }))));
        added(await ok(addTypedBook(typed({ title: "Saga: Volume 2", authors: "Ann Lee" }))));
        added(await ok(addTypedBook(typed({ title: "Saga: Volume 1", authors: "Bo Diaz" }))));
        const same = typed({ title: "saga, volume 1", authors: "Ann B. Lee" });
        expect(await ok(addTypedBook(same))).toMatchObject({ kind: "duplicate", certain: false });
        added(await ok(addTypedBook({ ...same, allowSimilar: true })));
    });

    it("tells apart titles and names with no Latin letters", async () => {
        const { bookId } = added(await ok(addTypedBook(typed({ title: "海辺のカフカ", authors: "村上春樹, 柴田元幸" }))));
        expect(db.select().from(books).where(eq(books.id, bookId)).get()?.authors).toHaveLength(2);
        added(await ok(addTypedBook(typed({ title: "風の歌を聴け", authors: "村上春樹" }))));
    });
});

describe("filling in from Open Library", () => {
    const answer = (payload: unknown) => {
        // Requests are spaced a second apart, which would hang on the fake clock.
        Object.assign(globalThis, { bookHoardOpenLibraryLast: 0 });
        vi.stubGlobal("fetch", async () => Response.json(payload));
    };

    it("uses the ISBN's own edition", async () => {
        answer({ [`ISBN:${ISBN}`]: { title: "Dune", authors: [{ name: "Frank Herbert" }], publish_date: "June 1990" } });
        expect(await ok(findDetails({ isbn: ISBN, title: "", author: "" }))).toMatchObject({ title: "Dune", publishDate: "1990", isbn13: ISBN });
    });

    it("leaves out edition details from a title search, and ignores a different book", async () => {
        answer({ docs: [{ title: "Dune", isbn: [ISBN], publisher: ["Ace"], first_publish_year: 1965 }] });
        expect(await ok(findDetails({ isbn: "", title: "Dune", author: "" }))).toMatchObject({ publishDate: "1965", isbn13: null, publisher: null });
        answer({ docs: [{ title: "Something else" }] });
        expect(await ok(findDetails({ isbn: "", title: "Zine", author: "" }))).toBeNull();
    });
});
