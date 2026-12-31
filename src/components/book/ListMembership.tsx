"use client";

import Link from "next/link";
import { setOnList } from "@/app/actions/library";
import { ErrorText } from "@/components/ui/ErrorText";
import { BAND_LINK } from "@/components/ui/styles";
import { useInstantEdit } from "./use-instant-edit";

interface ListOption {
    id: string;
    name: string;
    onList: boolean;
}

function ListCheckbox({ bookId, list }: { bookId: string; list: ListOption }) {
    const edit = useInstantEdit(list.onList, (next: boolean) => setOnList(bookId, list.id, next));
    return (
        <li className="flex flex-col gap-1">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                    type="checkbox"
                    checked={edit.value}
                    onChange={(event) => edit.change(event.target.checked)}
                    className="size-6 shrink-0 accent-brand-accent"
                />
                <span className="wrap-anywhere">{list.name}</span>
            </label>
            <ErrorText className="text-sm">{edit.error}</ErrorText>
        </li>
    );
}

export function ListMembership({ bookId, lists }: { bookId: string; lists: ListOption[] }) {
    if (lists.length === 0) {
        return (
            <p>
                No lists yet. Lists you make on Hardcover show up here after a <Link href="/sync" className={BAND_LINK}>sync</Link>.
            </p>
        );
    }
    return (
        <ul className="flex flex-col">
            {lists.map((list) => (
                <ListCheckbox key={list.id} bookId={bookId} list={list} />
            ))}
        </ul>
    );
}
