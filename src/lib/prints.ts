/**
 * The large prints in public/art/prints. Sizes are in CSS pixels, half the file's
 * own size. Keep in step with SCENES in tools/halftone/halftone.py.
 */
export const PRINTS = {
    jerome: { wide: [864, 796], phone: [430, 396] },
    erasmus: { wide: [480, 601], phone: [340, 425] },
    griffin: { wide: [500, 512], phone: [340, 348] },
    michael: { wide: [1040, 555], phone: [430, 230] },
    dragon: { wide: [860, 669], phone: [460, 358] },
    john: { wide: [680, 665], phone: [430, 421] },
    scholar: { wide: [560, 408], phone: [340, 248] },
} as const satisfies Record<string, { wide: readonly [number, number]; phone: readonly [number, number] }>;

export type PrintName = keyof typeof PRINTS;

export function printSrc(name: PrintName, cut: "wide" | "phone"): string {
    return `/art/prints/${name}${cut === "phone" ? "-phone" : ""}.webp`;
}
