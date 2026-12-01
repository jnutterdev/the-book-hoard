"use client";

import { useState } from "react";
import { createList } from "@/app/actions/lists";
import { ListForm } from "./ListForm";

/** "New list" on the Lists page. New lists live here only until they're sent to Hardcover. */
export function NewList() {
    const [open, setOpen] = useState(false);

    if (!open) {
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="self-start rounded-full bg-brand-accent px-4 py-1.5 text-sm font-bold text-brand-crust transition hover:bg-brand-accent-alt"
            >
                New list
            </button>
        );
    }
    return (
        <ListForm
            initial={{ name: "", description: "", ranked: false }}
            submitLabel="Create list"
            note="New lists stay here only. You can send one to Hardcover later."
            save={createList}
            onDone={() => setOpen(false)}
        />
    );
}
