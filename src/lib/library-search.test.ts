import { describe, expect, it } from "vitest";
import { parseSearch, searchRows } from "@/lib/library-search";

const BOOKS = [
    { title: "The Dispossessed", subtitle: "An Ambiguous Utopia", authors: ["Ursula K. Le Guin"] },
    { title: "The Hobbit", subtitle: null, authors: ["J.R.R. Tolkien"] },
    { title: "Beren and Lúthien", subtitle: null, authors: ["J. R. R. Tolkien", "Alan Lee"] },
    { title: "The Handmaid’s Tale", subtitle: null, authors: ["Margaret Atwood"] },
    { title: "Knulp", subtitle: null, authors: ["Søren Ångström"] },
    { title: "罪と罰", subtitle: null, authors: ["Фёдор Достоевский"] },
];

const titles = (search: string): string[] => searchRows(BOOKS, search).map((book) => book.title);

describe("searchRows", () => {
    it.each([
        ["words from the author and title, in any order", "dispossessed le guin", ["The Dispossessed"]],
        ["a subtitle", "utopia", ["The Dispossessed"]],
        ["part of a word", "hobb", ["The Hobbit"]],
        ["any case", "HOBBIT", ["The Hobbit"]],
        ["a second author", "alan lee", ["Beren and Lúthien"]],
        ["initials without dots or spaces", "jrr tolkien", ["The Hobbit", "Beren and Lúthien"]],
        ["initials with dots and spaces", "J. R. R.", ["The Hobbit", "Beren and Lúthien"]],
        ["a name without its accent", "luthien", ["Beren and Lúthien"]],
        ["letters that aren't just accented", "soren angstrom", ["Knulp"]],
        ["either apostrophe, or none", "handmaid's", ["The Handmaid’s Tale"]],
        ["either apostrophe, or none", "handmaids", ["The Handmaid’s Tale"]],
        ["other alphabets", "достоевский 罪", ["罪と罰"]],
    ])("finds %s: %s", (_what, search, expected) => {
        expect(titles(search)).toEqual(expected);
    });

    it("needs every word to match", () => {
        expect(titles("hobbit le guin")).toEqual([]);
    });

    it("returns everything without a search, and nothing for only punctuation", () => {
        expect(titles("")).toHaveLength(BOOKS.length);
        expect(titles("?!")).toEqual([]);
    });
});

describe("parseSearch", () => {
    it("trims, limits the length, and ignores repeated params", () => {
        expect(parseSearch("  dune ")).toBe("dune");
        expect(parseSearch("x".repeat(500))).toHaveLength(200);
        expect(parseSearch(["a", "b"])).toBe("");
        expect(parseSearch(undefined)).toBe("");
    });
});
