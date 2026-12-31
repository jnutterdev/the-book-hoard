import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRINTS, printSrc, type PrintName } from "./prints";

/** Width and height from a lossless WebP's header. */
function webpSize(path: string): [number, number] {
    const bits = readFileSync(path).readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}

const NAMES = Object.keys(PRINTS) as PrintName[];

describe("PRINTS", () => {
    it.each(NAMES)("matches the %s files", (name) => {
        for (const cut of ["wide", "phone"] as const) {
            const [width, height] = webpSize(`public${printSrc(name, cut)}`);
            expect(width).toBe(PRINTS[name][cut][0] * 2);
            expect(Math.abs(height / 2 - PRINTS[name][cut][1])).toBeLessThanOrEqual(0.5);
        }
    });

    it("keeps Home's phone cuts under 500 KB together", () => {
        const total = (["jerome", "erasmus", "griffin", "michael"] as const).reduce((sum, name) => sum + readFileSync(`public${printSrc(name, "phone")}`).length, 0);
        expect(total).toBeLessThan(500 * 1024);
    });
});
