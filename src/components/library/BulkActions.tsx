"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { bulkSetOnList, bulkSetOwned, type BulkResult } from "@/app/actions/library";
import type { LibraryRow } from "@/lib/library-rows";
import type { BulkListOption } from "@/lib/lists";

export type { BulkListOption };

interface PlanSpec {
    /** Whether a book is already in the target state. */
    isDone: (row: LibraryRow) => boolean;
    /** "Mark", "Add", … */
    verb: string;
    /** What follows the book count in the title and result, e.g. `as owned` or `to “Dragons”`. */
    target: string;
    /** The target state, for books already in it, e.g. `owned` or `on “Dragons”`. */
    state: string;
    past: string;
    /** False when the target lives here only, so nothing goes to Hardcover. */
    syncs: boolean;
    run: (bookIds: string[]) => Promise<BulkResult>;
}

interface Plan extends PlanSpec {
    selected: number;
    /** Books whose state will actually change. */
    changing: LibraryRow[];
}

const PRIMARY =
    "rounded-full bg-brand-accent px-3 py-1 text-sm font-bold text-brand-crust transition hover:bg-brand-accent-alt disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY =
    "rounded-full border border-brand-line-strong px-3 py-1 text-sm font-bold text-brand-soft transition hover:bg-brand-line/40 disabled:cursor-not-allowed disabled:opacity-50";

function books(n: number): string {
    return `${n} ${n === 1 ? "book" : "books"}`;
}

function ConfirmDialog({
    plan,
    pending,
    onConfirm,
    onCancel,
}: {
    plan: Plan;
    pending: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        ref.current?.showModal();
    }, []);

    const unchanged = plan.selected - plan.changing.length;
    const localOnly = plan.syncs ? plan.changing.filter((row) => row.localOnly).length : 0;
    const toHardcover = plan.syncs ? plan.changing.length - localOnly : 0;

    return (
        <dialog
            ref={ref}
            onClose={onCancel}
            className="m-auto w-full max-w-md rounded-2xl border border-brand-line bg-brand-surface p-6 text-brand-text backdrop:bg-brand-crust/70"
        >
            <h2 className="text-lg font-bold">
                {plan.verb} {books(plan.selected)} {plan.target}?
            </h2>
            <div className="mt-3 flex flex-col gap-2 text-sm text-brand-soft">
                {plan.changing.length === 0 ? (
                    <p>
                        {plan.selected === 1 ? "It's" : `All ${plan.selected} are`} already {plan.state}. Nothing to change.
                    </p>
                ) : (
                    <>
                        <p>
                            {books(plan.changing.length)} will change.
                            {unchanged > 0 ? ` ${unchanged} ${unchanged === 1 ? "is" : "are"} already ${plan.state}.` : ""}
                        </p>
                        {toHardcover > 0 ? (
                            <p>
                                Hardcover gets {toHardcover === 1 ? "this change" : `these ${toHardcover} changes`} on the next
                                sync.
                            </p>
                        ) : null}
                        {localOnly > 0 ? <p>{books(localOnly)} kept here only won&rsquo;t go to Hardcover.</p> : null}
                        {!plan.syncs ? <p>This list is here only, so nothing goes to Hardcover.</p> : null}
                    </>
                )}
            </div>
            <div className="mt-6 flex justify-end gap-2">
                <button type="button" className={SECONDARY} onClick={onCancel} disabled={pending}>
                    Cancel
                </button>
                {plan.changing.length > 0 ? (
                    <button type="button" className={PRIMARY} onClick={onConfirm} disabled={pending} autoFocus>
                        {pending ? "Saving…" : `Change ${books(plan.changing.length)}`}
                    </button>
                ) : null}
            </div>
        </dialog>
    );
}

interface Props {
    selected: LibraryRow[];
    isOwned: (row: LibraryRow) => boolean;
    lists: BulkListOption[];
    onClear: () => void;
}

export function BulkActions({ selected, isOwned, lists, onClear }: Props) {
    const [plan, setPlan] = useState<Plan | null>(null);
    const [listId, setListId] = useState<string>(lists[0]?.id ?? "");
    const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
    const [pending, startTransition] = useTransition();

    const list = lists.find((option) => option.id === listId);
    const listMembers = new Set(list?.memberIds ?? []);

    const open = (spec: PlanSpec) => {
        setMessage(null);
        setPlan({ ...spec, selected: selected.length, changing: selected.filter((row) => !spec.isDone(row)) });
    };

    const confirm = () => {
        if (!plan) return;
        startTransition(async () => {
            const result = await plan.run(plan.changing.map((row) => row.bookId));
            setMessage(
                result.ok
                    ? { kind: "ok", text: `${plan.past} ${books(result.changed)} ${plan.target}.` }
                    : { kind: "error", text: result.error },
            );
            setPlan(null);
        });
    };

    const actions: { label: string; spec: PlanSpec }[] = [
        {
            label: "Mark owned",
            spec: {
                isDone: isOwned,
                verb: "Mark",
                past: "Marked",
                target: "as owned",
                state: "owned",
                syncs: true,
                run: (ids) => bulkSetOwned(ids, true),
            },
        },
        {
            label: "Not owned",
            spec: {
                isDone: (row) => !isOwned(row),
                verb: "Mark",
                past: "Marked",
                target: "as not owned",
                state: "not owned",
                syncs: true,
                run: (ids) => bulkSetOwned(ids, false),
            },
        },
    ];
    const listActions: { label: string; spec: PlanSpec }[] = list
        ? [
              {
                  label: "Add",
                  spec: {
                      isDone: (row) => listMembers.has(row.bookId),
                      verb: "Add",
                      past: "Added",
                      target: `to “${list.name}”`,
                      state: `on “${list.name}”`,
                      syncs: list.onHardcover,
                      run: (ids) => bulkSetOnList(ids, list.id, true),
                  },
              },
              {
                  label: "Remove",
                  spec: {
                      isDone: (row) => !listMembers.has(row.bookId),
                      verb: "Remove",
                      past: "Removed",
                      target: `from “${list.name}”`,
                      state: `off “${list.name}”`,
                      syncs: list.onHardcover,
                      run: (ids) => bulkSetOnList(ids, list.id, false),
                  },
              },
          ]
        : [];

    const button = ({ label, spec }: { label: string; spec: PlanSpec }) => (
        <button key={label} type="button" className={SECONDARY} disabled={pending} onClick={() => open(spec)}>
            {label}
        </button>
    );

    return (
        <div className="sticky top-2 z-10 flex flex-col gap-2 rounded-2xl border border-brand-line-strong bg-brand-crust/95 px-4 py-3 text-sm shadow-lg backdrop-blur">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <p className="font-bold">
                    {books(selected.length)} selected{" "}
                    <button type="button" onClick={onClear} className="ml-1 font-normal text-brand-muted hover:underline">
                        Clear
                    </button>
                </p>
                <div className="flex gap-2">{actions.map(button)}</div>
                {list ? (
                    <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor="bulk-list" className="text-brand-muted">
                            List
                        </label>
                        <select
                            id="bulk-list"
                            value={listId}
                            onChange={(event) => setListId(event.target.value)}
                            className="rounded-full border border-brand-line-strong bg-brand-surface px-3 py-1 text-brand-text"
                        >
                            {lists.map((option) => (
                                <option key={option.id} value={option.id}>
                                    {option.name}
                                </option>
                            ))}
                        </select>
                        {listActions.map(button)}
                    </div>
                ) : null}
            </div>
            {message ? (
                <p role="status" className={message.kind === "ok" ? "text-status-read" : "text-status-dnf"}>
                    {message.text}
                </p>
            ) : null}
            {plan ? <ConfirmDialog plan={plan} pending={pending} onConfirm={confirm} onCancel={() => setPlan(null)} /> : null}
        </div>
    );
}
