import type { HardcoverConnection } from "@/lib/hardcover/me";
import type { SyncStatus } from "./status";

export interface GriffinReport {
    title: string;
    detail: string;
    /** False when syncing can't work until the key is fixed. */
    canSync: boolean;
}

type QueueCounts = Record<"waiting" | "needsApproval" | "failed" | "conflicts", readonly unknown[]>;

const RELATIVE = new Intl.RelativeTimeFormat("en-US", { numeric: "always" });

/** "12 minutes ago", in the largest unit that fits. */
export function timeAgo(iso: string, now: number): string {
    const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return RELATIVE.format(-minutes, "minute");
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return RELATIVE.format(-hours, "hour");
    return RELATIVE.format(-Math.floor(hours / 24), "day");
}

function changes(count: number): string {
    return `${count} ${count === 1 ? "change" : "changes"}`;
}

/** Error messages don't always end in a period, and more text follows them here. */
function sentence(text: string): string {
    return /[.!?]$/.test(text) ? text : `${text}.`;
}

function describeQueue(queue: QueueCounts): string {
    const decisions = queue.needsApproval.length + queue.conflicts.length;
    const parts = [
        decisions > 0 ? `${changes(decisions)} ${decisions === 1 ? "needs" : "need"} a decision from you` : null,
        queue.failed.length > 0 ? `${changes(queue.failed.length)} couldn't be sent` : null,
        queue.waiting.length > 0 ? `${changes(queue.waiting.length)} ${queue.waiting.length === 1 ? "is" : "are"} waiting to be sent` : null,
    ].filter((part): part is string => part !== null);

    if (parts.length === 0) return "Nothing is waiting to be sent.";
    return `${new Intl.ListFormat("en-US").format(parts)}.`;
}

/** What the Home page says about Hardcover. The griffin only gets to be "back" if the last sync worked. */
export function griffinReport(
    connection: HardcoverConnection,
    status: Pick<SyncStatus, "running" | "lastRun" | "lastSuccessAt">,
    queue: QueueCounts,
    now = Date.now(),
): GriffinReport {
    const lastSynced = status.lastSuccessAt ? `Last synced ${timeAgo(status.lastSuccessAt, now)}.` : "It hasn't synced yet.";
    const waiting = describeQueue(queue);

    if (connection.state === "error") {
        switch (connection.kind) {
            case "missing_token":
                return {
                    title: "The griffin has no key",
                    detail: `Add HARDCOVER_API_KEY to Doppler, then restart the app. ${lastSynced}`,
                    canSync: false,
                };
            case "unauthorized":
                return {
                    title: "Hardcover turned the griffin away",
                    detail: `It rejected the API key, and keys do expire. Make a new one in your Hardcover account settings, update Doppler, then restart the app. ${lastSynced}`,
                    canSync: false,
                };
            case "wrong_account":
                return {
                    title: "The griffin went to the wrong hoard",
                    detail: `${sentence(connection.message)} Nothing will sync until the right key is in Doppler and the app has restarted. ${lastSynced}`,
                    canSync: false,
                };
            case "rate_limited":
                return { title: "The griffin is catching its breath", detail: `${sentence(connection.message)} ${lastSynced}`, canSync: true };
            default:
                return { title: "Hardcover isn't answering", detail: `${sentence(connection.message)} ${lastSynced}`, canSync: true };
        }
    }

    if (status.running) {
        return { title: "The griffin is out at Hardcover", detail: `Syncing now. ${lastSynced}`, canSync: true };
    }
    if (status.lastRun?.error) {
        return {
            title: "The griffin came back empty-handed",
            detail: `The last sync didn't finish: ${sentence(status.lastRun.error)} ${lastSynced} ${waiting}`,
            canSync: true,
        };
    }
    if (!status.lastSuccessAt) {
        return { title: "The griffin is ready to fly", detail: `Connected as @${connection.user.username}. ${lastSynced}`, canSync: true };
    }
    return {
        title: "The griffin is back from Hardcover",
        detail: `Connected as @${connection.user.username}. ${lastSynced} ${waiting}`,
        canSync: true,
    };
}
