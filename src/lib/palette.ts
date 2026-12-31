export interface Swatch {
    name: string;
    hex: string;
    note: string;
}

/** The color tokens in globals.css, each with the note beside it. */
export function parsePalette(css: string): Swatch[] {
    return [...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});\s*\/\*\s*(.*?)\s*\*\//gi)].map(([, name, hex, note]) => ({
        name,
        hex,
        note,
    }));
}

function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((start) => {
        const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, from 1 (the same color) to 21 (black on white). */
export function contrast(a: string, b: string): number {
    const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (light + 0.05) / (dark + 0.05);
}
