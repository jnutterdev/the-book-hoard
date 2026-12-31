"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { addHardcoverBook, addTypedBook, findBook, type Result } from "@/app/actions/add-book";
import { ErrorText } from "@/components/ui/ErrorText";
import { StatusIcon } from "@/components/ui/StatusChip";
import { CARD, INPUT, LINK, OPTION, PRIMARY, SECONDARY } from "@/components/ui/styles";
import { Switch } from "@/components/book/EntryControls";
import { READING_STATUS, type ReadingStatus } from "@/db/schema";
import type { AddResult, BookSearch } from "@/lib/add-book";
import { readSearchTerm } from "@/lib/import/isbn";
import { STATUS_INFO, STATUS_ORDER } from "@/lib/reading-status";
import { SearchResults } from "./SearchResults";
import { BLANK_BOOK, TypeItIn, type TypedBook } from "./TypeItIn";

interface AddOptions {
    status: ReadingStatus;
    owned: boolean;
    allowSimilar: boolean;
}

type Add = (options: AddOptions) => Promise<Result<AddResult>>;

type Outcome =
    | { kind: "error"; message: string }
    | Extract<AddResult, { kind: "added" }>
    | (Extract<AddResult, { kind: "duplicate" }> & { again: Add });

function OutcomeMessage({ outcome, disabled, onAddAnyway }: { outcome: Outcome; disabled: boolean; onAddAnyway: (add: Add) => void }) {
    if (outcome.kind === "error") return <ErrorText>{outcome.message}</ErrorText>;
    if (outcome.kind === "added") {
        return (
            <p>
                Added{" "}
                <Link href={`/books/${outcome.bookId}`} className={`font-bold ${LINK}`}>
                    {outcome.title}
                </Link>
                . {outcome.localOnly ? "It stays here only." : "It's waiting to go to Hardcover."}
            </p>
        );
    }
    return (
        <div className="flex flex-wrap items-center gap-3">
            <p>
                {outcome.certain ? "You already have " : "This looks like a book you already have: "}
                <Link href={`/books/${outcome.book.bookId}`} className={`font-bold ${LINK}`}>
                    {outcome.book.title}
                </Link>
                .
            </p>
            {outcome.certain ? null : (
                <button type="button" disabled={disabled} onClick={() => onAddAnyway(outcome.again)} className={SECONDARY}>
                    Add it anyway
                </button>
            )}
        </div>
    );
}

export function AddBook() {
    const [query, setQuery] = useState("");
    const [author, setAuthor] = useState("");
    const [status, setStatus] = useState<ReadingStatus>(READING_STATUS.wantToRead);
    const [owned, setOwned] = useState(false);
    const [results, setResults] = useState<BookSearch | null>(null);
    const [typing, setTyping] = useState<TypedBook | null>(null);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [searching, startSearch] = useTransition();
    const [adding, startAdd] = useTransition();
    const searchBox = useRef<HTMLInputElement>(null);
    const message = useRef<HTMLDivElement>(null);
    const busy = searching || adding;

    // The button that caused it can be a screen away, below a long form or list.
    useEffect(() => {
        if (outcome) message.current?.scrollIntoView({ block: "center" });
    }, [outcome]);

    const search = () =>
        startSearch(async () => {
            setOutcome(null);
            setResults(null);
            setTyping(null);
            const result = await findBook({ query, author });
            if (result.ok) setResults(result.data);
            else setOutcome({ kind: "error", message: result.error });
        });

    const add = (work: Add, allowSimilar = false) =>
        startAdd(async () => {
            setOutcome(null);
            const result = await work({ status, owned, allowSimilar });
            if (!result.ok) return setOutcome({ kind: "error", message: result.error });
            if (result.data.kind === "duplicate") return setOutcome({ ...result.data, again: work });
            // Ready for the next book. Status and owned stay, for adding a stack of them.
            setOutcome(result.data);
            setQuery("");
            setAuthor("");
            setResults(null);
            setTyping(null);
            searchBox.current?.focus();
        });

    const typeItIn = () => {
        setOutcome(null);
        const isTitle = readSearchTerm(query).kind === "text";
        setTyping({ ...BLANK_BOOK, title: isTitle ? query : "", isbn: isTitle ? "" : query, authors: author });
    };

    return (
        <div className="flex flex-col gap-6">
            <form
                role="search"
                className={`flex flex-col gap-4 p-4 ${CARD}`}
                onSubmit={(event) => {
                    event.preventDefault();
                    search();
                }}
            >
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-sm">
                        <span className="text-brand-muted">ISBN or title</span>
                        <input
                            ref={searchBox}
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            required
                            maxLength={500}
                            className={INPUT}
                        />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                        <span className="text-brand-muted">Author (optional)</span>
                        <input value={author} onChange={(event) => setAuthor(event.target.value)} maxLength={500} className={INPUT} />
                    </label>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" disabled={busy} className={PRIMARY}>
                        {searching ? "Looking…" : "Look it up"}
                    </button>
                    {typing ? null : (
                        <button type="button" disabled={busy} onClick={typeItIn} className={SECONDARY}>
                            Type it in instead
                        </button>
                    )}
                </div>
            </form>

            <section aria-label="How to add it" className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Reading status">
                    {STATUS_ORDER.map((value) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={value === status}
                            onClick={() => setStatus(value)}
                            className={
                                value === status
                                    ? `inline-flex items-center gap-1.5 border px-3 py-1 text-sm font-bold ring-2 ring-brand-text ${STATUS_INFO[value].chipClass}`
                                    : OPTION
                            }
                        >
                            {value === status ? <StatusIcon status={value} /> : null}
                            {STATUS_INFO[value].label}
                        </button>
                    ))}
                </div>
                <Switch checked={owned} onChange={setOwned} label="I own a copy" />
            </section>

            <div ref={message} role="status" className="empty:hidden">
                {adding ? <p className="text-brand-muted">Adding…</p> : null}
                {outcome ? (
                    <OutcomeMessage outcome={outcome} disabled={busy} onAddAnyway={(again) => add(again, true)} />
                ) : null}
            </div>

            {typing ? (
                <TypeItIn
                    initial={typing}
                    disabled={busy}
                    onCancel={() => setTyping(null)}
                    onAdd={(book) => add((options) => addTypedBook({ ...book, ...options }))}
                />
            ) : results ? (
                <SearchResults
                    results={results}
                    disabled={busy}
                    onAdd={({ hcBookId, hcEditionId }) =>
                        add((options) => addHardcoverBook({ hcBookId, hcEditionId, ...options }))
                    }
                />
            ) : null}
        </div>
    );
}
