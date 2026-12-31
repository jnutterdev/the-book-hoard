"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { READING_STATUS, type BookDetails, type ReadingStatus } from "@/db/schema";
import { addByHand, addFromHardcover, lookUpDetails, searchForBook, type AddResult, type BookSearch } from "@/lib/add-book";
import { friendlyError } from "@/lib/friendly-error";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const VALID_STATUSES = new Set<number>(Object.values(READING_STATUS));

const text = z.string().trim().max(500, "Keep each field under 500 characters");
const optionalText = text.transform((value) => value || null);

const options = z.object({
    status: z.number().refine((value): value is ReadingStatus => VALID_STATUSES.has(value), "Unknown reading status"),
    owned: z.boolean(),
    allowSimilar: z.boolean(),
});

const searchInput = z.object({ query: text.min(1, "Type an ISBN or a title first"), author: text });
const lookupInput = z.object({ isbn: text, title: text, author: text });
const pickInput = options.extend({
    hcBookId: z.number().int().positive(),
    hcEditionId: z.number().int().positive().nullable(),
});
const typedInput = options.extend({
    title: text.min(1, "A title is needed"),
    subtitle: optionalText,
    /** Separated by commas. */
    authors: text.transform((value) => value.split(",").map((name) => name.trim()).filter(Boolean)),
    isbn: text,
    publisher: optionalText,
    year: text.regex(/^(\d{4})?$/, "The year needs four digits").transform((value) => value || null),
    pages: text
        .regex(/^\d{0,5}$/, "Pages needs to be a whole number")
        .transform((value) => (Number(value) > 0 ? Number(value) : null)),
    // Pages can only show covers from hosts the image config allows.
    coverUrl: z.string().startsWith("https://covers.openlibrary.org/b/").nullable(),
});

export type SearchInput = z.input<typeof searchInput>;
export type LookupInput = z.input<typeof lookupInput>;
export type PickInput = z.input<typeof pickInput>;
export type TypedInput = z.input<typeof typedInput>;

async function run<S extends z.ZodType, T>(
    schema: S,
    input: unknown,
    work: (values: z.output<S>) => T | Promise<T>,
): Promise<Result<T>> {
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That didn't make sense" };
    try {
        return { ok: true, data: await work(parsed.data) };
    } catch (error) {
        return { ok: false, error: friendlyError(error) };
    }
}

export async function findBook(input: SearchInput): Promise<Result<BookSearch>> {
    return run(searchInput, input, ({ query, author }) => searchForBook(query, author));
}

export async function findDetails(input: LookupInput): Promise<Result<BookDetails | null>> {
    return run(lookupInput, input, ({ isbn, title, author }) => lookUpDetails(isbn, title, author));
}

export async function addHardcoverBook(input: PickInput): Promise<Result<AddResult>> {
    const result = await run(pickInput, input, ({ hcBookId, hcEditionId, ...rest }) =>
        addFromHardcover(hcBookId, hcEditionId, rest),
    );
    if (result.ok && result.data.kind === "added") refresh();
    return result;
}

export async function addTypedBook(input: TypedInput): Promise<Result<AddResult>> {
    const result = await run(typedInput, input, ({ isbn, year, status, owned, allowSimilar, ...details }) =>
        addByHand({ ...details, publishDate: year, isbn13: null, isbn10: null }, isbn, { status, owned, allowSimilar }),
    );
    if (result.ok && result.data.kind === "added") refresh();
    return result;
}
