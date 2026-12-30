import { beforeEach, describe, expect, it } from "vitest";
import { setOnList, setRating, setStatus } from "@/app/actions/library";
import { updateList } from "@/app/actions/lists";
import { FakeHardcover } from "@/test/fake-hardcover";
import { entry, listBookIds, localId, openConflicts, outbox, syncOk } from "@/test/helpers";
import { enablePush } from "./push";
import { discardOutboxRow, getSyncQueue, resolveConflictRow, retryOutboxRow } from "./queue";

const rejected = () => Response.json({ data: { update_user_book: { id: null, error: "nope" } } });
const listRejected = () => Response.json({ data: { insert_list_book: { id: null } } });

let hardcover: FakeHardcover;

beforeEach(async () => {
    hardcover = new FakeHardcover();
    hardcover.addUserBook(1, { status_id: 1, rating: 2 });
    hardcover.addList(50);
    enablePush();
    await syncOk();
});

describe("discard", () => {
    it("puts a book back the way Hardcover has it", async () => {
        await setStatus(entry(1).id, 3);
        await setRating(entry(1).id, 5);
        discardOutboxRow(outbox()[0].id);
        expect(entry(1)).toMatchObject({ status: 1, rating: 2 });
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
    });

    it("goes back to what was just sent, not to what came before it", async () => {
        await setRating(entry(1).id, 4);
        await syncOk();
        await setRating(entry(1).id, 5);
        discardOutboxRow(outbox()[0].id);
        expect(entry(1).rating).toBe(4);
    });

    it("undoes a list add", async () => {
        await setOnList(entry(1).bookId, localId("list", 50), true);
        discardOutboxRow(outbox()[0].id);
        expect(listBookIds(50)).toEqual([]);
    });
});

describe("conflicts", () => {
    beforeEach(async () => {
        await setStatus(entry(1).id, 3);
        hardcover.editUserBook(1, { status_id: 5 });
        await syncOk();
        expect(openConflicts()).toHaveLength(1);
    });

    it("keep mine sends our value on the next sync", async () => {
        resolveConflictRow(openConflicts()[0].id, "local");
        await syncOk();
        expect(hardcover.userBooks.get(1)?.status_id).toBe(3);
        expect(openConflicts()).toHaveLength(0);
    });

    it("keep theirs takes Hardcover's value and sends nothing", async () => {
        resolveConflictRow(openConflicts()[0].id, "remote");
        expect(entry(1).status).toBe(5);
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(openConflicts()).toHaveLength(0);
    });

    it("stays open, without piling up, until it's resolved", async () => {
        hardcover.editUserBook(1, { rating: 3 });
        await syncOk();
        expect(openConflicts()).toHaveLength(1);
        expect(entry(1)).toMatchObject({ status: 3, rating: 3 });
    });

    it("keep mine settles it even after editing the field again", async () => {
        await setStatus(entry(1).id, 4);
        resolveConflictRow(openConflicts()[0].id, "local");
        await syncOk();
        expect(openConflicts()).toHaveLength(0);
        expect(hardcover.userBooks.get(1)?.status_id).toBe(4);
    });
});

describe("list conflicts", () => {
    it("keep mine settles it even after renaming again", async () => {
        const listId = localId("list", 50);
        const rename = (name: string) => updateList(listId, { name, description: "", ranked: false });
        await rename("Mine");
        hardcover.lists.get(50)!.name = "Theirs";
        await syncOk();
        await rename("Mine again");
        resolveConflictRow(openConflicts()[0].id, "local");
        await syncOk();
        expect(openConflicts()).toHaveLength(0);
        expect(hardcover.lists.get(50)?.name).toBe("Mine again");
    });
});

describe("changes that failed five times", () => {
    it("can be retried", async () => {
        await setStatus(entry(1).id, 3);
        hardcover.fail("UpdateUserBook", rejected);
        for (let i = 0; i < 5; i++) await syncOk();
        expect(getSyncQueue().failed).toHaveLength(1);

        hardcover.recover();
        retryOutboxRow(outbox("failed")[0].id);
        await syncOk();
        expect(hardcover.userBooks.get(1)?.status_id).toBe(3);
    });

    it("keep the local edit when Hardcover changes something else on the book", async () => {
        await setStatus(entry(1).id, 3);
        hardcover.fail("UpdateUserBook", rejected);
        for (let i = 0; i < 5; i++) await syncOk();
        hardcover.editUserBook(1, { rating: 4 });
        await syncOk();
        expect(entry(1).status).toBe(3);
    });

    it("go back in line, without a conflict, when the field is edited again", async () => {
        await setStatus(entry(1).id, 3);
        hardcover.fail("UpdateUserBook", rejected);
        for (let i = 0; i < 5; i++) await syncOk();
        hardcover.recover();
        await setStatus(entry(1).id, 4);
        expect(outbox()).toMatchObject([{ attempts: 0, lastError: null, baseValues: { status: 1 } }]);
        await syncOk();
        expect(hardcover.userBooks.get(1)?.status_id).toBe(4);
        expect(openConflicts()).toHaveLength(0);
        expect(outbox("failed")).toHaveLength(0);
    });

    it("cancel out when a failed list add is taken back", async () => {
        const listId = localId("list", 50);
        await setOnList(entry(1).bookId, listId, true);
        hardcover.fail("InsertListBook", listRejected);
        for (let i = 0; i < 5; i++) await syncOk();
        await setOnList(entry(1).bookId, listId, false);
        expect(outbox()).toHaveLength(0);
        expect(outbox("failed")).toHaveLength(0);
    });

    it("keep a book on a list when Hardcover changes the list", async () => {
        await setOnList(entry(1).bookId, localId("list", 50), true);
        hardcover.fail("InsertListBook", listRejected);
        for (let i = 0; i < 5; i++) await syncOk();
        hardcover.lists.get(50)!.description = "changed";
        await syncOk();
        expect(listBookIds(50)).toEqual([1001]);
    });
});
