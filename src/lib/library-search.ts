const MAX_QUERY = 200;

/** Letters that stay whole when accents are split off. */
const PLAIN_LETTERS: Record<string, string> = { ø: "o", ł: "l", đ: "d", æ: "ae", œ: "oe", ß: "ss" };

export interface SearchableRow {
    title: string;
    subtitle: string | null;
    authors: string[];
}

/** The search text from a URL param, or an empty string for no search. */
export function parseSearch(value: string | string[] | undefined): string {
    return typeof value === "string" ? value.trim().slice(0, MAX_QUERY) : "";
}

/**
 * Text as separate, plain words: no case, accents, or punctuation. Initials run
 * together, so "J. R. R." and "JRR" are the same.
 */
function searchWords(text: string): string {
    return text
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[øłđæœß]/g, (letter) => PLAIN_LETTERS[letter] ?? letter)
        .replace(/['’‘.]/g, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .replace(/(?<=^| )(\p{L}) (?=\p{L}(?: |$))/gu, "$1");
}

/** Rows whose title, subtitle, or authors contain every word of `search`, in their original order. */
export function searchRows<T extends SearchableRow>(rows: T[], search: string): T[] {
    if (!search) return rows;
    const words = searchWords(search).split(" ").filter(Boolean);
    if (words.length === 0) return [];
    return rows.filter((row) => {
        const text = [row.title, row.subtitle ?? "", ...row.authors].map(searchWords).join(" ");
        return words.every((word) => text.includes(word));
    });
}
