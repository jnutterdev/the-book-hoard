import { describe, expect, it } from "vitest";
import { summarizeStats } from "./summary";

const quiet = { booksChanged: 0, booksRemoved: 0, listsChanged: 0, listsRemoved: 0 };

describe("summarizeStats", () => {
    it("puts what needs attention first", () => {
        const stats = { booksChanged: 60, booksRemoved: 2, listsChanged: 1, listsRemoved: 0, pushed: 4, pushFailed: 1, conflicts: 3 };
        expect(summarizeStats(stats)).toBe(
            "3 conflicts to review, 1 change couldn't be sent, pulled 60 books, 1 list, removed 2 books, sent 4 changes",
        );
    });

    it("starts with a capital whatever comes first", () => {
        expect(summarizeStats({ ...quiet, listsRemoved: 1 })).toBe("Removed 1 list");
        expect(summarizeStats({ ...quiet, pushed: 1 })).toBe("Sent 1 change");
    });

    it("says so when nothing changed", () => {
        expect(summarizeStats(quiet)).toBe("Already up to date");
    });
});
