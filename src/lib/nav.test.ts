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
});
