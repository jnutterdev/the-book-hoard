import { beforeEach, describe, expect, it } from "vitest";
import { setOnList, setRating, setStatus } from "@/app/actions/library";
import { updateList } from "@/app/actions/lists";
import { db } from "@/db/client";
import { enqueue } from "@/lib/outbox";
import { FakeHardcover } from "@/test/fake-hardcover";
import { addLocalOnlyBook, entry, listBookIds, listRow, localId, openConflicts, outbox, sync, syncOk } from "@/test/helpers";
import { enablePush } from "./push";

const serverError = () => new Response("down", { status: 500 });
const rejected = () => Response.json({ data: { update_user_book: { id: null, error: "nope" } } });

let hardcover: FakeHardcover;

beforeEach(() => {
    hardcover = new FakeHardcover();
});

describe("before sending is turned on", () => {
    it("keeps edits queued and sends nothing", async () => {
        hardcover.addUserBook(1);
        await syncOk();
        await setStatus(entry(1).id, 3);
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(outbox()).toHaveLength(1);
        expect(entry(1).status).toBe(3);
    });
});

describe("library edits", () => {
    beforeEach(async () => {
        enablePush();
        hardcover.addUserBook(1, { status_id: 1, rating: null });
        await syncOk();
    });

    it("sends a field only we changed", async () => {
        await setStatus(entry(1).id, 3);
        await setRating(entry(1).id, 4.5);
        const { stats } = await syncOk();
        expect(hardcover.mutations).toEqual([
            { name: "UpdateUserBook", variables: { id: 1, object: { status_id: 3, rating: 4.5 } } },
        ]);
        expect(stats.pushed).toBe(1);
        expect(outbox()).toHaveLength(0);
    });

    it("doesn't send the same edit twice", async () => {
        await setStatus(entry(1).id, 3);
        await syncOk();
        await syncOk();
        expect(hardcover.mutations).toHaveLength(1);
        expect(entry(1).status).toBe(3);
        expect(openConflicts()).toHaveLength(0);
    });

    it("opens a conflict instead of overwriting a field Hardcover also changed", async () => {
        await setStatus(entry(1).id, 3);
        hardcover.editUserBook(1, { status_id: 5 });
        const { stats } = await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(stats.conflicts).toBe(1);
        expect(openConflicts()).toMatchObject([{ field: "status", localValue: 3, remoteValue: 5, baseValue: 1 }]);
        expect(entry(1).status).toBe(3);
    });

    it("sends the fields that don't conflict", async () => {
        await setStatus(entry(1).id, 3);
        await setRating(entry(1).id, 4);
        hardcover.editUserBook(1, { status_id: 5 });
        await syncOk();
        expect(hardcover.mutations).toEqual([{ name: "UpdateUserBook", variables: { id: 1, object: { rating: 4 } } }]);
        expect(openConflicts()).toHaveLength(1);
    });

    it("sends nothing when both sides made the same change", async () => {
        await setRating(entry(1).id, 4);
        hardcover.editUserBook(1, { rating: "4.0" });
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(openConflicts()).toHaveLength(0);
        expect(outbox()).toHaveLength(0);
    });
});

describe("failures", () => {
    beforeEach(async () => {
        enablePush();
        hardcover.addUserBook(1);
        await syncOk();
        await setStatus(entry(1).id, 3);
    });

    it("gives up on a change after five rejections", async () => {
        hardcover.fail("UpdateUserBook", rejected);
        for (let i = 0; i < 4; i++) await syncOk();
        expect(outbox()).toMatchObject([{ attempts: 4, lastError: "nope" }]);
        await syncOk();
        expect(outbox()).toHaveLength(0);
        expect(outbox("failed")).toMatchObject([{ attempts: 5 }]);
        await syncOk();
        expect(hardcover.mutations).toHaveLength(5);
    });

    it.each([
        ["rate limiting", "rate_limited", () => new Response("", { status: 429, headers: { "retry-after": "1" } })],
        ["a rejected key", "unauthorized", () => new Response("", { status: 401 })],
        [
            "a network error",
            "network",
            () => {
                throw new TypeError("fetch failed");
            },
        ],
    ])("stops on %s without using up an attempt", async (_label, kind, respond) => {
        hardcover.fail("UpdateUserBook", respond);
        expect(await sync()).toMatchObject({ status: "failed", detail: { kind } });
        expect(outbox()).toMatchObject([{ attempts: 0 }]);

        hardcover.recover();
        await syncOk();
        expect(hardcover.userBooks.get(1)?.status_id).toBe(3);
    });

    it("retries a server error within the same sync", async () => {
        hardcover.fail("UpdateUserBook", serverError);
        await syncOk();
        expect(hardcover.mutations).toHaveLength(4);
        expect(outbox()).toMatchObject([{ attempts: 1 }]);
    });
});

describe("lists", () => {
    beforeEach(async () => {
        enablePush();
        hardcover.addUserBook(1);
        hardcover.addUserBook(2);
        hardcover.addList(50, [1001]);
        await syncOk();
    });

    it("sends adds and removals, and stays in step afterwards", async () => {
        await setOnList(entry(2).bookId, localId("list", 50), true);
        await setOnList(entry(1).bookId, localId("list", 50), false);
        await syncOk();
        expect(hardcover.mutations.map((mutation) => mutation.name).sort()).toEqual(["DeleteListBook", "InsertListBook"]);
        await syncOk();
        expect(listBookIds(50)).toEqual([1002]);
        expect(hardcover.mutations).toHaveLength(2);
    });

    it("doesn't add a book Hardcover already put on the list", async () => {
        await setOnList(entry(2).bookId, localId("list", 50), true);
        hardcover.addListBook(50, 1002);
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
    });

    it("sends a rename, but not over someone else's", async () => {
        const fields = { description: "", ranked: false };
        await updateList(localId("list", 50), { ...fields, name: "Mine" });
        await syncOk();
        expect(hardcover.lists.get(50)?.name).toBe("Mine");

        await syncOk();
        await updateList(localId("list", 50), { ...fields, name: "Mine again" });
        hardcover.lists.get(50)!.name = "Theirs";
        await syncOk();
        expect(hardcover.lists.get(50)?.name).toBe("Theirs");
        expect(listRow(50).name).toBe("Mine again");
        expect(openConflicts()).toMatchObject([{ entityType: "list", field: "name" }]);
    });
});

describe("here-only books", () => {
    it("never sends edits or list changes", async () => {
        enablePush();
        hardcover.addList(50);
        await syncOk();
        const { bookId, entryId } = addLocalOnlyBook();
        await setStatus(entryId, 3);
        await setOnList(bookId, localId("list", 50), true);
        // A stray row, as if something queued it by mistake.
        db.transaction((tx) => enqueue(tx, "library_entry", entryId, "create"));
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(outbox()).toHaveLength(0);
    });
});
