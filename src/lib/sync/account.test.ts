import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { setStatus } from "@/app/actions/library";
import { db } from "@/db/client";
import { appMeta, importRows, imports, libraryEntries, lists } from "@/db/schema";
import { checkHardcoverConnection } from "@/lib/hardcover/me";
import { addToHardcover } from "@/lib/import/rescue";
import { FakeHardcover } from "@/test/fake-hardcover";
import { entry, outbox, sync, syncOk } from "@/test/helpers";
import { enablePush } from "./push";
import { getSyncStatus } from "./status";

const ME = { id: 1, username: "tester" };
const SOMEONE_ELSE = { id: 2, username: "someone_else" };

let hardcover: FakeHardcover;

beforeEach(() => {
    hardcover = new FakeHardcover();
});

function savedAccount(): string | null | undefined {
    return db.select().from(appMeta).where(eq(appMeta.key, "hardcover_user_id")).get()?.value;
}

/** Another person's Hardcover, reached because their key ended up here. */
function swapInTheWrongKey(): void {
    hardcover.user = SOMEONE_ELSE;
    hardcover.userBooks.clear();
    hardcover.lists.clear();
    hardcover.addUserBook(2, { status_id: 3 });
    hardcover.addList(60, [1002]);
}

describe("the account a library belongs to", () => {
    it("is saved by the first sync", async () => {
        expect(savedAccount()).toBeUndefined();
        await syncOk();
        expect(savedAccount()).toBe("1");
        await syncOk();
        expect(savedAccount()).toBe("1");
    });

    it("is picked up by a library that synced before this check existed", async () => {
        hardcover.addUserBook(1);
        await syncOk();
        db.delete(appMeta).where(eq(appMeta.key, "hardcover_user_id")).run();
        await syncOk();
        expect(savedAccount()).toBe("1");
    });

    it("is saved with the first books, even if that sync fails later", async () => {
        hardcover.addUserBook(1);
        hardcover.fail("ListsPage", () => new Response("down", { status: 500 }));
        expect((await sync()).status).toBe("failed");
        expect(entry(1).status).toBe(1);
        expect(savedAccount()).toBe("1");
    });

    it("isn't saved when nothing was", async () => {
        hardcover.fail("LibraryPage", () => new Response("down", { status: 500 }));
        expect((await sync()).status).toBe("failed");
        expect(savedAccount()).toBeUndefined();
    });
});

describe("a key for a different account", () => {
    beforeEach(async () => {
        enablePush();
        hardcover.addUserBook(1);
        hardcover.addList(50, [1001]);
        await syncOk();
        await setStatus(entry(1).id, 3);
        swapInTheWrongKey();
    });

    it("changes nothing here and sends nothing", async () => {
        const before = [db.select().from(libraryEntries).all(), db.select().from(lists).all(), outbox()];
        const outcome = await sync({ confirmDeletions: true });
        expect(outcome).toMatchObject({
            status: "failed",
            detail: { kind: "wrong_account" },
            message: expect.stringContaining("@someone_else"),
        });
        expect([db.select().from(libraryEntries).all(), db.select().from(lists).all(), outbox()]).toEqual(before);
        expect(hardcover.mutations).toEqual([]);
        expect(savedAccount()).toBe("1");
    });

    it("isn't retried on its own, and shows as a problem", async () => {
        await sync();
        expect(getSyncStatus(Date.now() + 24 * 60 * 60_000).autoSyncDue).toBe(false);
        expect(await checkHardcoverConnection()).toMatchObject({ state: "error", kind: "wrong_account" });
    });

    it("can't add a book to Hardcover", async () => {
        db.insert(imports).values({ id: "import", source: "storygraph", filename: "x.csv", status: "review" }).run();
        db.insert(importRows)
            .values({
                id: "row",
                importId: "import",
                raw: {},
                matchStatus: "needs_review",
                parsed: {
                    title: "New", authors: ["A"], isbn13: null, isbn10: null, asin: null, format: "paperback",
                    physical: true, status: null, rating: null, readDates: [], owned: true,
                },
                hardcoverPrep: {
                    authors: [{ name: "A", id: 7, hcName: "A", books: 1 }],
                    publisher: null,
                    preparedAt: "2026-01-15T00:00:00.000Z",
                },
            })
            .run();
        await expect(addToHardcover("row")).rejects.toThrow("different Hardcover account");
    });

    it("picks up where it left off once the right key is back", async () => {
        await sync();
        hardcover.user = ME;
        hardcover.userBooks.clear();
        hardcover.lists.clear();
        hardcover.addUserBook(1);
        hardcover.addList(50, [1001]);
        await syncOk();
        expect(hardcover.mutations).toMatchObject([{ name: "UpdateUserBook", variables: { object: { status_id: 3 } } }]);
        expect(outbox()).toHaveLength(0);
    });
});
