import { desc } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { setHidden, setOnList, setRating } from "@/app/actions/library";
import { db } from "@/db/client";
import { syncRuns } from "@/db/schema";
import { FakeHardcover } from "@/test/fake-hardcover";
import { entry, listBookIds, localId, sync, syncOk } from "@/test/helpers";
import { runPull } from "./pull";

const serverError = () => new Response("down", { status: 500 });

let hardcover: FakeHardcover;

beforeEach(() => {
    hardcover = new FakeHardcover();
});

function lastRun(): typeof syncRuns.$inferSelect {
    const run = db.select().from(syncRuns).orderBy(desc(syncRuns.startedAt)).get();
    if (!run) throw new Error("No sync has run");
    return run;
}

function addBooks(count: number): void {
    for (let id = 1; id <= count; id++) hardcover.addUserBook(id);
}

describe("pulling", () => {
    it("brings in books and lists, then only what changed", async () => {
        addBooks(3);
        hardcover.addList(50, [1002, 1001]);
        const first = await syncOk();
        expect(first).toMatchObject({ kind: "full", stats: { booksChanged: 3, listsChanged: 1 } });
        expect(listBookIds(50)).toEqual([1002, 1001]);

        hardcover.editUserBook(2, { rating: "3.5" });
        const second = await syncOk();
        expect(second).toMatchObject({ kind: "incremental", stats: { booksChanged: 1, listsChanged: 0 } });
        expect(entry(2).rating).toBe(3.5);
    });

    it("reads every page", async () => {
        addBooks(201);
        expect((await syncOk()).stats.booksChanged).toBe(201);
    });

    it("keeps fields with unsent edits and updates the rest", async () => {
        addBooks(1);
        await syncOk();
        await setRating(entry(1).id, 5);
        hardcover.editUserBook(1, { rating: 2, status_id: 3 });
        await syncOk();
        expect(entry(1)).toMatchObject({ rating: 5, status: 3 });
    });

    it("keeps unsent list adds and removals", async () => {
        addBooks(3);
        hardcover.addList(50, [1001]);
        await syncOk();
        const listId = localId("list", 50);
        await setOnList(entry(1).bookId, listId, false);
        await setOnList(entry(2).bookId, listId, true);
        hardcover.addListBook(50, 1003);
        await syncOk();
        expect(listBookIds(50).sort()).toEqual([1002, 1003]);
    });

    it("leaves hidden books hidden", async () => {
        addBooks(1);
        await syncOk();
        await setHidden(entry(1).id, true);
        hardcover.editUserBook(1, { rating: 1 });
        await syncOk();
        expect(entry(1)).toMatchObject({ rating: 1, hiddenAt: expect.any(String) });
    });

    it("won't run twice at once", async () => {
        const [first, second] = await Promise.all([sync(), runPull({ trigger: "auto" })]);
        expect([first.status, second.status].sort()).toEqual(["busy", "ok"]);
    });
});

describe("the sync cursor", () => {
    it("only moves when a sync succeeds", async () => {
        addBooks(2);
        await syncOk();
        const before = lastRun().cursor;
        expect(before).not.toBeNull();

        hardcover.editUserBook(1, { rating: 4 });
        hardcover.fail("ListsPage", serverError);
        expect((await sync()).status).toBe("failed");
        expect(lastRun().cursor).toBeNull();

        hardcover.recover();
        await syncOk();
        expect(Date.parse(lastRun().cursor ?? "")).toBeGreaterThan(Date.parse(before ?? ""));
        expect(entry(1).rating).toBe(4);
    });
});

describe("the deletion guard", () => {
    /** Ten books on a list, five of which then leave it. */
    async function removeHalfTheList(): Promise<void> {
        addBooks(10);
        hardcover.addList(50, [1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010]);
        await syncOk();
        hardcover.lists.get(50)!.list_books.splice(0, 5);
    }

    it("stops a large removal and leaves everything in place", async () => {
        await removeHalfTheList();
        expect(await sync()).toMatchObject({ status: "failed", detail: { wouldRemove: { listItems: 5 } } });
        expect(listBookIds(50)).toHaveLength(10);
    });

    it("lets it through once confirmed", async () => {
        await removeHalfTheList();
        expect((await sync({ confirmDeletions: true })).status).toBe("ok");
        expect(listBookIds(50)).toHaveLength(5);
    });

    it("lets a small removal through", async () => {
        addBooks(10);
        hardcover.addList(50, [1001, 1002, 1003]);
        await syncOk();
        hardcover.lists.get(50)!.list_books.pop();
        await syncOk();
        expect(listBookIds(50)).toEqual([1001, 1002]);
    });

    it("covers books missing from a full sync", async () => {
        addBooks(10);
        await syncOk();
        // Full syncs run once a day.
        db.delete(syncRuns).run();
        for (let id = 1; id <= 5; id++) hardcover.userBooks.delete(id);
        expect(await sync()).toMatchObject({ status: "failed", detail: { wouldRemove: { books: 5 } } });
        expect(entry(1).deletedAt).toBeNull();
    });
});
