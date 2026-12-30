"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setNotes, setReview } from "@/app/actions/library";

const COPY = {
    review: {
        add: "Write a review",
        edit: "Edit review",
        label: "Your review",
        hint: "Hardcover formats **bold**, *italic*, and lists that start with a dash.",
    },
    notes: { add: "Add notes", edit: "Edit notes", label: "Your private notes", hint: "Only you can see these." },
} as const;

const PRIMARY =
    "rounded-full bg-brand-accent px-3 py-1 text-sm font-bold text-brand-crust transition hover:bg-brand-accent-alt disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY =
    "rounded-full border border-brand-line-strong px-3 py-1 text-sm font-bold text-brand-soft transition hover:bg-brand-line/40 disabled:cursor-not-allowed disabled:opacity-50";

interface Props {
    entryId: string;
    field: "review" | "notes";
    text: string | null;
    /** Saved here, but waiting on the Sync page before it goes to Hardcover. */
    needsApproval: boolean;
}

/** A review or private notes: shown as written, with an editor that only saves when asked. */
export function TextEditor({ entryId, field, text, needsApproval }: Props) {
    const copy = COPY[field];
    /** The text being edited and what it started from, or null when just showing it. */
    const [draft, setDraft] = useState<{ value: string; before: string | null } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [pending, startTransition] = useTransition();

    if (!draft) {
        return (
            <div className="flex flex-col items-start gap-3">
                {text ? <p className="max-w-full whitespace-pre-line wrap-anywhere text-brand-soft">{text}</p> : null}
                {needsApproval ? (
                    <p className="text-sm text-status-reading">
                        Saved here.{" "}
                        <Link href="/sync" className="underline">
                            Approve it on the Sync page
                        </Link>{" "}
                        to send it to Hardcover.
                    </p>
                ) : null}
                <button type="button" onClick={() => setDraft({ value: text ?? "", before: text })} className={SECONDARY}>
                    {text ? copy.edit : copy.add}
                </button>
            </div>
        );
    }

    const close = () => {
        setDraft(null);
        setError(null);
    };
    const save = () =>
        startTransition(async () => {
            try {
                const result = await (field === "review" ? setReview : setNotes)(entryId, draft.value, draft.before);
                if (result.ok) close();
                else setError(result.error);
            } catch {
                setError("Couldn't save. Your text is still here, so try again.");
            }
        });

    return (
        <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
                event.preventDefault();
                save();
            }}
        >
            <textarea
                autoFocus
                aria-label={copy.label}
                rows={8}
                value={draft.value}
                disabled={pending}
                onChange={(event) => setDraft({ ...draft, value: event.target.value })}
                className="w-full rounded-xl border border-brand-line-strong bg-brand-ground px-3 py-2 text-base text-brand-text focus:border-brand-accent focus:outline-none"
            />
            <p className="text-sm text-brand-muted">{copy.hint}</p>
            {error ? (
                <p role="alert" className="text-sm text-status-dnf">
                    {error}
                </p>
            ) : null}
            <div className="flex gap-2">
                <button type="submit" disabled={pending} className={PRIMARY}>
                    {pending ? "Saving…" : "Save"}
                </button>
                <button type="button" disabled={pending} onClick={close} className={SECONDARY}>
                    Cancel
                </button>
            </div>
        </form>
    );
}
