import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, parsePalette } from "./palette";

const css = readFileSync("src/app/globals.css", "utf8");
const palette = new Map(parsePalette(css).map(({ name, hex }) => [name, hex]));

function hex(name: string): string {
    const value = palette.get(name);
    if (!value) throw new Error(`No color token named ${name}`);
    return value;
}

describe("palette", () => {
    it("finds every color token", () => {
        expect(palette.size).toBe(css.match(/--color-[\w-]+:/g)?.length);
    });

    it.each([
        ["brand-text", ["brand-ground", "brand-surface", "brand-moss", "brand-sand", "status-want", "status-reading", "status-paused"]],
        ["brand-soft", ["brand-ground", "brand-surface"]],
        ["brand-muted", ["brand-ground", "brand-surface"]],
        ["brand-accent", ["brand-ground", "brand-surface"]],
        ["brand-rubric", ["brand-ground", "brand-surface"]],
        ["brand-danger", ["brand-ground", "brand-surface"]],
        ["brand-surface", ["brand-forest", "brand-text", "status-read"]],
        ["brand-on-accent", ["brand-accent", "brand-accent-alt"]],
    ])("%s is readable as text on %j", (text, backgrounds) => {
        for (const background of backgrounds) {
            expect(contrast(hex(text), hex(background)), background).toBeGreaterThanOrEqual(4.5);
        }
    });

    it("gives fields and buttons an edge you can see", () => {
        for (const background of ["brand-ground", "brand-surface"]) {
            expect(contrast(hex("brand-line-strong"), hex(background)), background).toBeGreaterThanOrEqual(3);
        }
    });
});
