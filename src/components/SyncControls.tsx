"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { autoSync, syncNow, type SyncResult } from "@/app/actions/sync";
import { ErrorText } from "@/components/ui/ErrorText";
import { PRIMARY } from "@/components/ui/styles";
import { counted } from "@/lib/counted";

interface Props {
    /** A sync was already running when the page rendered (for example, started in another tab). */
    running: boolean;
    autoSyncDue: boolean;
    lastMessage: string | null;
    lastFailed: boolean;
    /** Set when the last run stopped at the deletion guard. */
    lastWouldRemove: WouldRemove | null;
}

export type WouldRemove = NonNullable<Extract<SyncResult, { state: "error" }>["wouldRemove"]>;

function describeRemovals(wouldRemove: WouldRemove): string {
    const parts = [
        wouldRemove.books > 0 ? counted(wouldRemove.books, "book") : null,
        wouldRemove.lists > 0 ? counted(wouldRemove.lists, "list") : null,
        wouldRemove.listItems > 0 ? `${wouldRemove.listItems} list ${wouldRemove.listItems === 1 ? "entry" : "entries"}` : null,
    ].filter((part): part is string => part !== null);
    return parts.join(", ");
}

export function SyncControls({ running, autoSyncDue, lastMessage, lastFailed, lastWouldRemove }: Props) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [result, setResult] = useState<SyncResult | null>(null);
    const autoStarted = useRef(false);

    useEffect(() => {
        if (!autoSyncDue || autoStarted.current) return;
        autoStarted.current = true;
        startTransition(async () => {
            const outcome = await autoSync();
            if (outcome.state !== "skipped") setResult(outcome);
        });
    }, [autoSyncDue]);

    // Another tab's sync holds the lock; check back until it's done.
    useEffect(() => {
        if (!running || pending) return;
        const timer = setInterval(() => router.refresh(), 3000);
        return () => clearInterval(timer);
    }, [running, pending, router]);

    const run = (confirmDeletions = false) =>
        startTransition(async () => setResult(await syncNow({ confirmDeletions })));

    const busy = pending || running;
    let message = lastMessage;
    let failed = lastFailed;
    if (result?.state === "ok") [message, failed] = [result.summary, false];
    if (result?.state === "error") [message, failed] = [result.message, true];
    if (result?.state === "busy") [message, failed] = ["A sync is already running", false];

    const wouldRemove = result ? (result.state === "error" ? result.wouldRemove : undefined) : lastWouldRemove;

    const failure = !busy && failed ? message : null;
    const removals = !busy && wouldRemove ? wouldRemove : null;

    // Two pieces of the header's wrapping row: the controls, then a full-width line for anything that went wrong.
    return (
        <>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-3 text-sm">
                {busy ? (
                    <span className="flex items-center gap-2 text-brand-muted" role="status">
                        <span className="size-3.5 animate-spin rounded-full border-2 border-brand-line-strong border-t-brand-accent" />
                        <span className="sr-only md:not-sr-only">Syncing…</span>
                    </span>
                ) : message && !failed ? (
                    // Makes room for the menu button on small screens.
                    <Link href="/sync" title={message} className="hidden truncate text-brand-muted hover:underline md:block">
                        {message}
                    </Link>
                ) : null}
                <button
                    type="button"
                    onClick={() => run()}
                    disabled={busy}
                    className={`shrink-0 whitespace-nowrap ${PRIMARY}`}
                >
                    Sync now
                </button>
            </div>
            {failure || removals ? (
                <div className="order-last flex basis-full flex-wrap items-center gap-x-3 gap-y-2 text-sm md:justify-end">
                    {failure ? (
                        <Link href="/sync" className="min-w-0 hover:underline">
                            <ErrorText>{failure}</ErrorText>
                        </Link>
                    ) : null}
                    {removals ? (
                        <>
                            <span className="text-brand-soft">Hardcover no longer has {describeRemovals(removals)}.</span>
                            <button
                                type="button"
                                onClick={() => run(true)}
                                className="border border-brand-danger bg-brand-surface px-3 py-1 font-bold text-brand-danger hover:bg-brand-ground"
                            >
                                Remove them here too
                            </button>
                        </>
                    ) : null}
                </div>
            ) : null}
        </>
    );
}
