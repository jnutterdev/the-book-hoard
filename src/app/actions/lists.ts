"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { lists, OWNED_LIST_SLUG } from "@/db/schema";
import { isListOnHardcover } from "@/lib/list-membership";
import { enqueue } from "@/lib/outbox";
import { isListField } from "@/lib/sync/push";

export type ListResult = { ok: true } | { ok: false; error: string };

export interface ListFields {
    name: string;
    description: string;
    ranked: boolean;
}

const MAX_NAME = 120;
const MAX_DESCRIPTION = 1000;

type Cleaned = { name: string; description: string | null; ranked: boolean };

function clean(fields: ListFields): Cleaned | string {
    const name = typeof fields.name === "string" ? fields.name.trim() : "";
    const description = typeof fields.description === "string" ? fields.description.trim() : "";
    if (name.length === 0) return "Give the list a name.";
    if (name.length > MAX_NAME) return `Keep the name under ${MAX_NAME} characters.`;
    if (description.length > MAX_DESCRIPTION) return `Keep the description under ${MAX_DESCRIPTION} characters.`;
    return { name, description: description || null, ranked: fields.ranked === true };
}

function activeList(id: string) {
    return db
        .select()
        .from(lists)
        .where(and(eq(lists.id, id), isNull(lists.deletedAt)))
        .get();
}

/** New lists start here only. Sending one to Hardcover is a separate step. */
export async function createList(fields: ListFields): Promise<ListResult> {
    const cleaned = clean(fields);
    if (typeof cleaned === "string") return { ok: false, error: cleaned };
    const id = crypto.randomUUID();
    db.insert(lists).values({ id, ...cleaned }).run();
    redirect(`/lists/${id}`);
}

/** Saves name, description, and ranked. On a list that's on Hardcover, the changes get sent. */
export async function updateList(id: string, fields: ListFields): Promise<ListResult> {
    const list = activeList(id);
    if (!list) return { ok: false, error: "That list doesn't exist anymore." };
    if (list.slug === OWNED_LIST_SLUG) return { ok: false, error: "Hardcover's Owned list can't be renamed." };
    const cleaned = clean(fields);
    if (typeof cleaned === "string") return { ok: false, error: cleaned };

    const before = list as unknown as Record<string, unknown>;
    const changed = (Object.keys(cleaned) as (keyof Cleaned)[]).filter((field) => before[field] !== cleaned[field]);
    if (changed.length === 0) return { ok: true };

    db.transaction((tx) => {
        tx.update(lists).set(cleaned).where(eq(lists.id, id)).run();
        if (isListOnHardcover(tx, id)) {
            const pushable = changed.filter(isListField);
            const base = Object.fromEntries(pushable.map((field) => [field, before[field]]));
            enqueue(tx, "list", id, "update", pushable, base);
        }
    });
    refresh();
    return { ok: true };
}

/** "Deleting" a list: hides it here only. Nothing changes on Hardcover. */
export async function setListHidden(id: string, hidden: boolean): Promise<ListResult> {
    const list = activeList(id);
    if (!list) return { ok: false, error: "That list doesn't exist anymore." };
    if (list.slug === OWNED_LIST_SLUG) return { ok: false, error: "Hardcover's Owned list can't be hidden." };
    db.update(lists)
        .set({ hiddenAt: hidden ? new Date().toISOString() : null })
        .where(eq(lists.id, id))
        .run();
    refresh();
    return { ok: true };
}
