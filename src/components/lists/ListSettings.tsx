"use client";

import { useState, useTransition } from "react";
import { setListHidden, updateList } from "@/app/actions/lists";
import type { ListDetail } from "@/lib/lists";
import { ListForm } from "./ListForm";

const SECONDARY =
    "rounded-full border border-brand-line-strong px-3 py-1 text-sm font-bold text-brand-soft transition hover:bg-brand-line/40 disabled:cursor-not-allowed disabled:opacity-50";

/** Edit and Hide/Unhide on a list's page. The Owned list gets neither. */
export function ListSettings({ list }: { list: ListDetail }) {
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [pending, startTransition] = useTransition();

    if (list.isOwned) return null;

    const toggleHidden = () =>
        startTransition(async () => {
            const result = await setListHidden(list.id, !list.hidden);
            setError(result.ok ? null : result.error);
        });

    if (editing) {
        return (
            <ListForm
                initial={{ name: list.name, description: list.description ?? "", ranked: list.ranked }}
                submitLabel="Save"
                note={list.onHardcover ? "Changes go to Hardcover on the next sync." : undefined}
                save={(fields) => updateList(list.id, fields)}
                onDone={() => setEditing(false)}
            />
        );
    }

    return (
        <div className="flex flex-col gap-1">
            <div className="flex flex-wrap gap-2">
                <button type="button" className={SECONDARY} onClick={() => setEditing(true)} disabled={pending}>
                    Edit
                </button>
                <button
                    type="button"
                    className={SECONDARY}
                    onClick={toggleHidden}
                    disabled={pending}
                    title={list.hidden ? undefined : "Hides the list here only. Nothing changes on Hardcover."}
                >
                    {list.hidden ? "Unhide list" : "Hide list"}
                </button>
            </div>
            {error ? <p className="text-sm text-status-dnf">{error}</p> : null}
        </div>
    );
}
