"use client";

import { useTransition } from "react";
import { syncNow } from "@/app/actions/sync";
import { INK_BUTTON } from "@/components/ui/styles";

/** Starts a sync. The page refreshes afterward, so the report beside it says how it went. */
export function SyncNowButton({ running }: { running: boolean }) {
    const [pending, startTransition] = useTransition();
    const busy = pending || running;

    return (
        <button
            type="button"
            disabled={busy}
            onClick={() =>
                startTransition(async () => {
                    await syncNow();
                })
            }
            className={INK_BUTTON}
        >
            {busy ? "Syncing…" : "Sync now"}
        </button>
    );
}
