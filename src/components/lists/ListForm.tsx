"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { ListFields, ListResult } from "@/app/actions/lists";
import { ErrorText } from "@/components/ui/ErrorText";
import { INPUT, PRIMARY, SECONDARY } from "@/components/ui/styles";


interface Props {
    initial: ListFields;
    submitLabel: string;
    /** Shown under the Ranked checkbox, e.g. that edits go to Hardcover. */
    note?: string;
    save: (fields: ListFields) => Promise<ListResult>;
    onDone: () => void;
}

/** Name, description, and ranked, for a new list or an existing one. */
export function ListForm({ initial, submitLabel, note, save, onDone }: Props) {
    const [fields, setFields] = useState<ListFields>(initial);
    const [error, setError] = useState<string | null>(null);
    const [pending, startTransition] = useTransition();

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        startTransition(async () => {
            const result = await save(fields);
            if (result.ok) onDone();
            else setError(result.error);
        });
    };

    return (
        <form onSubmit={submit} className="flex flex-col gap-4 border border-brand-line bg-brand-surface p-5">
            <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-bold">Name</span>
                <input
                    value={fields.name}
                    onChange={(event) => setFields({ ...fields, name: event.target.value })}
                    maxLength={120}
                    required
                    autoFocus
                    className={INPUT}
                />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-bold">
                    Description <span className="font-normal text-brand-muted">(optional)</span>
                </span>
                <textarea
                    value={fields.description}
                    onChange={(event) => setFields({ ...fields, description: event.target.value })}
                    maxLength={1000}
                    rows={2}
                    className={INPUT}
                />
            </label>
            <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input
                    type="checkbox"
                    checked={fields.ranked}
                    onChange={(event) => setFields({ ...fields, ranked: event.target.checked })}
                    className="mt-0.5 size-4 accent-brand-accent"
                />
                <span>
                    <span className="font-bold">Ranked</span>
                    <span className="block text-brand-muted">Books keep an order you set, like a top 10.</span>
                </span>
            </label>
            {note ? <p className="text-sm text-brand-muted">{note}</p> : null}
            <ErrorText className="text-sm">{error}</ErrorText>
            <div className="flex gap-2">
                <button type="submit" className={PRIMARY} disabled={pending}>
                    {pending ? "Saving…" : submitLabel}
                </button>
                <button type="button" className={SECONDARY} onClick={onDone} disabled={pending}>
                    Cancel
                </button>
            </div>
        </form>
    );
}
