import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { setNotes, setReview } from "@/app/actions/library";
import { db } from "@/db/client";
import { libraryEntries, syncSnapshots } from "@/db/schema";
import { FakeHardcover } from "@/test/fake-hardcover";
import { addLocalOnlyBook, addUnsentBook, entry, localId, openConflicts, outbox, sync, syncOk } from "@/test/helpers";
import { enablePush, REVIEW_DELETE_MESSAGE } from "./push";
import { approveOutboxRow, discardOutboxRow, getSyncQueue } from "./queue";

const REVIEW = 'A *strange*, **great** book. "Quoted," it\'s said.';
const TIDIED = "A _strange_, **great** book. “Quoted,” it’s said.";

let hardcover: FakeHardcover;

beforeEach(async () => {
    hardcover = new FakeHardcover();
    hardcover.addUserBook(1);
    enablePush();
    await syncOk();
});

function approveAll(): void {
    for (const item of getSyncQueue().needsApproval) approveOutboxRow(item.id);
}

async function publish(text: string): Promise<void> {
    expect(await setReview(entry(1).id, text, entry(1).review)).toEqual({ ok: true });
    approveAll();
    await syncOk();
}

describe("a review with formatting", () => {
    it("keeps its formatting and settles after one send", async () => {
        await publish(REVIEW);
        await syncOk();
        expect(entry(1).review).toBe(TIDIED);
        await syncOk();
        expect(hardcover.mutations).toHaveLength(1);
        expect(openConflicts()).toHaveLength(0);
    });

    it("can be edited again before Hardcover's tidied copy comes back", async () => {
        await publish(REVIEW);
        await publish(`${REVIEW} More.`);
        expect(openConflicts()).toHaveLength(0);
        expect(hardcover.userBooks.get(1)?.review_markdown).toBe(`${TIDIED} More.`);
    });

    it("sends a change that only touches formatting", async () => {
        await publish("Great book");
        await publish("**Great** book");
        expect(hardcover.userBooks.get(1)?.review_markdown).toBe("**Great** book");
    });

    it("doesn't conflict with itself when the answer to a send was lost", async () => {
        await setReview(entry(1).id, REVIEW, null);
        approveAll();
        hardcover.fail("UpdateUserBook", () => Response.json({ data: { update_user_book: { id: null, error: "lost" } } }));
        await syncOk();
        hardcover.recover();
        hardcover.editUserBook(1, { review_raw: TIDIED });
        await syncOk();
        expect(openConflicts()).toHaveLength(0);
        expect(outbox()).toHaveLength(0);
    });

    it("still conflicts with a real edit on Hardcover", async () => {
        await setReview(entry(1).id, "Mine", null);
        approveAll();
        hardcover.editUserBook(1, { review_raw: "Written there" });
        await syncOk();
        expect(openConflicts()).toHaveLength(1);
        expect(hardcover.mutations).toEqual([]);
    });
});

describe("removing text", () => {
    it("clears notes on Hardcover", async () => {
        await setNotes(entry(1).id, "Lent to a friend", null);
        approveAll();
        await syncOk();
        await setNotes(entry(1).id, "", "Lent to a friend");
        approveAll();
        await syncOk();
        await syncOk();
        expect(hardcover.userBooks.get(1)?.private_notes).toBe("");
        expect(entry(1).notes || null).toBeNull();
        expect(outbox()).toHaveLength(0);
    });

    it("won't pretend to delete a review that's on Hardcover", async () => {
        await publish("Published");
        expect(await setReview(entry(1).id, "  ", "Published")).toEqual({ ok: false, error: REVIEW_DELETE_MESSAGE });
        expect(entry(1).review).toBe("Published");
    });

    it("follows a review deleted on Hardcover", async () => {
        await publish("Published");
        await syncOk();
        hardcover.editUserBook(1, { review_raw: "" });
        await syncOk();
        expect(entry(1).review).toBeNull();
    });

    it("drops a review that was never sent", async () => {
        await setReview(entry(1).id, "Draft", null);
        expect(await setReview(entry(1).id, "", "Draft")).toEqual({ ok: true });
        expect(entry(1).review).toBeNull();
        expect(outbox()).toHaveLength(0);
    });

    it("goes back to Hardcover's formatted copy on discard", async () => {
        await publish(REVIEW);
        await syncOk();
        await setReview(entry(1).id, "Something else", TIDIED);
        discardOutboxRow(outbox()[0].id);
        expect(entry(1).review).toBe(TIDIED);
    });
});

describe("saving", () => {
    it("refuses to overwrite text that changed while the editor was open", async () => {
        hardcover.editUserBook(1, { review_raw: "New from Hardcover" });
        await syncOk();
        expect(await setReview(entry(1).id, "Mine", null)).toMatchObject({ ok: false });
        expect(entry(1).review).toBe("New from Hardcover");
    });

    it("allows for Hardcover tidying the text while the editor was open", async () => {
        await publish(REVIEW);
        await syncOk();
        expect(await setReview(entry(1).id, "Rewritten", REVIEW)).toEqual({ ok: true });
    });

    it("queues nothing when nothing changed", async () => {
        await setReview(entry(1).id, "  ", null);
        expect(outbox()).toHaveLength(0);
    });

    it("keeps here-only text here", async () => {
        const { entryId } = addLocalOnlyBook();
        expect(await setNotes(entryId, "Mine", null)).toEqual({ ok: true });
        expect(outbox()).toHaveLength(0);
        expect(db.select().from(libraryEntries).where(eq(libraryEntries.id, entryId)).get()?.notes).toBe("Mine");
    });

    it("works on a book that isn't on Hardcover yet", async () => {
        const id = addUnsentBook(7000);
        await setReview(id, "Early", null);
        approveAll();
        await syncOk();
        await syncOk();
        expect([...hardcover.userBooks.values()].find((row) => row.book.id === 7000)?.review_markdown).toBe("Early");
    });

    it("rejects text that's too long", async () => {
        expect(await setReview(entry(1).id, "x".repeat(50_001), null)).toMatchObject({ ok: false });
    });
});

describe("updating from a version that pulled plain reviews", () => {
    it("runs one full sync to fetch the formatting", async () => {
        hardcover.editUserBook(1, { review_raw: "A great book", review_markdown: "A **great** book" });
        await syncOk();
        const old: Record<string, unknown> = { ...hardcover.userBooks.get(1) };
        delete old.review_markdown;
        db.update(syncSnapshots)
            .set({ remotePayload: old, remoteHash: "old" })
            .where(eq(syncSnapshots.entityId, localId("library_entry", 1)))
            .run();
        db.update(libraryEntries).set({ review: "A great book" }).where(eq(libraryEntries.id, entry(1).id)).run();

        expect(await sync()).toMatchObject({ status: "ok", kind: "full" });
        expect(entry(1).review).toBe("A **great** book");
        expect(await sync()).toMatchObject({ status: "ok", kind: "incremental" });
    });
});
