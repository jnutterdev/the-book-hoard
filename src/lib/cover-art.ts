/** The stand-in covers in public/art/covers. Keep in step with CROPS in tools/halftone/halftone.py. */
export const COVER_PRINTS = ["griffin", "jerome", "lion", "knight", "dragon", "erasmus", "michael", "john", "eagle"] as const;
export type CoverPrint = (typeof COVER_PRINTS)[number];

/** Background colors, as full class names so Tailwind can see them. All of them work behind ink. */
export const COVER_TONES = ["bg-brand-moss", "bg-brand-sand", "bg-brand-ground", "bg-brand-surface"] as const;
export type CoverTone = (typeof COVER_TONES)[number];

export interface CoverArt {
    print: CoverPrint;
    tone: CoverTone;
}

/** FNV-1a: small, and spreads similar ids apart. */
function hash(text: string): number {
    let value = 0x811c9dc5;
    for (const character of text) {
        value = Math.imul(value ^ character.charCodeAt(0), 0x01000193);
    }
    return value >>> 0;
}

/** The medieval print a book gets when it has no cover. The same book always gets the same one. */
export function coverArt(bookId: string): CoverArt {
    const pick = hash(bookId) % (COVER_PRINTS.length * COVER_TONES.length);
    return {
        print: COVER_PRINTS[pick % COVER_PRINTS.length],
        tone: COVER_TONES[Math.floor(pick / COVER_PRINTS.length)],
    };
}
