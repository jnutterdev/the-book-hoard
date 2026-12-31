import { describe, expect, it } from "vitest";
import { isCurrent } from "./nav";

describe("isCurrent", () => {
    it("only marks Home on the home page", () => {
        expect(isCurrent("/", "/")).toBe(true);
        expect(isCurrent("/library", "/")).toBe(false);
    });

    it("marks a section on its own page and the pages under it", () => {
        expect(isCurrent("/lists", "/lists")).toBe(true);
        expect(isCurrent("/lists/abc", "/lists")).toBe(true);
        expect(isCurrent("/listsomething", "/lists")).toBe(false);
    });

    it("counts a book's page as part of the Library", () => {
        expect(isCurrent("/books/abc", "/library")).toBe(true);
        expect(isCurrent("/books/abc", "/lists")).toBe(false);
    });
});
