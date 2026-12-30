import type { SyncStats } from "@/db/schema";

function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * "Pulled 60 books, 1 list, sent 2 changes" or "Already up to date". Anything
 * that needs attention comes first, since the header cuts long messages short.
 */
export function summarizeStats(stats: SyncStats): string {
    const pulled = [
        stats.booksChanged > 0 ? plural(stats.booksChanged, "book") : null,
        stats.listsChanged > 0 ? plural(stats.listsChanged, "list") : null,
    ].filter((part): part is string => part !== null);
    const removed = [
        stats.booksRemoved > 0 ? plural(stats.booksRemoved, "book") : null,
        stats.listsRemoved > 0 ? plural(stats.listsRemoved, "list") : null,
    ].filter((part): part is string => part !== null);
    const pushed = stats.pushed ?? 0;
    const failed = stats.pushFailed ?? 0;
    const conflicts = stats.conflicts ?? 0;

    const parts: string[] = [];
    if (conflicts > 0) parts.push(`${plural(conflicts, "conflict")} to review`);
    if (failed > 0) parts.push(`${plural(failed, "change")} couldn't be sent`);
    if (pulled.length > 0) parts.push(`pulled ${pulled.join(", ")}`);
    if (removed.length > 0) parts.push(`removed ${removed.join(", ")}`);
    if (pushed > 0) parts.push(`sent ${plural(pushed, "change")}`);
    if (parts.length === 0) return "Already up to date";
    const text = parts.join(", ");
    return text.charAt(0).toUpperCase() + text.slice(1);
}
