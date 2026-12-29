import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { enqueue, pendingFields } from "@/lib/outbox";
import { outbox } from "@/test/helpers";

describe("enqueue", () => {
    it("merges edits to one record and keeps each field's first base value", () => {
        db.transaction((tx) => {
            enqueue(tx, "library_entry", "a", "update", ["status"], { status: 1 });
            enqueue(tx, "library_entry", "a", "update", ["status"], { status: 2 });
            enqueue(tx, "library_entry", "a", "update", ["rating"], { rating: 4 });
        });
        const rows = outbox();
        expect(rows).toHaveLength(1);
        expect(rows[0].changedFields).toEqual(["status", "rating"]);
        expect(rows[0].baseValues).toEqual({ status: 1, rating: 4 });
    });

    it("keeps different records apart", () => {
        db.transaction((tx) => {
            enqueue(tx, "library_entry", "a", "update", ["status"], { status: 1 });
            enqueue(tx, "library_entry", "b", "update", ["status"], { status: 1 });
        });
        expect(outbox()).toHaveLength(2);
    });

    it("cancels an unsent add when the record is removed", () => {
        db.transaction((tx) => {
            enqueue(tx, "list_item", "a", "create");
            enqueue(tx, "list_item", "a", "delete");
        });
        expect(outbox()).toHaveLength(0);
    });

    it("cancels an unsent removal when the record is added back", () => {
        db.transaction((tx) => {
            enqueue(tx, "list_item", "a", "delete");
            enqueue(tx, "list_item", "a", "create");
        });
        expect(outbox()).toHaveLength(0);
    });

    it("drops unsent updates when the record is removed", () => {
        db.transaction((tx) => {
            enqueue(tx, "library_entry", "a", "update", ["status"], { status: 1 });
            enqueue(tx, "library_entry", "a", "delete");
        });
        expect(outbox().map((row) => row.op)).toEqual(["delete"]);
    });
});

describe("pendingFields", () => {
    it("lists every field with an unsent edit", () => {
        db.transaction((tx) => {
            enqueue(tx, "library_entry", "a", "update", ["status", "rating"]);
            expect(pendingFields(tx, "library_entry", "a")).toEqual(new Set(["status", "rating"]));
            expect(pendingFields(tx, "library_entry", "b")).toEqual(new Set());
        });
    });
});
