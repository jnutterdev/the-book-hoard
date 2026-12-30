/** The words of a review, without the formatting marks and punctuation Hardcover rewrites. */
function words(text: string): string {
    return text
        .normalize("NFC")
        .replace(/^\s*[-*+]\s+/gm, "")
        .replace(/[“”„]/g, '"')
        .replace(/[‘’‚]/g, "'")
        .replace(/…/g, "...")
        .replace(/[–—]|-{2,}/g, "-")
        .replace(/[*_\\]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * True when two versions of a review say the same thing. Hardcover tidies what
 * it's sent (curly quotes, `*italic*` to `_italic_`), so an exact comparison
 * would mistake its copy of our own review for someone else's edit.
 */
export function sameWriting(a: string | null, b: string | null): boolean {
    if (a === null || b === null) return a === b;
    return words(a) === words(b);
}
