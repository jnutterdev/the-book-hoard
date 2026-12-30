/**
 * Checks whether review text comes back from Hardcover the way it was sent.
 * Posts a short test review and private note on one book, reads them back,
 * then clears both. Refuses books that already have either one.
 *
 *   pnpm check:review-format <Hardcover book URL, slug, or id>
 *
 * Without a book, or with one that isn't in the library, it suggests some that would work.
 */
import { createInterface } from "node:readline/promises";

const ENDPOINT = "https://api.hardcover.app/v1/graphql";
const READ_TRIES = 5;
const READ_WAIT_MS = 1500;
const LIBRARY_PAGE = 200;
const MAX_SUGGESTIONS = 5;

const TEST_REVIEW = [
    "Test review from The Book Hoard. It will be removed in a moment.",
    "Second paragraph, with **bold** and *italic* words.",
    "- first item\n- second item",
    "Same paragraph,\nnew line. Quotes \"like this\", an ampersand &, and an accent: é.",
].join("\n\n");
const TEST_NOTES = "Test note from The Book Hoard.\n\nSecond paragraph, with **bold** & é.";

const token = process.env.HARDCOVER_API_KEY?.trim().replace(/^Bearer\s+/i, "");

async function request(query, variables) {
    const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "user-agent": "TheBookHoard/0.1 (personal library sync)",
            authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Hardcover answered with HTTP ${response.status}`);
    const body = await response.json();
    if (body.errors?.length) throw new Error(body.errors.map((error) => error.message).join("; "));
    return body.data;
}

async function fetchLibrary(userId) {
    const entries = [];
    for (let offset = 0; ; offset += LIBRARY_PAGE) {
        const data = await request(
            `query Library($userId: Int!, $limit: Int!, $offset: Int!) {
                user_books(where: { user_id: { _eq: $userId } }, order_by: { id: asc }, limit: $limit, offset: $offset) {
                    id review_raw private_notes book { id title slug }
                }
            }`,
            { userId, limit: LIBRARY_PAGE, offset },
        );
        entries.push(...data.user_books);
        if (data.user_books.length < LIBRARY_PAGE) return entries;
    }
}

const isBlank = (entry) => !entry.review_raw && !entry.private_notes;
const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function describe({ book }) {
    return `  ${book.title}\n    pnpm check:review-format ${book.slug ? `https://hardcover.app/books/${book.slug}` : book.id}`;
}

/** Explains what's in the library when the given book isn't, with books that would work. */
function explainMissing(library, wanted) {
    const lines = [];
    if (library.length === 0) {
        return "This API key's Hardcover account has no books in its library. Is the key from the right account?";
    }
    if (wanted) {
        lines.push(`None of the ${library.length} books in this Hardcover library has the address or id "${wanted}".`);
        const words = plain(wanted);
        const similar = library.filter(({ book }) => plain(book.title).includes(words) || (book.slug && plain(book.slug).includes(words)));
        if (similar.length > 0) {
            lines.push("", "Did you mean one of these?");
            for (const entry of similar.slice(0, MAX_SUGGESTIONS)) {
                lines.push(describe(entry) + (isBlank(entry) ? "" : "\n    (has a review or notes, so it can't be used)"));
            }
            if (similar.some(isBlank)) return lines.join("\n");
        }
    }
    const usable = library.filter(isBlank).slice(-MAX_SUGGESTIONS);
    if (usable.length === 0) lines.push("", "Every book in the library already has a review or notes. Add a new one to test with.");
    else lines.push("", "These are in your library with no review or notes, so any of them would work:", ...usable.map(describe));
    return lines.join("\n").trim();
}

/** Every plain review column Hardcover has, to see which one matches what was sent. */
async function reviewFields() {
    try {
        const data = await request(
            `query ReviewFields { __type(name: "user_books") { fields { name type { kind ofType { kind } } } } }`,
        );
        const names = data.__type.fields
            .filter((field) => (field.type.ofType?.kind ?? field.type.kind) === "SCALAR" && /^review(_|$)/.test(field.name))
            .map((field) => field.name);
        return [...new Set(["review_raw", ...names])];
    } catch {
        return ["review_raw"];
    }
}

async function read(id, fields) {
    const data = await request(
        `query ReadBack($id: Int!) { user_books(where: { id: { _eq: $id } }) { ${fields.join(" ")} private_notes } }`,
        { id },
    );
    const [row] = data.user_books;
    if (!row) throw new Error("The library entry disappeared");
    return row;
}

async function write(id, object) {
    const data = await request(
        `mutation UpdateUserBook($id: Int!, $object: UserBookUpdateInput!) {
            update_user_book(id: $id, object: $object) { id error }
        }`,
        { id, object },
    );
    if (!data.update_user_book || data.update_user_book.error) {
        throw new Error(data.update_user_book?.error ?? "Hardcover didn't confirm the update");
    }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reads until `ready` is happy, in case a write takes a moment to show. Returns the last read either way. */
async function readUntil(id, fields, ready) {
    let row = await read(id, fields);
    for (let attempt = 1; attempt < READ_TRIES && !ready(row); attempt++) {
        await sleep(READ_WAIT_MS);
        row = await read(id, fields);
    }
    return row;
}

function report(label, sent, received) {
    const same = sent === received;
    console.log(`\n${label}: ${same ? "SAME" : "DIFFERENT"}`);
    if (!same) {
        console.log(`  sent:     ${JSON.stringify(sent)}`);
        console.log(`  received: ${JSON.stringify(received)}`);
    }
    return same;
}

async function clear(id) {
    await write(id, { review_markdown: null, private_notes: null });
    const row = await readUntil(id, ["review_raw"], (now) => !now.review_raw && !now.private_notes);
    if (row.review_raw || row.private_notes) throw new Error("Hardcover still shows the test text");
}

async function main() {
    const wanted = (/\/books\/([^/?#]+)/.exec(process.argv[2] ?? "")?.[1] ?? process.argv[2] ?? "").trim();
    if (!token) throw new Error("HARDCOVER_API_KEY isn't set. Run this through pnpm so Doppler can provide it.");

    const me = (await request("query Me { me { id } }")).me[0];
    if (!me) throw new Error("Hardcover didn't recognize the API key");

    const library = await fetchLibrary(me.id);
    const matches = library.filter(({ book }) => wanted && (book.slug === wanted || String(book.id) === wanted));
    if (matches.length === 0) throw new Error(explainMissing(library, wanted));
    if (!matches.every(isBlank)) {
        throw new Error(`"${matches[0].book.title}" already has a review or notes. Pick one with neither, so nothing real is at risk.`);
    }
    if (matches.length > 1) console.log(`This book is in your library ${matches.length} times. Using the first one.`);
    const [entry] = matches;

    console.log(`Book: ${entry.book.title}`);
    console.log("This posts a test review and note on your real Hardcover account, then removes them.");
    console.log("The review may be visible to others for a few seconds. Stop The Book Hoard first so it doesn't sync mid-test.");
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question('Type "yes" to go ahead: ');
    prompt.close();
    if (answer.trim().toLowerCase() !== "yes") {
        console.log("Stopped. Nothing was sent.");
        return;
    }

    const fields = await reviewFields();
    const manualFix = `Remove the test review and note from "${entry.book.title}" on hardcover.app by hand.`;
    const onInterrupt = () => {
        console.log("\nCleaning up before stopping…");
        clear(entry.id).then(
            () => process.exit(130),
            (error) => {
                console.error(`Cleanup failed: ${error.message}\n${manualFix}`);
                process.exit(1);
            },
        );
    };
    process.once("SIGINT", onInterrupt);

    try {
        await write(entry.id, { review_markdown: TEST_REVIEW, private_notes: TEST_NOTES });
        const first = await readUntil(entry.id, fields, (row) => row.review_raw && row.private_notes);

        console.log("\n--- Results: copy from here ---");
        const reviewSame = report("Review (review_raw)", TEST_REVIEW, first.review_raw);
        report("Private notes", TEST_NOTES, first.private_notes);
        for (const field of fields.filter((name) => name !== "review_raw")) {
            console.log(`\n${field}: ${first[field] === TEST_REVIEW ? "SAME" : JSON.stringify(first[field])}`);
        }

        if (!reviewSame && typeof first.review_raw === "string") {
            // Does Hardcover's version at least survive being sent back unchanged?
            await write(entry.id, { review_markdown: first.review_raw });
            await sleep(READ_WAIT_MS);
            const second = await read(entry.id, ["review_raw"]);
            report("Hardcover's version, sent back", first.review_raw, second.review_raw);
        }
        console.log("\n--- End of results ---");
    } finally {
        try {
            await clear(entry.id);
            console.log("\nThe test review and note are gone from Hardcover.");
        } catch (error) {
            process.exitCode = 1;
            console.error(`\nCleanup failed: ${error.message}\n${manualFix}`);
        }
        process.off("SIGINT", onInterrupt);
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
