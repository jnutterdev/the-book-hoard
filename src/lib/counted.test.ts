import { describe, expect, it } from "vitest";
import { counted } from "./counted";

describe("counted", () => {
    it("only leaves off the s for one", () => {
        expect(counted(0, "book")).toBe("0 books");
        expect(counted(1, "book")).toBe("1 book");
        expect(counted(2, "book")).toBe("2 books");
    });
});
