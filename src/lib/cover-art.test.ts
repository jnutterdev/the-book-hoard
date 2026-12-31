import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COVER_PRINTS, COVER_TONES, coverArt } from "./cover-art";

describe("coverArt", () => {
    it("always gives a book the same print", () => {
        const id = "62ee0ef7-3d48-465d-8fb6-2e5c8a59ce67";
        expect(coverArt(id)).toEqual(coverArt(id));
        // Pinned, so a change that would reshuffle everyone's covers shows up here.
        expect(coverArt(id)).toMatchInlineSnapshot(`
          {
            "print": "michael",
            "tone": "bg-brand-ground",
          }
        `);
    });

    it("uses every print and color about evenly", () => {
        const counts = new Map<string, number>();
        const books = 7200;
        for (let n = 0; n < books; n++) {
            const { print, tone } = coverArt(randomUUID());
            counts.set(`${print} ${tone}`, (counts.get(`${print} ${tone}`) ?? 0) + 1);
        }
        const combinations = COVER_PRINTS.length * COVER_TONES.length;
        expect(counts.size).toBe(combinations);
        expect(Math.min(...counts.values())).toBeGreaterThan((books / combinations) * 0.5);
        expect(Math.max(...counts.values())).toBeLessThan((books / combinations) * 1.5);
    });

    it("has a file for every print at every size", () => {
        const widths = [...readFileSync("src/components/ui/BookCover.tsx", "utf8").matchAll(/width: (\d+)/g)].map(([, width]) => width);
        expect(new Set(widths).size).toBe(3);
        for (const print of COVER_PRINTS) {
            for (const width of widths) {
                expect(existsSync(`public/art/covers/${print}-${width}.webp`), `${print}-${width}`).toBe(true);
            }
        }
    });
});
