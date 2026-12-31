"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { findDetails } from "@/app/actions/add-book";
import { CARD, INPUT, PRIMARY, SECONDARY, SECTION_TITLE } from "@/components/ui/styles";
import type { BookDetails } from "@/db/schema";

export interface TypedBook {
    title: string;
    subtitle: string;
    authors: string;
    isbn: string;
    publisher: string;
    year: string;
    pages: string;
    coverUrl: string | null;
}

export const BLANK_BOOK: TypedBook = {
    title: "",
    subtitle: "",
    authors: "",
    isbn: "",
    publisher: "",
    year: "",
    pages: "",
    coverUrl: null,
};

/** Fills the blanks only. Anything already typed stays. */
function fillBlanks(book: TypedBook, details: BookDetails): TypedBook {
    return {
        title: book.title || (details.title ?? ""),
        subtitle: book.subtitle || (details.subtitle ?? ""),
        authors: book.authors || details.authors.join(", "),
        isbn: book.isbn || (details.isbn13 ?? details.isbn10 ?? ""),
        publisher: book.publisher || (details.publisher ?? ""),
        year: book.year || (details.publishDate ?? ""),
        pages: book.pages || (details.pages?.toString() ?? ""),
        coverUrl: book.coverUrl ?? details.coverUrl,
    };
}

interface FieldProps {
    label: string;
    value: string;
    onChange: (value: string) => void;
    required?: boolean;
    numeric?: boolean;
    wide?: boolean;
}

function Field({ label, value, onChange, required = false, numeric = false, wide = false }: FieldProps) {
    return (
        <label className={`flex flex-col gap-1 text-sm ${wide ? "sm:col-span-2" : ""}`}>
            <span className="text-brand-muted">{label}</span>
            <input
                value={value}
                onChange={(event) => onChange(event.target.value)}
                required={required}
                maxLength={500}
                inputMode={numeric ? "numeric" : undefined}
                className={INPUT}
            />
        </label>
    );
}

interface Props {
    initial: TypedBook;
    disabled: boolean;
    onAdd: (book: TypedBook) => void;
    onCancel: () => void;
}

/** The fallback for a book Hardcover doesn't have. It stays in this app. */
export function TypeItIn({ initial, disabled, onAdd, onCancel }: Props) {
    const [book, setBook] = useState(initial);
    const [note, setNote] = useState<string | null>(null);
    const [looking, startLooking] = useTransition();
    const set = (field: keyof TypedBook) => (value: string) => setBook((current) => ({ ...current, [field]: value }));

    const lookUp = () =>
        startLooking(async () => {
            setNote(null);
            const result = await findDetails({ isbn: book.isbn, title: book.title, author: book.authors.split(",")[0] ?? "" });
            if (!result.ok) return setNote(result.error);
            const details = result.data;
            if (!details) return setNote("Open Library doesn't have a match.");
            setBook((current) => fillBlanks(current, details));
            setNote("Filled in the blanks from Open Library. Check them before you add it.");
        });

    return (
        <form
            aria-label="Type it in"
            className={`flex flex-col gap-4 p-4 ${CARD}`}
            onSubmit={(event) => {
                event.preventDefault();
                onAdd(book);
            }}
        >
            <div>
                <h2 className={SECTION_TITLE}>Type it in</h2>
                <p className="text-sm text-brand-muted">This book stays here only. It&rsquo;s never sent to Hardcover.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Title" value={book.title} onChange={set("title")} required wide />
                <Field label="Subtitle" value={book.subtitle} onChange={set("subtitle")} wide />
                <Field label="Authors, separated by commas" value={book.authors} onChange={set("authors")} wide />
                <Field label="ISBN" value={book.isbn} onChange={set("isbn")} />
                <Field label="Publisher" value={book.publisher} onChange={set("publisher")} />
                <Field label="Year published" value={book.year} onChange={set("year")} numeric />
                <Field label="Pages" value={book.pages} onChange={set("pages")} numeric />
            </div>
            {book.coverUrl ? (
                <div className="flex items-center gap-3">
                    <Image src={book.coverUrl} alt="Cover from Open Library" width={64} height={96} className="h-24 w-16 object-cover" />
                    <button type="button" className={SECONDARY} onClick={() => setBook((current) => ({ ...current, coverUrl: null }))}>
                        Remove cover
                    </button>
                </div>
            ) : null}
            <p role="status" className="text-sm text-brand-soft empty:hidden">
                {note}
            </p>
            <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={disabled || looking} className={PRIMARY}>
                    Add it here
                </button>
                <button type="button" disabled={disabled || looking || !(book.isbn || book.title)} onClick={lookUp} className={SECONDARY}>
                    {looking ? "Looking…" : "Fill in from Open Library"}
                </button>
                <button type="button" onClick={onCancel} className="px-1 text-sm text-brand-muted hover:text-brand-text">
                    Cancel
                </button>
            </div>
        </form>
    );
}
