import { describe, expect, it } from "vitest";
import { sameWriting } from "./writing";

describe("sameWriting", () => {
    it("accepts what Hardcover really sent back for the test review", () => {
        const sent =
            'With **bold** and *italic* words.\n\n- first item\n- second item\n\nSame paragraph,\nnew line. Quotes "like this", an ampersand &, and an accent: é.';
        const received =
            "With **bold** and _italic_ words.\n\n- first item\n- second item\n\nSame paragraph,\nnew line. Quotes “like this”, an ampersand &, and an accent: é.";
        expect(sameWriting(sent, received)).toBe(true);
    });

    it.each([
        ["a changed word", "I loved it", "I hated it"],
        ["added text", "Good", "Good, mostly"],
        ["different punctuation", "Really?", "Really!"],
        ["nothing against something", null, "Text"],
    ])("notices %s", (_what, a, b) => {
        expect(sameWriting(a, b)).toBe(false);
    });
});
