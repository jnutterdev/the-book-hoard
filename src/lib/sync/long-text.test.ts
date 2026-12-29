import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { setRating, setStatus } from "@/app/actions/library";
import { updateList } from "@/app/actions/lists";
import { db } from "@/db/client";
import { libraryEntries } from "@/db/schema";
import { FakeHardcover } from "@/test/fake-hardcover";
import { addLocalOnlyBook, addUnsentBook, entry, listRow, localId, openConflicts, outbox, syncOk, writeText } from "@/test/helpers";
import { enablePush } from "./push";
import { approveOutboxRow, discardOutboxRow, getSyncQueue, resolveConflictRow } from "./queue";

let hardcover: FakeHardcover;

beforeEach(async () => {
    hardcover = new FakeHardcover();
    hardcover.addUserBook(1, { status_id: 1 });
    enablePush();
    await syncOk();
});

function approveAll(): void {
    for (const item of getSyncQueue().needsApproval) approveOutboxRow(item.id);
}

function review(entryId: string): string | null | undefined {
    return db.select().from(libraryEntries).where(eq(libraryEntries.id, entryId)).get()?.review;
}

describe("approval", () => {
    it("holds a review until it's approved, then sends it", async () => {
        writeText(entry(1).id, "review", "Loved it.");
        await syncOk();
        expect(hardcover.mutations).toEqual([]);

        approveAll();
        await syncOk();
        expect(hardcover.mutations).toEqual([
            { name: "UpdateUserBook", variables: { id: 1, object: { review_markdown: "Loved it." } } },
        ]);
    });

    it("doesn't hold up quick edits, whichever came first", async () => {
        await setRating(entry(1).id, 4);
        writeText(entry(1).id, "review", "Loved it.");
        await setStatus(entry(1).id, 3);
        await syncOk();
        expect(hardcover.mutations).toEqual([
            { name: "UpdateUserBook", variables: { id: 1, object: { rating: 4, status_id: 3 } } },
        ]);
        expect(getSyncQueue().needsApproval).toHaveLength(1);
    });

    it("is separate for a review and private notes", async () => {
        writeText(entry(1).id, "review", "Public");
        writeText(entry(1).id, "notes", "Private");
        const queue = getSyncQueue().needsApproval;
        expect(queue).toHaveLength(2);
        approveOutboxRow(queue[0].id);
        await syncOk();
        expect(hardcover.userBooks.get(1)).toMatchObject({ review_raw: "Public", private_notes: null });
    });

    it("is needed again after another edit", async () => {
        writeText(entry(1).id, "review", "Draft one");
        approveAll();
        writeText(entry(1).id, "review", "Draft two");
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(getSyncQueue().needsApproval).toHaveLength(1);
    });
});

describe("a book that isn't on Hardcover yet", () => {
    it("keeps its review, and sends it once the book is there", async () => {
        const id = addUnsentBook(7000);
        writeText(id, "review", "Early thoughts");
        approveAll();
        await syncOk();
        expect(outbox()).toMatchObject([{ attempts: 0, changedFields: ["review"] }]);
        await syncOk();
        expect(review(id)).toBe("Early thoughts");
        expect(hardcover.mutations.map((mutation) => mutation.name)).toEqual(["InsertUserBook", "UpdateUserBook"]);
        expect([...hardcover.userBooks.values()].find((row) => row.book.id === 7000)?.review_raw).toBe("Early thoughts");
    });

    it("moves its review to Hardcover's copy when the book was added there too", async () => {
        const id = addUnsentBook(7000);
        writeText(id, "review", "Mine");
        hardcover.addUserBook(70, { book: { ...hardcover.userBooks.get(1)!.book, id: 7000 } });
        await syncOk();
        expect(entry(70).id).not.toBe(id);
        expect(entry(70).review).toBe("Mine");
        approveAll();
        await syncOk();
        expect(hardcover.userBooks.get(70)?.review_raw).toBe("Mine");
    });

    it("asks when Hardcover's copy already has a different review", async () => {
        const id = addUnsentBook(7000);
        writeText(id, "review", "Mine");
        approveAll();
        hardcover.addUserBook(70, { review_raw: "Theirs", book: { ...hardcover.userBooks.get(1)!.book, id: 7000 } });
        await syncOk();
        await syncOk();
        expect(openConflicts()).toMatchObject([{ entityId: entry(70).id, localValue: "Mine", remoteValue: "Theirs" }]);
        expect(hardcover.mutations).toEqual([]);
    });

    it("keeps both reviews when each copy has an unsent one", async () => {
        const id = addUnsentBook(7000);
        writeText(id, "review", "From the import");
        hardcover.fail("InsertUserBook", () => Response.json({ data: { insert_user_book: { id: null, error: "nope" } } }));
        await syncOk();
        hardcover.addUserBook(70, { book: { ...hardcover.userBooks.get(1)!.book, id: 7000 } });
        hardcover.fail("UserBookForBook", () => Response.json({ errors: [{ message: "nope" }] }));
        await syncOk();
        writeText(entry(70).id, "review", "From the book page");
        approveAll();
        hardcover.recover();
        await syncOk();
        expect(entry(70).review).toBe("From the book page\n\nFrom the import");
        expect(getSyncQueue().needsApproval).toHaveLength(1);
        expect(hardcover.userBooks.get(70)?.review_raw).toBeNull();
    });

    it("clears a discarded review", async () => {
        const id = addUnsentBook(7000);
        writeText(id, "review", "Never mind");
        discardOutboxRow(getSyncQueue().needsApproval[0].id);
        expect(review(id)).toBeNull();
        expect(outbox()).toMatchObject([{ op: "create" }]);
    });
});

describe("conflicts", () => {
    const start = "The same long opening. ".repeat(10);

    beforeEach(async () => {
        writeText(entry(1).id, "review", `${start}Mine`);
        approveAll();
        hardcover.editUserBook(1, { review_raw: `${start}Theirs` });
        await syncOk();
    });

    it("show both reviews in full", () => {
        expect(getSyncQueue().conflicts).toMatchObject([{ mine: `${start}Mine`, theirs: `${start}Theirs`, long: true }]);
    });

    it("keep mine sends it without asking for approval again", async () => {
        resolveConflictRow(openConflicts()[0].id, "local");
        await syncOk();
        expect(hardcover.userBooks.get(1)?.review_raw).toBe(`${start}Mine`);
    });

    it("keep mine still asks if the review changed since", async () => {
        writeText(entry(1).id, "review", "Rewritten");
        resolveConflictRow(openConflicts()[0].id, "local");
        await syncOk();
        expect(hardcover.mutations).toEqual([]);
        expect(getSyncQueue().needsApproval).toMatchObject([{ text: "Rewritten" }]);
    });
});

describe("edits made while a change is being sent", () => {
    it("keeps the newer rating and sends it next time", async () => {
        await setRating(entry(1).id, 3);
        hardcover.duringWrite = () => setRating(entry(1).id, 5);
        await syncOk();
        await syncOk();
        expect(entry(1).rating).toBe(5);
        expect(hardcover.userBooks.get(1)?.rating).toBe(5);
        expect(openConflicts()).toHaveLength(0);
    });

    it("keeps the newer review and asks about it", async () => {
        writeText(entry(1).id, "review", "First");
        approveAll();
        hardcover.duringWrite = async () => writeText(entry(1).id, "review", "Second");
        await syncOk();
        await syncOk();
        expect(entry(1).review).toBe("Second");
        expect(hardcover.userBooks.get(1)?.review_raw).toBe("First");
        expect(getSyncQueue().needsApproval).toMatchObject([{ text: "Second" }]);
    });
});

describe("edits made while other writes are on their way", () => {
    it("keeps a rating changed while the book is being added", async () => {
        const id = addUnsentBook(7000);
        hardcover.duringWrite = () => setRating(id, 5);
        await syncOk();
        await syncOk();
        expect(db.select().from(libraryEntries).where(eq(libraryEntries.id, id)).get()?.rating).toBe(5);
        expect([...hardcover.userBooks.values()].find((row) => row.book.id === 7000)?.rating).toBe(5);
    });

    it("keeps a list renamed again while the first name is being sent", async () => {
        hardcover.addList(50);
        await syncOk();
        const rename = (name: string) => updateList(localId("list", 50), { name, description: "", ranked: false });
        await rename("One");
        hardcover.duringWrite = () => rename("Two");
        await syncOk();
        await syncOk();
        expect(listRow(50).name).toBe("Two");
        expect(hardcover.lists.get(50)?.name).toBe("Two");
    });
});

describe("here-only books", () => {
    it("don't queue edits", async () => {
        const { entryId } = addLocalOnlyBook();
        await setStatus(entryId, 3);
        expect(outbox()).toHaveLength(0);
    });
});
